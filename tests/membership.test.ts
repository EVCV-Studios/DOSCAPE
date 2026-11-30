// Sync purchases is authoritative for a membership LOCKNET sold: if the account says "no" or "shorter" and the device has no
// independent store receipt for a longer one, the device takes the account's word. Before, a refunded or shortened membership
// stayed on the device until its own end date, because applyRestore only ever extends.

import { describe, it, expect, vi } from 'vitest';
import { newProfile } from '../src/profile';
import { isMember } from '../src/entitlements';
import { memoryLedger, storeMembership, type Receipt } from '../src/billing';
import { NativeBilling } from '../src/billing/native';
import type { NativePurchase, StorePlugin } from '../src/billing/nativePlugin';
import { StripeBilling, type KeyValue } from '../src/billing/stripe';
import { Verifier } from '../src/billing/verify';
import { applyEntitlements } from '../src/locknet/sync';
import type { Entitlements } from '../src/locknet/api';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
const BASE = 'https://locknet.test';

const ent = (over: Partial<Entitlements> = {}): Entitlements => ({ owned: [], member: null, tokens: 0, revoked: [], undelivered: [], ...over });
const member = (days: number, plan: 'monthly' | 'yearly' = 'monthly') => ({ plan, until: NOW + days * DAY });

function memberProfile(days: number, plan: 'monthly' | 'yearly' = 'monthly') {
  const p = newProfile(NOW);
  p.member = member(days, plan);
  return p;
}

describe('Sync purchases and a membership the account no longer has', () => {
  it('the account says no membership (refunded, charged back, ended): the device loses it', () => {
    const p = memberProfile(20);
    expect(isMember(p, NOW)).toBe(true);
    const r = applyEntitlements(p, ent({ member: null }), NOW);
    expect(p.member).toBeNull();
    expect(isMember(p, NOW)).toBe(false);
    expect(r.memberCut).toBe('ended');
  });

  it('the account says a shorter membership (a cancelled yearly now ends sooner): the device takes the shorter end, and its plan', () => {
    const p = memberProfile(300, 'yearly');
    const r = applyEntitlements(p, ent({ member: member(10, 'monthly') }), NOW);
    expect(p.member).toEqual(member(10, 'monthly'));
    expect(r.memberCut).toBe('shortened');
    expect(r.added).toEqual([]);
  });

  it('a longer membership from the account still replaces a shorter one, and equal ends change nothing', () => {
    const p = memberProfile(10);
    const r = applyEntitlements(p, ent({ member: member(30, 'yearly') }), NOW);
    expect(p.member).toEqual(member(30, 'yearly'));
    expect(r.added).toEqual(['locknet_yearly']);
    expect(r.memberCut).toBeUndefined();
    const same = memberProfile(30, 'yearly');
    expect(applyEntitlements(same, ent({ member: member(30, 'yearly') }), NOW).memberCut).toBeUndefined();
    expect(same.member).toEqual(member(30, 'yearly'));
  });

  it('a device with no membership, or one that has already ended, is left as it is', () => {
    const none = newProfile(NOW);
    expect(applyEntitlements(none, ent(), NOW).memberCut).toBeUndefined();
    expect(none.member).toBeNull();
    const old = newProfile(NOW);
    old.member = { plan: 'monthly', until: NOW - DAY };
    applyEntitlements(old, ent(), NOW);
    expect(old.member).toEqual({ plan: 'monthly', until: NOW - DAY }); // already over: "expired", not rewritten
  });

  it('an account that ended long ago and one the device cannot be sure about (a membership in the past) do not reduce anything else', () => {
    const p = memberProfile(20);
    p.owned = ['disk02', 'theme_plasma'];
    p.tokens.paid = 7;
    applyEntitlements(p, ent({ member: { plan: 'monthly', until: NOW - DAY } }), NOW); // the account's membership is over
    expect(p.member).toBeNull();
    expect(p.owned).toEqual(['disk02', 'theme_plasma']); // owned is only ever reduced by what was refunded
    expect(p.tokens.paid).toBe(7);
  });
});

