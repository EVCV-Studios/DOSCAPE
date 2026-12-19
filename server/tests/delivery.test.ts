// Hint packs are delivered to exactly ONE claim. The first claim id the server sees for a purchase is bound
// to it and gets the tokens; the same claim asking again (a lost reply) gets them again; every other claim
// gets 0 and a reason. A signed-in account can list and collect what it paid for and never received.
// (Stripe is used because its webhook can record a purchase while nobody is there to receive it.)

import { describe, it, expect } from 'vitest';
import { World, jsonReply, TEST_ENV } from './helpers';

const SID = 'cs_test_a1B2c3D4e5F6g7H8';
const SID2 = 'cs_test_Z9y8X7w6V5u4T3s2';
const INTENT = 'pi_3AbCdEfGhIjKlMnO';
const C1 = 'claim-1111111111111111';
const C2 = 'claim-2222222222222222';

const session = (over: Record<string, unknown> = {}) => ({
  id: SID, object: 'checkout.session', mode: 'payment', status: 'complete', payment_status: 'paid', amount_total: 149, consent: { terms_of_service: 'accepted' }, livemode: false,
  metadata: { productId: 'hints_10' }, client_reference_id: null, subscription: null, payment_intent: INTENT, ...over,
});

function stripe(w: World, table: Record<string, unknown>) {
  w.outside = (url) => {
    const path = url.replace('https://api.stripe.com/v1', '').split('?')[0];
    return path in table ? jsonReply(table[path]) : jsonReply({ error: { message: 'No such thing' } }, 404);
  };
}

