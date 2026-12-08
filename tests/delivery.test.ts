// Hint packs are delivered to exactly ONE claim (the server's half is server/tests/delivery.test.ts). The game's half:
//   * the claim id is random, kept in the local ledger under the purchase BEFORE the server is asked, and sent again on a retry;
//   * a pack the account paid for and never received is collected once, through "Sync purchases" or "Restore purchases";
//   * tokens already delivered (and maybe spent) are never put back.

import { describe, it, expect, vi } from 'vitest';
import { newProfile } from '../src/profile';
import { memoryLedger, buy, recoverPurchases, type Ledger } from '../src/billing';
import { claimStore, memoryClaims, newClaimId } from '../src/billing/claims';
import { NativeBilling } from '../src/billing/native';
import type { NativePurchase, StorePlugin } from '../src/billing/nativePlugin';
import { StripeBilling, type KeyValue } from '../src/billing/stripe';
import { Verifier } from '../src/billing/verify';
import { applyEntitlements } from '../src/locknet/sync';
import { cleanUndelivered, createClient, LocknetError, type ClaimResult, type Entitlements } from '../src/locknet/api';
import { collectUndelivered } from '../src/locknet/collect';

const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);
const BASE = 'https://locknet.test';
const HEX32 = /^[0-9a-f]{32}$/;