describe('...unless the device holds an independent store receipt for a longer one', () => {
  const sub = (days: number, over: Partial<Receipt> = {}): Receipt => ({ id: 'locknet_monthly', at: NOW - 5 * DAY, txn: 'txn-1', until: NOW + days * DAY, ...over });

  it('a store subscription the account never heard of (bought while signed out) stays', () => {
    const p = memberProfile(25);
    const held = storeMembership([sub(25)], NOW, 'acct-1');
    expect(held).toEqual(member(25));
    const r = applyEntitlements(p, ent({ member: null }), NOW, held);
    expect(p.member).toEqual(member(25));
    expect(r.memberCut).toBeUndefined();
  });

  it('the device takes the longer of the account\'s end and its own receipt\'s, never more than it has evidence for', () => {
    const p = memberProfile(300, 'yearly');                       // from a purchase since refunded
    const held = storeMembership([sub(12)], NOW, 'acct-1');        // a store receipt good for 12 more days
    applyEntitlements(p, ent({ member: member(5) }), NOW, held);
    expect(p.member).toEqual(member(12));                          // not 300, and not the account's 5
    const q = memberProfile(300, 'yearly');
    applyEntitlements(q, ent({ member: member(40, 'yearly') }), NOW, held);
    expect(q.member).toEqual(member(40, 'yearly'));                // the account has more than the receipt
  });

  it('a receipt the account itself holds (the server attached it to this account) is NOT independent: the account is the authority on it', () => {
    const attached = sub(25, { acct: 'acct-1' });
    expect(storeMembership([attached], NOW, 'acct-1')).toBeNull();
    const p = memberProfile(25);
    applyEntitlements(p, ent({ member: null }), NOW, storeMembership([attached], NOW, 'acct-1')); // refunded on the account: gone here too
    expect(p.member).toBeNull();
    // Another account's receipt is still the device's own store subscription.
    expect(storeMembership([attached], NOW, 'acct-2')).toEqual(member(25));
  });

  it('works out a receipt\'s end from when it was made, the way PreviewBilling chains them, when no verified end was kept', () => {
    const month = (at: number): Receipt => ({ id: 'locknet_monthly', at, txn: 'x' });
    expect(storeMembership([month(NOW - 10 * DAY)], NOW)).toEqual(member(20));
    expect(storeMembership([month(NOW - 40 * DAY)], NOW)).toBeNull();                                  // long over
    expect(storeMembership([month(NOW - 10 * DAY), month(NOW - 9 * DAY)], NOW)).toEqual(member(50));   // two chain end to end
    expect(storeMembership([{ id: 'locknet_yearly', at: NOW - DAY, txn: 'y' }], NOW)).toEqual({ plan: 'yearly', until: NOW + 364 * DAY });
    expect(storeMembership([{ id: 'disk02', at: NOW, txn: 'd' }, { id: 'hints_10', at: NOW, txn: 'h' }], NOW)).toBeNull(); // only memberships count
    expect(storeMembership([], NOW)).toBeNull();
  });

  it('a membership verified for longer than the receipt\'s age counts as verified (renewals are kept up to date)', () => {
    expect(storeMembership([sub(30, { at: NOW - 100 * DAY })], NOW)).toEqual(member(30));
  });
});