async function sign(body: string, t: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(TEST_ENV.STRIPE_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`))), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function webhook(w: World, type: string, object: unknown) {
  const body = JSON.stringify({ id: 'evt_1', object: 'event', type, livemode: false, data: { object } });
  const t = Math.floor(w.clock.now / 1000);
  return w.post('/v1/stripe/webhook', undefined, { raw: body, headers: { 'Stripe-Signature': `t=${t},v1=${await sign(body, t)}` } });
}

const verify = (w: World, o: { productId?: string; transaction?: string; claimId?: string; token?: string; accountId?: string } = {}) =>
  w.post('/v1/purchases/verify', {
    platform: 'stripe', productId: o.productId ?? 'hints_10', transaction: o.transaction ?? SID,
    ...(o.claimId ? { claimId: o.claimId } : {}), ...(o.accountId ? { accountId: o.accountId } : {}),
  }, { token: o.token });
const claim = (w: World, token: string | undefined, purchaseId: unknown, claimId: unknown = C1) =>
  w.post('/v1/purchases/claim', { purchaseId, claimId }, { token });
const entitlements = async (w: World, token: string) => (await w.get('/v1/entitlements', { token })).json;
const tokensOf = (r: { json: any }) => [r.json.grants.tokens, r.json.delivery]; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The old game derived its claim id from the receipt (SHA-256 of "platform:transaction"), so anyone holding the receipt could compute it. */
async function receiptDerivedClaim(platform: string, transaction: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${platform}:${transaction}`)));
  return [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

describe('a hint pack is delivered to exactly one claim', () => {
  it('blocks stored test packs, claims and delivery retries after switching to strict mode', async () => {
    const w = new World();
    const { token, accountId } = await w.signup('ALICE');
    stripe(w, { ['/checkout/sessions/' + SID]: session() });
    expect(tokensOf(await verify(w, { claimId: C1 }))).toEqual([10, 'delivered']);
    await webhook(w, 'checkout.session.completed', session({ id: SID2, metadata: { accountId, productId: 'hints_10' } }));
    const { undelivered } = await entitlements(w, token);
    expect(undelivered).toHaveLength(1);
    w.env.ACCEPT_TEST_PURCHASES = 'false';
    expect(await entitlements(w, token)).toMatchObject({ tokens: 0, undelivered: [] });
    expect((await claim(w, token, undelivered[0].purchaseId)).json.error).toBe('test_purchase_not_accepted');
    expect((await verify(w, { claimId: C1, token })).json.error).toBe('test_purchase_not_accepted');
    expect(await w.db.prepare('SELECT account_id FROM purchases WHERE transaction_id = ?').bind(SID).first('account_id')).toBeNull();
  });

  it('the first claim gets the tokens, the same claim gets them again, and nobody else does (with a reason)', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    expect(tokensOf(await verify(w, { claimId: C1 }))).toEqual([10, 'delivered']);
    expect(tokensOf(await verify(w, { claimId: C1 }))).toEqual([10, 'repeated']); // the reply was lost: asking again is safe
    expect(tokensOf(await verify(w, { claimId: C2 }))).toEqual([0, 'already_delivered']);
    expect(tokensOf(await verify(w))).toEqual([0, 'already_delivered']);
    expect(tokensOf(await verify(w, { claimId: C1 }))).toEqual([10, 'repeated']); // and the owner of the claim is not locked out by the others
    expect(await w.db.prepare('SELECT delivered_claim FROM purchases').first()).toEqual({ delivered_claim: C1 });
  });

  it('holding the receipt is not enough: a claim made from the receipt itself (the old way) takes nothing once the real claim has it', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    expect(tokensOf(await verify(w, { claimId: 'ab12cd34ef56ab12cd34ef56ab12cd34' }))).toEqual([10, 'delivered']); // the buyer's random claim
    const guessable = await receiptDerivedClaim('stripe', SID);
    expect(tokensOf(await verify(w, { claimId: guessable }))).toEqual([0, 'already_delivered']);
    expect(tokensOf(await verify(w, { claimId: guessable }))).toEqual([0, 'already_delivered']); // asking again, forever, changes nothing
  });

  it('a purchase with no claim at all is delivered once and cannot be repeated (nothing to repeat it to)', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    expect(tokensOf(await verify(w))).toEqual([10, 'delivered']);
    expect(tokensOf(await verify(w))).toEqual([0, 'already_delivered']);
    expect(tokensOf(await verify(w, { claimId: C1 }))).toEqual([0, 'already_delivered']);
  });

  it('two requests at the same moment: one claim wins; the same claim twice is paid as one purchase would be', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    const race = await Promise.all([verify(w, { claimId: C1 }), verify(w, { claimId: C2 })]);
    expect(race.map((r) => r.json.grants.tokens).sort()).toEqual([0, 10]);
    const w2 = new World();
    stripe(w2, { [`/checkout/sessions/${SID}`]: session() });
    const same = await Promise.all([verify(w2, { claimId: C1 }), verify(w2, { claimId: C1 })]);
    expect(same.map((r) => r.json.grants.tokens)).toEqual([10, 10]); // one purchase, one claim: both replies carry it, the ledger paid out once
    expect(await w2.db.prepare('SELECT COUNT(*) AS n, SUM(tokens) AS t FROM purchases').first()).toEqual({ n: 1, t: 10 });
  });

  it('a hint pack already recorded is served from the ledger: a lost reply is repeated even when Stripe cannot be asked', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    expect(tokensOf(await verify(w, { claimId: C1 }))).toEqual([10, 'delivered']);
    w.outside = () => jsonReply({ error: { message: 'down' } }, 503); // Stripe is down from now on
    const before = w.outbound.length;
    expect(tokensOf(await verify(w, { claimId: C1 }))).toEqual([10, 'repeated']);
    expect(tokensOf(await verify(w, { claimId: C2 }))).toEqual([0, 'already_delivered']);
    expect(w.outbound.length).toBe(before); // not one call to Stripe
    // A refund still wins over a repeat.
    await webhook(w, 'charge.refunded', { id: 'ch_1', payment_intent: INTENT, refunded: true });
    const r = await verify(w, { claimId: C1 });
    expect([r.status, r.json.error]).toEqual([403, 'purchase_revoked']);
  });

  it('what is not a hint pack says so: nothing to deliver', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session({ metadata: { productId: 'disk02' } }) });
    const r = await verify(w, { productId: 'disk02', claimId: C1 });
    expect(r.json).toMatchObject({ grants: { owned: ['disk02'], tokens: 0 }, delivery: 'none' });
  });

  it('a webhook never delivers: it only records, and the tokens wait for a claim', async () => {
    const w = new World();
    await webhook(w, 'checkout.session.completed', session());
    expect(await w.db.prepare('SELECT delivered_at, delivered_claim FROM purchases').first()).toEqual({ delivered_at: null, delivered_claim: null });
  });
});