// ── mocks ────────────────────────────────────────────────────────────────
type Reply = { status: number; body?: unknown } | Error;
function mockFetch(answer: (url: string, body: Record<string, any>) => Reply) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const calls: { url: string; json: Record<string, any> }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fn = (async (url: string, init: RequestInit = {}) => {
    const json = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    calls.push({ url, json });
    const r = answer(url, json);
    if (r instanceof Error) throw r;
    return { status: r.status, ok: r.status < 400, json: async () => { if (r.body === undefined) throw new Error('no body'); return r.body; } } as Response;
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const ok = (tokens: number, extra: Record<string, unknown> = {}) => ({ status: 200, body: { ok: true, grants: { owned: [], member: null, tokens }, transactionId: 'srv', attached: false, delivery: tokens ? 'delivered' : 'already_delivered', ...extra } });

function mockPlugin(o: { buy?: Awaited<ReturnType<StorePlugin['buy']>>; unfinished?: NativePurchase[] } = {}) {
  const finished: Parameters<StorePlugin['finish']>[0][] = [];
  const plugin: StorePlugin = {
    products: vi.fn(async () => ({ products: [] })),
    buy: vi.fn(async () => o.buy ?? { status: 'cancelled' as const }),
    unfinished: vi.fn(async () => ({ purchases: o.unfinished ?? [] })),
    finish: vi.fn(async (a) => { finished.push(a); }),
    owned: vi.fn(async () => ({ purchases: [] })),
    addListener: vi.fn(async () => ({ remove: async () => {} })),
  };
  return { plugin, finished };
}
const native = (plugin: StorePlugin, f: typeof fetch, ledger: Ledger, platform: 'apple' | 'google' = 'google') =>
  new NativeBilling({ plugin, platform, verifier: new Verifier({ baseUrl: BASE, fetch: f }), ledger, clock: () => T0 });

const PACK: NativePurchase = { id: 'hints_10', token: 'purchase-token-aaaa', transactionId: 'GPA.1111' };

// ── the claim ledger ─────────────────────────────────────────────────────
describe('claim ids', () => {
  it('are random: two ledgers (two devices, or two installs) never make the same claim for the same purchase', async () => {
    const a = await memoryLedger().claimFor('google:GPA.1111');
    const b = await memoryLedger().claimFor('google:GPA.1111');
    expect(a).toMatch(HEX32);
    expect(b).toMatch(HEX32);
    expect(a).not.toBe(b);
    expect(newClaimId()).not.toBe(newClaimId());
  });

  it('are kept: the same purchase gets the same claim every time, another purchase another claim, until it is dropped', async () => {
    const l = memoryLedger();
    const a = await l.claimFor('k1');
    expect(await l.claimFor('k1')).toBe(a);
    expect(await l.claimFor('k2')).not.toBe(a);
    expect(Object.keys(await l.claims()).sort()).toEqual(['k1', 'k2']);
    await l.dropClaim('k1');
    expect(Object.keys(await l.claims())).toEqual(['k2']);
    expect(await l.claimFor('k1')).not.toBe(a); // forgotten means forgotten
  });

  it('are written to storage BEFORE they are handed out, and many at the same moment do not lose each other', async () => {
    const events: string[] = [];
    let stored: Record<string, string> = {};
    const book = claimStore(async () => ({ ...stored }), async (c) => { await Promise.resolve(); stored = { ...c }; events.push(`saved:${Object.keys(c).length}`); });
    const ids = await Promise.all(Array.from({ length: 20 }, (_, i) => book.claimFor(`purchase-${i}`)));
    expect(new Set(ids).size).toBe(20);
    expect(Object.keys(stored)).toHaveLength(20);            // none overwritten by another
    for (let i = 0; i < 20; i++) expect(stored[`purchase-${i}`]).toBe(ids[i]); // what was handed out is what was written
    expect(events).toHaveLength(20);
  });

  it('survive a restart: they live in the stored map, not in memory', async () => {
    let stored: Record<string, string> = {};
    const open = () => claimStore(async () => ({ ...stored }), (c) => { stored = { ...c }; });
    const first = await open().claimFor('k');
    expect(await open().claimFor('k')).toBe(first);
    expect(await memoryClaims().claims()).toEqual({});
  });
});

// ── NativeBilling ────────────────────────────────────────────────────────
describe('NativeBilling hint packs', () => {
  it('make the claim and keep it BEFORE the server is asked, send it with the receipt, and forget it once delivered', async () => {
    const ledger = memoryLedger();
    const seen: { sent: string; stored: Record<string, string> }[] = [];
    const f = mockFetch((_u, body) => { seen.push({ sent: body.claimId, stored: {} }); return ok(10); });
    // At the moment of the call, look into the ledger.
    const inner = f.fn;
    const spy = (async (u: string, i: RequestInit) => { seen.push({ sent: '', stored: await ledger.claims() }); return inner(u, i); }) as unknown as typeof fetch;
    const { plugin, finished } = mockPlugin({ buy: { status: 'purchased', ...PACK } });
    const p = newProfile(T0);
    const res = await buy(native(plugin, spy, ledger), p, 'hints_10', T0);

    expect(res.ok).toBe(true);
    expect(p.tokens.paid).toBe(10);
    const claim = f.calls[0].json.claimId as string;
    expect(claim).toMatch(HEX32);
    expect(seen[0].stored).toEqual({ 'google:GPA.1111': claim }); // already in the ledger when the server was asked
    expect(finished).toHaveLength(1);
    expect(await ledger.claims()).toEqual({}); // delivered for good: the receipt says so
    expect((await ledger.load())[0]).toMatchObject({ id: 'hints_10', txn: 'GPA.1111' });
  });

  it('send the SAME claim when the app died before the delivery was finished, so the server repeats the tokens instead of refusing them', async () => {
    const ledger = memoryLedger();
    const f = mockFetch(() => ok(10));
    // First run: the server answers, then the app dies: no profile save, no receipt, no finish.
    const first = await native(mockPlugin({ buy: { status: 'purchased', ...PACK } }).plugin, f.fn, ledger).purchase('hints_10');
    expect(first.ok).toBe(true);
    expect(await ledger.load()).toEqual([]);
    expect(Object.keys(await ledger.claims())).toEqual(['google:GPA.1111']);

    // Next start: the store still holds it, and the same claim goes to the server (which says "repeated").
    const f2 = mockFetch(() => ok(10, { delivery: 'repeated' }));
    const p = newProfile(T0);
    const got = await recoverPurchases(native(mockPlugin({ unfinished: [PACK] }).plugin, f2.fn, ledger), p, T0);
    expect(got).toEqual(['hints_10']);
    expect(f2.calls[0].json.claimId).toBe(f.calls[0].json.claimId);
    expect(p.tokens.paid).toBe(10);
    expect(await ledger.claims()).toEqual({});
  });

  it('recover a Google pack the server consumed before the app died, though the store no longer hands it back (from what the claim kept)', async () => {
    const ledger = memoryLedger();
    const f = mockFetch(() => ok(10));
    // First run: the server's check consumed it with Google and answered, then the app died before saving anything.
    await native(mockPlugin({ buy: { status: 'purchased', ...PACK } }).plugin, f.fn, ledger).purchase('hints_10');
    expect(Object.keys(await ledger.kept())).toEqual(['google:GPA.1111']);

    // Next start, with no signal: nothing is granted unverified, and the claim is still kept.
    const down = mockFetch(() => new Error('offline'));
    const p = newProfile(T0);
    const gone = mockPlugin({ unfinished: [] });
    expect(await recoverPurchases(native(gone.plugin, down.fn, ledger), p, T0)).toEqual([]);
    expect(p.tokens.paid).toBe(0);
    expect(Object.keys(await ledger.kept())).toEqual(['google:GPA.1111']);

    // With signal: the same token and the same claim go to the server, the tokens arrive once, and the store is not asked to finish it.
    const f2 = mockFetch(() => ok(10, { delivery: 'repeated' }));
    expect(await recoverPurchases(native(gone.plugin, f2.fn, ledger), p, T0)).toEqual(['hints_10']);
    expect(f2.calls[0].json).toMatchObject({ platform: 'google', productId: 'hints_10', transaction: PACK.token, claimId: f.calls[0].json.claimId });
    expect(p.tokens.paid).toBe(10);
    expect(gone.finished).toEqual([]);
    expect(await ledger.claims()).toEqual({});
    expect(await ledger.kept()).toEqual({});
    // And never again.
    const f3 = mockFetch(() => ok(10));
    expect(await recoverPurchases(native(gone.plugin, f3.fn, ledger), p, T0)).toEqual([]);
    expect(f3.calls).toHaveLength(0);
    expect(p.tokens.paid).toBe(10);
  });

  it('a kept pack the server refuses (refunded) is forgotten, and one the store still holds is delivered once, by the store\'s copy', async () => {
    const ledger = memoryLedger();
    await ledger.claimFor('google:GPA.1111', JSON.stringify(PACK));
    const refused = mockFetch(() => ({ status: 403, body: { ok: false, error: 'purchase_revoked' } }));
    const p = newProfile(T0);
    expect(await recoverPurchases(native(mockPlugin().plugin, refused.fn, ledger), p, T0)).toEqual([]);
    expect(await ledger.claims()).toEqual({});
    expect(await ledger.kept()).toEqual({});

    await ledger.claimFor('google:GPA.1111', JSON.stringify(PACK));
    const f = mockFetch(() => ok(10));
    const held = mockPlugin({ unfinished: [PACK] });
    expect(await recoverPurchases(native(held.plugin, f.fn, ledger), p, T0)).toEqual(['hints_10']);
    expect(f.calls).toHaveLength(1);
    expect(held.finished).toHaveLength(1);
    expect(p.tokens.paid).toBe(10);
  });

  it('a claim that is not the first for the purchase gets 0 tokens and the game adds none (and still finishes the purchase)', async () => {
    const f = mockFetch(() => ok(0)); // already delivered to another claim
    const { plugin, finished } = mockPlugin({ buy: { status: 'purchased', ...PACK } });
    const p = newProfile(T0);
    const before = p.tokens.paid;
    const res = await buy(native(plugin, f.fn, memoryLedger()), p, 'hints_10', T0);
    expect(res.ok).toBe(true);
    expect(p.tokens.paid).toBe(before);
    expect(finished).toHaveLength(1);
  });

  it('two different hint packs get two different claims', async () => {
    const ledger = memoryLedger();
    const f = mockFetch(() => ok(10));
    for (const n of [{ ...PACK, token: 'tok-a-aaaaaaaaaa', transactionId: 'GPA.A' }, { ...PACK, token: 'tok-b-bbbbbbbbbb', transactionId: 'GPA.B' }]) {
      await native(mockPlugin({ buy: { status: 'purchased', ...n } }).plugin, f.fn, ledger).purchase('hints_10');
    }
    expect(f.calls[0].json.claimId).not.toBe(f.calls[1].json.claimId);
  });

  it('a disk has no claim: nothing is made, kept or sent', async () => {
    const ledger = memoryLedger();
    const f = mockFetch(() => ok(0, { grants: { owned: ['disk02'], member: null, tokens: 0 } }));
    await native(mockPlugin({ buy: { status: 'purchased', id: 'disk02', token: 'tok-disk-aaaaa', transactionId: 'GPA.D' } }).plugin, f.fn, ledger).purchase('disk02');
    expect(f.calls[0].json.claimId).toBeUndefined();
    expect(await ledger.claims()).toEqual({});
  });
});

// ── StripeBilling ────────────────────────────────────────────────────────
describe('StripeBilling hint packs', () => {
  const memKv = (): KeyValue => { const d = new Map<string, string>(); return { get: async (k) => d.get(k) ?? null, set: (k, v) => { d.set(k, v); }, remove: (k) => { d.delete(k); } }; };
  const stripe = (f: typeof fetch, ledger: Ledger) =>
    new StripeBilling({ verifier: new Verifier({ baseUrl: BASE, fetch: f }), ledger, kv: memKv(), returnUrl: () => 'https://play.test/shop', redirect: () => {}, clock: () => T0 });
  const RETURN = '?checkout=success&product=hints_10&session_id=cs_test_abc123';

  it('keeps the claim before asking, sends the same one when the page is reloaded, and forgets it once the receipt is written', async () => {
    const ledger = memoryLedger();
    const down = mockFetch(() => new Error('offline'));
    const r1 = await stripe(down.fn, ledger).handleReturn(RETURN);
    expect(r1).toMatchObject({ status: 'error', retry: true });
    const claim = down.calls[0].json.claimId as string;
    expect(claim).toMatch(HEX32);
    expect(await ledger.claims()).toEqual({ 'stripe:cs_test_abc123': claim });

    const f = mockFetch(() => ok(10));
    const r2 = await stripe(f.fn, ledger).handleReturn(RETURN); // the reload
    expect(f.calls[0].json.claimId).toBe(claim);
    if (r2?.status !== 'delivered') throw new Error('not delivered');
    expect(r2.grants.tokens).toBe(10);
    expect(await ledger.claims()).toEqual({ 'stripe:cs_test_abc123': claim }); // until the profile is saved and the receipt written
    await r2.commit();
    expect(await ledger.claims()).toEqual({});
    expect((await ledger.load())[0]).toMatchObject({ id: 'hints_10', txn: 'cs_test_abc123' });
  });

  it('passes on what the server did with the tokens, so the page can say the pack is waiting for its account', async () => {
    for (const delivery of ['account_only', 'already_delivered', 'delivered'] as const) {
      const f = mockFetch(() => ok(delivery === 'delivered' ? 10 : 0, { delivery }));
      const r = await stripe(f.fn, memoryLedger()).handleReturn(RETURN);
      expect(r, delivery).toMatchObject({ status: 'delivered', delivery });
    }
  });
});

// ── the client for the service ───────────────────────────────────────────
describe('the LOCKNET client', () => {
  const client = (answer: (url: string, body: Record<string, any>) => Reply) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const f = mockFetch(answer);
    return { c: createClient({ base: BASE, token: () => 'sess-token', fetch: f.fn }), calls: f.calls };
  };

  it('verifyPurchase reports what the server did with the tokens, and whether it attached the purchase', async () => {
    const f = mockFetch(() => ok(0, { attached: true, delivery: 'already_delivered' }));
    const v = await new Verifier({ baseUrl: BASE, fetch: f.fn }).verifyPurchase({ platform: 'stripe', productId: 'hints_10', transaction: 'cs_1', claimId: 'abc12345' });
    expect(v).toMatchObject({ attached: true, delivery: 'already_delivered', grants: { tokens: 0 } });
    const odd = mockFetch(() => ok(5, { attached: 'yes', delivery: 'soon' }));
    expect(await new Verifier({ baseUrl: BASE, fetch: odd.fn }).verifyPurchase({ platform: 'stripe', productId: 'hints_10', transaction: 'cs_1' })).toMatchObject({ attached: false, delivery: 'none' });
  });

  it('claimPurchase posts the purchase and the claim, and returns the tokens the server gave', async () => {
    const { c, calls } = client(() => ({ status: 200, body: { ok: true, purchaseId: 7, productId: 'hints_50', grants: { owned: [], member: null, tokens: 50 }, delivery: 'delivered' } }));
    expect(await c.claimPurchase(7, 'claim-aaaaaaaa')).toEqual({ purchaseId: 7, tokens: 50, delivery: 'delivered' });
    expect(calls[0].url).toBe(`${BASE}/v1/purchases/claim`);
    expect(calls[0].json).toEqual({ purchaseId: 7, claimId: 'claim-aaaaaaaa' });
  });

  it('claimPurchase does not trust a reply that is not tokens', async () => {
    for (const grants of [{ tokens: -5 }, { tokens: 'lots' }, {}, null]) {
      const { c } = client(() => ({ status: 200, body: { ok: true, grants, delivery: 'nonsense' } }));
      expect(await c.claimPurchase(1, 'claim-aaaaaaaa'), JSON.stringify(grants)).toMatchObject({ tokens: 0, delivery: 'none' });
    }
  });

  it('getEntitlements keeps only well-formed undelivered packs (and none from an older service)', async () => {
    const { c } = client(() => ({ status: 200, body: { ok: true, owned: [], member: null, tokens: 60, revoked: [], undelivered: [{ purchaseId: 3, tokens: 10 }, { purchaseId: 0, tokens: 5 }, { purchaseId: 4, tokens: -1 }, { purchaseId: '5', tokens: 5 }, null, { purchaseId: 9, tokens: 50.9 }] } }));
    expect((await c.getEntitlements()).undelivered).toEqual([{ purchaseId: 3, tokens: 10 }, { purchaseId: 9, tokens: 50 }]);
    const old = client(() => ({ status: 200, body: { ok: true, owned: [], member: null, tokens: 0, revoked: [] } }));
    expect((await old.c.getEntitlements()).undelivered).toEqual([]);
    expect(cleanUndelivered('nonsense')).toEqual([]);
  });
});

// ── collecting what was never delivered ──────────────────────────────────
describe('collecting hint packs the account paid for and never received', () => {
  const ACCOUNT = 'a'.repeat(32);

  function setup(answer: (purchaseId: number, claimId: string) => ClaimResult | Error) {
    const profile = newProfile(T0);
    profile.tokens.paid = 4;
    const events: string[] = [];
    const calls: { purchaseId: number; claimId: string }[] = [];
    const ledger = memoryLedger();
    const drop = ledger.dropClaim.bind(ledger);
    ledger.dropClaim = async (k) => { events.push(`drop:${k}`); await drop(k); };
    const api = {
      claimPurchase: async (purchaseId: number, claimId: string) => {
        calls.push({ purchaseId, claimId });
        const r = answer(purchaseId, claimId);
        if (r instanceof Error) throw r;
        return r;
      },
    };
    const run = (undelivered: Entitlements['undelivered']) =>
      collectUndelivered({ accountId: ACCOUNT, api, ledger, undelivered, profile: () => profile, save: () => events.push(`save:${profile.tokens.paid}`), now: T0 });
    return { profile, events, calls, ledger, run };
  }
  const gave = (purchaseId: number, tokens: number): ClaimResult => ({ purchaseId, tokens, delivery: 'delivered' });

  it('claims each listed pack with a claim kept first, adds the tokens, saves, and only then forgets the claim', async () => {
    const t = setup((id) => gave(id, id === 3 ? 10 : 50));
    const got = await t.run([{ purchaseId: 3, tokens: 10 }, { purchaseId: 9, tokens: 50 }]);
    expect(got).toEqual({ tokens: 60, packs: 2, later: false });
    expect(t.profile.tokens.paid).toBe(64);
    expect(t.calls.map((c) => c.purchaseId)).toEqual([3, 9]);
    for (const c of t.calls) expect(c.claimId).toMatch(HEX32);
    expect(t.calls[0].claimId).not.toBe(t.calls[1].claimId);
    expect(t.events).toEqual([`save:14`, `drop:locknet:${ACCOUNT}:3`, `save:64`, `drop:locknet:${ACCOUNT}:9`]); // saved BEFORE each claim was forgotten
    expect(await t.ledger.claims()).toEqual({});
  });

  it('with nothing listed and nothing left open, asks nothing', async () => {
    const t = setup(() => { throw new Error('must not be asked'); });
    expect(await t.run([])).toEqual({ tokens: 0, packs: 0, later: false });
    expect(await t.run(undefined)).toEqual({ tokens: 0, packs: 0, later: false });
    expect(t.calls).toHaveLength(0);
  });

  it('no connection: the claim is kept and nothing is added; the next sync asks again with the SAME claim, even if the pack is no longer listed', async () => {
    let online = false;
    const t = setup((id) => (online ? gave(id, 10) : new LocknetError(0, 'offline')));
    expect(await t.run([{ purchaseId: 3, tokens: 10 }])).toEqual({ tokens: 0, packs: 0, later: true });
    expect(t.profile.tokens.paid).toBe(4);
    const kept = (await t.ledger.claims())[`locknet:${ACCOUNT}:3`];
    expect(kept).toMatch(HEX32);

    // The server had bound it to that claim (its reply was lost), so it no longer lists the pack: the claim is still asked for.
    online = true;
    expect(await t.run([])).toEqual({ tokens: 10, packs: 1, later: false });
    expect(t.calls.map((c) => c.claimId)).toEqual([kept, kept]);
    expect(t.profile.tokens.paid).toBe(14);
    expect(await t.ledger.claims()).toEqual({});
    expect(await t.run([])).toEqual({ tokens: 0, packs: 0, later: false }); // and now nothing is left
  });

  it('a busy or failing service is "later" too, and stops asking', async () => {
    for (const status of [429, 500, 503]) {
      const t = setup(() => new LocknetError(status, 'x'));
      expect(await t.run([{ purchaseId: 3, tokens: 10 }, { purchaseId: 4, tokens: 10 }])).toMatchObject({ tokens: 0, later: true });
      expect(t.calls, String(status)).toHaveLength(1);
      expect(Object.keys(await t.ledger.claims())).toHaveLength(1);
    }
  });

  it('tokens that went to another claim (a second device, spent long ago) are NOT added', async () => {
    const t = setup((id) => ({ purchaseId: id, tokens: 0, delivery: 'already_delivered' }));
    expect(await t.run([{ purchaseId: 3, tokens: 10 }])).toEqual({ tokens: 0, packs: 0, later: false });
    expect(t.profile.tokens.paid).toBe(4);
    expect(await t.ledger.claims()).toEqual({}); // nothing more to wait for
  });

  it('a purchase that is refunded, not this account\'s or gone is dropped, not retried for ever', async () => {
    for (const status of [400, 403, 404]) {
      const t = setup(() => new LocknetError(status, 'purchase_revoked'));
      expect(await t.run([{ purchaseId: 3, tokens: 10 }]), String(status)).toEqual({ tokens: 0, packs: 0, later: false });
      expect(await t.ledger.claims()).toEqual({});
    }
  });

  it('a login the service no longer accepts is reported to the caller (the menu logs out) and the claim is kept', async () => {
    const t = setup(() => new LocknetError(401, 'unauthorized'));
    await expect(t.run([{ purchaseId: 3, tokens: 10 }])).rejects.toMatchObject({ status: 401 });
    expect(Object.keys(await t.ledger.claims())).toHaveLength(1);
  });

  it('another account\'s open claims are left alone', async () => {
    const t = setup((id) => gave(id, 10));
    await t.ledger.claimFor(`locknet:${'b'.repeat(32)}:8`);
    await t.ledger.claimFor('google:GPA.1111'); // and a purchase's own claim is not a LOCKNET one
    expect(await t.run([])).toEqual({ tokens: 0, packs: 0, later: false });
    expect(t.calls).toHaveLength(0);
    expect(Object.keys(await t.ledger.claims()).sort()).toEqual(['google:GPA.1111', `locknet:${'b'.repeat(32)}:8`]);
  });

  it('two collections at the same moment share one run: the tokens are added once', async () => {
    const t = setup((id) => gave(id, 10));
    const both = await Promise.all([t.run([{ purchaseId: 3, tokens: 10 }]), t.run([{ purchaseId: 3, tokens: 10 }])]);
    expect(both[0]).toBe(both[1]);
    expect(t.calls).toHaveLength(1);
    expect(t.profile.tokens.paid).toBe(14);
  });

  it('the account\'s "tokens" total is information, never added: syncing purchases applies no tokens at all', () => {
    const p = newProfile(T0);
    p.tokens.paid = 2;
    applyEntitlements(p, { owned: ['disk02'], member: null, tokens: 500, revoked: [], undelivered: [{ purchaseId: 1, tokens: 500 }] }, T0);
    expect(p.tokens.paid).toBe(2); // collecting is claim by claim (collectUndelivered), never by the total
  });
});