describe('what the game writes into the ledger so the above can tell the cases apart', () => {
  const GRANT = (days: number) => ({ owned: [], member: member(days), tokens: 0 });
  function reply(days: number, attached: boolean) {
    return async () => ({ status: 200, ok: true, json: async () => ({ ok: true, grants: GRANT(days), transactionId: 't', attached, delivery: 'none' }) }) as unknown as Response;
  }
  function plugin(buy: Awaited<ReturnType<StorePlugin['buy']>>, owned: NativePurchase[] = []): StorePlugin {
    return {
      products: vi.fn(async () => ({ products: [] })), buy: vi.fn(async () => buy), unfinished: vi.fn(async () => ({ purchases: [] })),
      finish: vi.fn(async () => {}), owned: vi.fn(async () => ({ purchases: owned })), addListener: vi.fn(async () => ({ remove: async () => {} })),
    };
  }
  const bill = (pl: StorePlugin, f: typeof fetch, ledger = memoryLedger(), session: { accountId: string; token: string } | null = null) =>
    new NativeBilling({ plugin: pl, platform: 'google', verifier: new Verifier({ baseUrl: BASE, fetch: f, session: () => session }), ledger, clock: () => NOW });

  it('a native subscription bought while signed in is written down with its verified end and the account that holds it', async () => {
    const ledger = memoryLedger();
    const res = await bill(plugin({ status: 'purchased', id: 'locknet_monthly', token: 'tok-aaaaaaaaaa', transactionId: 'GPA.S1' }), reply(30, true), ledger, { accountId: 'acct-1', token: 't' }).purchase('locknet_monthly');
    expect(res.ok).toBe(true);
    if (res.ok) await res.finish?.();
    expect((await ledger.load())[0]).toMatchObject({ id: 'locknet_monthly', txn: 'GPA.S1', until: member(30).until, acct: 'acct-1' });
  });

  it('signed out, it has no account: it is the device\'s own store receipt', async () => {
    const ledger = memoryLedger();
    const res = await bill(plugin({ status: 'purchased', id: 'locknet_monthly', token: 'tok-aaaaaaaaaa', transactionId: 'GPA.S1' }), reply(30, false), ledger).purchase('locknet_monthly');
    if (res.ok) await res.finish?.();
    const [r] = await ledger.load();
    expect(r.until).toBe(member(30).until);
    expect(r.acct).toBeUndefined();
  });

  it('restoring a subscription while signed in attaches it, and the ledger learns the renewed end and the account', async () => {
    const ledger = memoryLedger();
    await ledger.save([{ id: 'locknet_monthly', at: NOW - 40 * DAY, txn: 'GPA.S1', until: NOW - 10 * DAY }]);
    const owned: NativePurchase[] = [{ id: 'locknet_monthly', token: 'tok-aaaaaaaaaa', transactionId: 'GPA.S1' }];
    await bill(plugin({ status: 'cancelled' }, owned), reply(20, true), ledger, { accountId: 'acct-1', token: 't' }).restore(NOW);
    expect(await ledger.load()).toEqual([{ id: 'locknet_monthly', at: NOW - 40 * DAY, txn: 'GPA.S1', until: member(20).until, acct: 'acct-1' }]);
  });

  it('restoring a subscription that bought on another device leaves a receipt, so a later sync does not take it away', async () => {
    const ledger = memoryLedger();
    const owned: NativePurchase[] = [{ id: 'locknet_yearly', token: 'tok-bbbbbbbbbb', transactionId: 'GPA.Y9' }];
    await bill(plugin({ status: 'cancelled' }, owned), reply(200, false), ledger).restore(NOW); // signed out: not attached to anyone
    const r = await ledger.load();
    expect(r).toHaveLength(1);
    expect(storeMembership(r, NOW, 'acct-1')).toEqual(member(200, 'yearly'));
  });

  it('a Stripe subscription is written down the same way when the order is committed', async () => {
    const ledger = memoryLedger();
    const kv: KeyValue = { get: async () => null, set: () => {}, remove: () => {} };
    const b = new StripeBilling({ verifier: new Verifier({ baseUrl: BASE, fetch: reply(365, true), session: () => ({ accountId: 'acct-1', token: 't' }) }), ledger, kv, returnUrl: () => '', redirect: () => {}, clock: () => NOW });
    const r = await b.handleReturn('?checkout=success&product=locknet_yearly&session_id=cs_test_abc123');
    if (r?.status !== 'delivered') throw new Error('not delivered');
    await r.commit();
    expect((await ledger.load())[0]).toMatchObject({ id: 'locknet_yearly', txn: 'cs_test_abc123', until: member(365).until, acct: 'acct-1' });
  });

  it('the whole story: bought signed in, refunded on the account, synced: the device loses it; bought signed out, it stays', async () => {
    const ledger = memoryLedger();
    const signedIn = bill(plugin({ status: 'purchased', id: 'locknet_monthly', token: 'tok-aaaaaaaaaa', transactionId: 'GPA.S1' }), reply(25, true), ledger, { accountId: 'acct-1', token: 't' });
    const p = newProfile(NOW);
    const res = await signedIn.purchase('locknet_monthly');
    if (res.ok) { p.member = member(25); await res.finish?.(); }
    // The account's record: refunded.
    applyEntitlements(p, ent({ member: null }), NOW, storeMembership(await ledger.load(), NOW, 'acct-1'));
    expect(p.member).toBeNull();

    const ledger2 = memoryLedger();
    const signedOut = bill(plugin({ status: 'purchased', id: 'locknet_monthly', token: 'tok-bbbbbbbbbb', transactionId: 'GPA.S2' }), reply(25, false), ledger2);
    const q = newProfile(NOW);
    const res2 = await signedOut.purchase('locknet_monthly');
    if (res2.ok) { q.member = member(25); await res2.finish?.(); }
    applyEntitlements(q, ent({ member: null }), NOW, storeMembership(await ledger2.load(), NOW, 'acct-1'));
    expect(q.member).toEqual(member(25));
  });
});