describe('a purchase that belongs to an account is handed over to that account only', () => {
  it('an anonymous caller with the receipt gets nothing from it; the account\'s own login gets it, and another account is refused', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    await webhook(w, 'checkout.session.completed', session({ metadata: { productId: 'hints_10', accountId: a.accountId } }));

    expect(tokensOf(await verify(w, { claimId: C2 }))).toEqual([0, 'account_only']); // someone who only has the receipt
    const other = await verify(w, { claimId: C2, token: b.token });
    expect([other.status, other.json.error]).toEqual([409, 'receipt_claimed']);
    expect(await w.db.prepare('SELECT delivered_at FROM purchases').first()).toEqual({ delivered_at: null }); // still waiting for its owner
    expect(tokensOf(await verify(w, { claimId: C1, token: a.token }))).toEqual([10, 'delivered']);
  });
});

describe('collecting what an account paid for and never received', () => {
  /** A hint pack the Stripe webhook recorded for the account while the buyer never came back. */
  async function boughtWhileAway(w: World, productId = 'hints_10', sid = SID, intent = INTENT) {
    const a = await w.signup('ALICE');
    await webhook(w, 'checkout.session.completed', session({ id: sid, payment_intent: intent, metadata: { productId, accountId: a.accountId }, client_reference_id: a.accountId }));
    return a;
  }

  it('the entitlements list it; claiming delivers it once; it is not listed again', async () => {
    const w = new World();
    const a = await boughtWhileAway(w);
    const before = await entitlements(w, a.token);
    expect(before.undelivered).toEqual([{ purchaseId: expect.any(Number), tokens: 10 }]);
    expect(before.tokens).toBe(10); // the total bought, for information
    const id = before.undelivered[0].purchaseId;

    const got = await claim(w, a.token, id, C1);
    expect(got.status).toBe(200);
    expect(got.json).toMatchObject({ ok: true, purchaseId: id, productId: 'hints_10', grants: { owned: [], member: null, tokens: 10 }, delivery: 'delivered' });
    expect((await entitlements(w, a.token)).undelivered).toEqual([]);
    expect((await entitlements(w, a.token)).tokens).toBe(10);
  });

  it('a retry with the same claim repeats the tokens (the reply was lost); any other claim gets 0 and a reason', async () => {
    const w = new World();
    const a = await boughtWhileAway(w);
    const id = (await entitlements(w, a.token)).undelivered[0].purchaseId;
    expect(tokensOf(await claim(w, a.token, id, C1))).toEqual([10, 'delivered']);
    expect(tokensOf(await claim(w, a.token, id, C1))).toEqual([10, 'repeated']);
    expect(tokensOf(await claim(w, a.token, id, C2))).toEqual([0, 'already_delivered']);
    expect(tokensOf(await claim(w, a.token, id, C1))).toEqual([10, 'repeated']);
  });

  it('what was delivered through the player\'s own check is never listed again: spent tokens are not restored', async () => {
    const w = new World();
    const a = await boughtWhileAway(w);
    stripe(w, { [`/checkout/sessions/${SID}`]: session({ metadata: { productId: 'hints_10' } }) });
    expect(tokensOf(await verify(w, { claimId: C1, token: a.token }))).toEqual([10, 'delivered']);
    expect((await entitlements(w, a.token)).undelivered).toEqual([]);
    const id = (await w.db.prepare('SELECT id FROM purchases').first<{ id: number }>())!.id;
    expect(tokensOf(await claim(w, a.token, id, C2))).toEqual([0, 'already_delivered']); // a second device collects nothing
    expect(tokensOf(await claim(w, a.token, id, C1))).toEqual([10, 'repeated']);           // the first device\'s own retry still can
  });

  it('a purchase verified anonymously and delivered, then attached by a later login, is not offered again', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    expect(tokensOf(await verify(w, { claimId: C1 }))).toEqual([10, 'delivered']);
    const a = await w.signup('ALICE');
    expect(tokensOf(await verify(w, { claimId: C2, token: a.token }))).toEqual([0, 'already_delivered']);
    expect((await entitlements(w, a.token)).undelivered).toEqual([]);
  });

  it('lists each undelivered pack separately, and a refunded one is neither listed nor collectable', async () => {
    const w = new World();
    const a = await boughtWhileAway(w, 'hints_10', SID, INTENT);
    await webhook(w, 'checkout.session.completed', session({ id: SID2, payment_intent: 'pi_second000000001', metadata: { productId: 'hints_50', accountId: a.accountId } }));
    const list = (await entitlements(w, a.token)).undelivered as { purchaseId: number; tokens: number }[];
    expect(list.map((u) => u.tokens)).toEqual([10, 50]);
    await webhook(w, 'charge.refunded', { id: 'ch_1', payment_intent: INTENT, refunded: true });
    const after = (await entitlements(w, a.token)).undelivered as { purchaseId: number; tokens: number }[];
    expect(after.map((u) => u.tokens)).toEqual([50]);
    const gone = await claim(w, a.token, list[0].purchaseId);
    expect([gone.status, gone.json.error]).toEqual([403, 'purchase_revoked']);
    expect(tokensOf(await claim(w, a.token, list[1].purchaseId))).toEqual([50, 'delivered']);
  });

  it('only the account\'s own purchases can be claimed: another account\'s, a missing one and a login-less call are all refused alike', async () => {
    const w = new World();
    const a = await boughtWhileAway(w);
    const b = await w.signup('BOBBY');
    const id = (await entitlements(w, a.token)).undelivered[0].purchaseId;
    for (const [label, r] of [
      ['another account', await claim(w, b.token, id)],
      ['missing', await claim(w, a.token, 999_999)],
    ] as const) expect([label, r.status, r.json.error], label).toEqual([label, 404, 'unknown_purchase']);
    expect((await claim(w, undefined, id)).status).toBe(401);
    expect((await claim(w, 'x'.repeat(40), id)).status).toBe(401);
    expect(await w.db.prepare('SELECT delivered_at FROM purchases').first()).toEqual({ delivered_at: null }); // nothing was taken
  });

  it('refuses a purchase that is not a hint pack, and a malformed request', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    await webhook(w, 'checkout.session.completed', session({ metadata: { productId: 'disk02', accountId: a.accountId } }));
    const id = (await w.db.prepare('SELECT id FROM purchases').first<{ id: number }>())!.id;
    const notPack = await claim(w, a.token, id);
    expect([notPack.status, notPack.json.error]).toEqual([400, 'not_consumable']);
    for (const bad of [0, -1, 1.5, '1', null, undefined, 2 ** 60]) {
      const r = await claim(w, a.token, bad);
      expect([r.status, r.json.error], String(bad)).toEqual([400, 'bad_purchase']);
    }
    for (const bad of ['short', 'has spaces in it!!', 'x'.repeat(65), 12345678, null]) {
      const r = await claim(w, a.token, id, bad);
      expect([r.status, r.json.error], String(bad)).toEqual([400, 'bad_claim']);
    }
    const none = await w.post('/v1/purchases/claim', { purchaseId: id }, { token: a.token }); // a claim id is required here
    expect([none.status, none.json.error]).toEqual([400, 'bad_claim']);
    expect((await w.get('/v1/purchases/claim')).status).toBe(405);
  });

  it('limits claims to 60 an hour per account', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await claim(w, a.token, 1)).status;
    expect(last).toBe(429);
  });

  it('a purchase whose account was deleted is cut loose: nobody\'s list, and only the receipt can collect it (as before)', async () => {
    const w = new World();
    const a = await boughtWhileAway(w);
    await w.del('/v1/accounts/me', { token: a.token });
    stripe(w, { [`/checkout/sessions/${SID}`]: session({ metadata: { productId: 'hints_10' } }) });
    expect(tokensOf(await verify(w, { claimId: C1 }))).toEqual([10, 'delivered']);
  });
});
