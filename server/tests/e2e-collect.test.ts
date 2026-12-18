// The game's own LOCKNET client and collector (src/locknet/api.ts, collect.ts), run against the real Worker and a real
// local D1: a hint pack the account paid for while nobody was there to take it is collected once through "Sync purchases",
// a lost reply is repeated to the same claim, and tokens already delivered are never offered to a second device.

import { describe, it, expect } from 'vitest';
import { World, TEST_ENV } from './helpers';
import { createClient, type LocknetClient } from '../../src/locknet/api';
import { collectUndelivered } from '../../src/locknet/collect';
import { applyEntitlements } from '../../src/locknet/sync';
import { memoryClaims } from '../../src/billing/claims';
import { newProfile } from '../../src/profile';

const SID = 'cs_test_a1B2c3D4e5F6g7H8';

async function sign(body: string, t: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(TEST_ENV.STRIPE_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`))), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function paidWhileAway(w: World, accountId: string, productId = 'hints_10', sid = SID, intent = 'pi_3AbCdEfGhIjKlMnO') {
  const object = {
    id: sid, object: 'checkout.session', mode: 'payment', status: 'complete', payment_status: 'paid', amount_total: 149, consent: { terms_of_service: 'accepted' }, livemode: false,
    metadata: { productId, accountId }, client_reference_id: accountId, subscription: null, payment_intent: intent,
  };
  const body = JSON.stringify({ id: 'evt_1', object: 'event', type: 'checkout.session.completed', livemode: false, data: { object } });
  const t = Math.floor(w.clock.now / 1000);
  const r = await w.post('/v1/stripe/webhook', undefined, { raw: body, headers: { 'Stripe-Signature': `t=${t},v1=${await sign(body, t)}` } });
  expect(r.status).toBe(200);
}

/** The game's client, talking to the real Worker. `loseReplies` makes the answer to every call vanish AFTER the Worker has done its work. */
function game(w: World, token: string, o: { loseReplies?: () => boolean } = {}): LocknetClient {
  return createClient({
    base: 'https://locknet.test', token: () => token,
    fetch: async (input, init) => {
      const res = await w.app.fetch(new Request(input as string, { ...init, headers: { ...(init?.headers as Record<string, string>), 'CF-Connecting-IP': '203.0.113.7' } }), w.env);
      if (o.loseReplies?.()) throw new TypeError('network connection lost');
      return res;
    },
  });
}

/** One device: a profile and a ledger of its own. */
function device() {
  const profile = newProfile(0);
  profile.tokens.paid = 0;
  let saves = 0;
  const book = memoryClaims();
  return { profile, book, saves: () => saves, save: () => { saves++; } };
}

async function sync(d: ReturnType<typeof device>, client: LocknetClient, accountId: string) {
  const ent = await client.getEntitlements();
  applyEntitlements(d.profile, ent, 0); // the game's own "Sync purchases"
  return collectUndelivered({ accountId, api: client, ledger: d.book, undelivered: ent.undelivered, profile: () => d.profile, save: d.save, now: 0 });
}

describe('Sync purchases against the real service', () => {
  it('delivers a pack paid for while nobody was there exactly once, and never offers it to a second device', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    await paidWhileAway(w, a.accountId);
    const client = game(w, a.token);

    const phone = device();
    expect(await sync(phone, client, a.accountId)).toEqual({ tokens: 10, packs: 1, later: false });
    expect(phone.profile.tokens.paid).toBe(10);
    expect(phone.saves()).toBe(1);
    expect(await sync(phone, client, a.accountId)).toEqual({ tokens: 0, packs: 0, later: false }); // syncing again adds nothing

    // The player spends them, then signs in on a tablet: the account's total says 10 bought, but they were delivered, so they stay spent.
    phone.profile.tokens.paid = 0;
    const tablet = device();
    expect((await client.getEntitlements()).tokens).toBe(10);
    expect(await sync(tablet, client, a.accountId)).toEqual({ tokens: 0, packs: 0, later: false });
    expect(tablet.profile.tokens.paid).toBe(0);
  });

  it('a lost reply costs nothing: the next sync asks again with the same claim, though the server no longer lists the pack', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    await paidWhileAway(w, a.accountId, 'hints_50');
    const phone = device();

    let lose = true;
    const flaky = game(w, a.token, { loseReplies: () => lose });
    // The entitlements GET must get through; only the claim's reply is lost.
    const entClient = game(w, a.token);
    const ent = await entClient.getEntitlements();
    const first = await collectUndelivered({ accountId: a.accountId, api: flaky, ledger: phone.book, undelivered: ent.undelivered, profile: () => phone.profile, save: phone.save, now: 0 });
    expect(first).toEqual({ tokens: 0, packs: 0, later: true });
    expect(phone.profile.tokens.paid).toBe(0);
    expect(Object.keys(await phone.book.claims())).toHaveLength(1);

    // The server did bind the pack to that claim, so it is no longer "undelivered" ...
    expect((await entClient.getEntitlements()).undelivered).toEqual([]);
    // ... and the retry still gets the tokens, once.
    lose = false;
    expect(await sync(phone, entClient, a.accountId)).toEqual({ tokens: 50, packs: 1, later: false });
    expect(phone.profile.tokens.paid).toBe(50);
    expect(await sync(phone, entClient, a.accountId)).toEqual({ tokens: 0, packs: 0, later: false });
    expect(phone.profile.tokens.paid).toBe(50);
  });

  it('two devices of the same account syncing together: one gets the pack, the other nothing', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    await paidWhileAway(w, a.accountId);
    const client = game(w, a.token);
    const [d1, d2] = [device(), device()];
    const got = await Promise.all([sync(d1, client, a.accountId), sync(d2, client, a.accountId)]);
    expect(got.map((g) => g.tokens).sort((x, y) => x - y)).toEqual([0, 10]);
    expect(d1.profile.tokens.paid + d2.profile.tokens.paid).toBe(10);
  });

  it('a refunded pack is not collected, and neither is another account\'s', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    await paidWhileAway(w, a.accountId, 'hints_10', SID, 'pi_refunded0000001');
    await paidWhileAway(w, b.accountId, 'hints_50', 'cs_test_Z9y8X7w6V5u4T3s2', 'pi_bobbys000000001');
    const body = JSON.stringify({ id: 'evt_2', object: 'event', type: 'charge.refunded', livemode: false, data: { object: { id: 'ch_1', payment_intent: 'pi_refunded0000001', refunded: true } } });
    const t = Math.floor(w.clock.now / 1000);
    await w.post('/v1/stripe/webhook', undefined, { raw: body, headers: { 'Stripe-Signature': `t=${t},v1=${await sign(body, t)}` } });

    const alice = device();
    expect(await sync(alice, game(w, a.token), a.accountId)).toEqual({ tokens: 0, packs: 0, later: false });
    const bobby = device();
    expect(await sync(bobby, game(w, b.token), b.accountId)).toEqual({ tokens: 50, packs: 1, later: false });
  });

  it('a claim kept from an earlier login is not mixed up with a later account on the same device', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    await paidWhileAway(w, a.accountId);
    const phone = device();
    // Alice's claim is made, then her reply is lost.
    const ent = await game(w, a.token).getEntitlements();
    await collectUndelivered({ accountId: a.accountId, api: game(w, a.token, { loseReplies: () => true }), ledger: phone.book, undelivered: ent.undelivered, profile: () => phone.profile, save: phone.save, now: 0 });
    // Bobby signs in on the same phone: Alice's claim is not his to ask for.
    expect(await sync(phone, game(w, b.token), b.accountId)).toEqual({ tokens: 0, packs: 0, later: false });
    expect(phone.profile.tokens.paid).toBe(0);
    // Alice signs back in: she still gets it.
    expect(await sync(phone, game(w, a.token), a.accountId)).toEqual({ tokens: 10, packs: 1, later: false });
  });
});
