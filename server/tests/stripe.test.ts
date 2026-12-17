import { describe, it, expect } from 'vitest';
import { World, jsonReply, clearDb, TEST_ENV, DAY, HOUR } from './helpers';
import { verifyStripeSignature } from '../src/stripe';

const SECRET = TEST_ENV.STRIPE_WEBHOOK_SECRET;
const SID = 'cs_test_a1B2c3D4e5F6g7H8';
const SUB = 'sub_1AbCdEfGhIjK';
const sec = (ms: number) => Math.floor(ms / 1000);

// Independent of the code under test: the signature is made here with plain WebCrypto.
async function sign(body: string, t: number, secret = SECRET): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)));
  return Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
}

const session = (over: Record<string, unknown> = {}) => ({
  id: SID, object: 'checkout.session', mode: 'payment', status: 'complete', payment_status: 'paid', livemode: false,
  metadata: { productId: 'hints_10' }, client_reference_id: null, subscription: null, ...over,
});

const subscription = (over: Record<string, unknown> = {}) => ({
  id: SUB, object: 'subscription', status: 'active', current_period_end: 0, items: { data: [] }, ...over,
});

/** The fake Stripe: serves checkout sessions (and subscriptions) from a table. */
function stripe(w: World, table: Record<string, unknown>) {
  w.outside = (url) => {
    const path = url.replace('https://api.stripe.com/v1', '').split('?')[0];
    return path in table ? jsonReply(table[path]) : jsonReply({ error: { message: 'No such thing' } }, 404);
  };
}

async function webhook(w: World, type: string, object: unknown, o: { t?: number; secret?: string; header?: string; body?: string } = {}) {
  const body = o.body ?? JSON.stringify({ id: 'evt_1', object: 'event', type, livemode: false, data: { object } });
  const t = o.t ?? sec(w.clock.now);
  const header = o.header ?? `t=${t},v1=${await sign(body, t, o.secret)}`;
  return w.post('/v1/stripe/webhook', undefined, { raw: body, headers: { 'Stripe-Signature': header } });
}

describe('POST /v1/stripe/checkout', () => {
  const ask = (w: World, body: Record<string, unknown>, token?: string) =>
    w.post('/v1/stripe/checkout', { productId: 'hints_10', returnUrl: 'https://play.test/shop', ...body }, { token });
  const sent = (w: World) => new URLSearchParams(String(w.outbound[0].init?.body));

  it('makes a payment-mode Checkout Session over Stripe\'s REST API', async () => {
    const w = new World();
    w.outside = () => jsonReply({ id: SID, url: 'https://checkout.stripe.com/c/pay/cs_test_x' });
    const r = await ask(w, {});
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, url: 'https://checkout.stripe.com/c/pay/cs_test_x', sessionId: SID });

    const call = w.outbound[0];
    expect(call.url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(call.init?.method).toBe('POST');
    expect((call.init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${TEST_ENV.STRIPE_SECRET_KEY}`);
    const f = sent(w);
    expect(f.get('mode')).toBe('payment');
    expect(f.get('line_items[0][price]')).toBe('price_hints10');
    expect(f.get('line_items[0][quantity]')).toBe('1');
    expect(f.get('metadata[productId]')).toBe('hints_10');
    expect(f.get('cancel_url')).toBe('https://play.test/shop?checkout=cancel');
    // Stripe fills in the session id where the game asked for it.
    expect(f.get('success_url')).toBe('https://play.test/shop?checkout=success&product=hints_10&session_id={CHECKOUT_SESSION_ID}');
    expect(f.has('client_reference_id')).toBe(false);
  });

  it('uses subscription mode for LOCKNET and passes the product on to the subscription', async () => {
    const w = new World();
    w.outside = () => jsonReply({ id: SID, url: 'https://checkout.stripe.com/c/pay/x' });
    const { token, accountId } = await w.signup('ALICE');
    expect((await ask(w, { productId: 'locknet_yearly', returnUrl: 'https://play.test/?a=1#top' }, token)).status).toBe(200);
    const f = new URLSearchParams(String(w.outbound[0].init?.body));
    expect(f.get('mode')).toBe('subscription');
    expect(f.get('line_items[0][price]')).toBe('price_yearly');
    expect(f.get('subscription_data[metadata][productId]')).toBe('locknet_yearly');
    expect(f.get('subscription_data[metadata][accountId]')).toBe(accountId);
    expect(f.get('metadata[accountId]')).toBe(accountId);
    expect(f.get('client_reference_id')).toBe(accountId);
    expect(f.get('success_url')).toBe('https://play.test/?a=1&checkout=success&product=locknet_yearly&session_id={CHECKOUT_SESSION_ID}#top');
    expect(f.get('cancel_url')).toBe('https://play.test/?a=1&checkout=cancel#top');
  });

  it('keeps the contract with the game when the page already has a query: its own keys are replaced, never repeated', async () => {
    const w = new World();
    w.outside = () => jsonReply({ id: SID, url: 'https://checkout.stripe.com/c/pay/x' });
    await ask(w, { returnUrl: 'https://play.test/shop?checkout=success&session_id=cs_test_old&keep=1' });
    const f = sent(w);
    expect(f.get('success_url')).toBe('https://play.test/shop?keep=1&checkout=success&product=hints_10&session_id={CHECKOUT_SESSION_ID}');
    expect(f.get('cancel_url')).toBe('https://play.test/shop?keep=1&checkout=cancel');
    // The template reaches Stripe whole, with its braces.
    expect(f.get('success_url')).not.toContain('%7B');
  });

  it('ties the session to the account only for a caller logged in as that account', async () => {
    const w = new World();
    w.outside = () => jsonReply({ id: SID, url: 'https://checkout.stripe.com/c/pay/x' });
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    const wrong = await ask(w, { accountId: b.accountId }, a.token);
    expect(wrong.status).toBe(403);
    expect(wrong.json.error).toBe('account_mismatch');
    expect(w.outbound).toHaveLength(0);
    // Claiming an account without logging in does not attach anything.
    expect((await ask(w, { accountId: b.accountId })).status).toBe(200);
    expect(sent(w).has('client_reference_id')).toBe(false);
  });

  it('only sends the player back to the game\'s own origins', async () => {
    const w = new World();
    w.outside = () => jsonReply({ id: SID, url: 'https://checkout.stripe.com/c/pay/x' });
    for (const returnUrl of ['https://evil.example/shop', 'javascript:alert(1)', 'https://play.test.evil.example/', 'https://user:pw@play.test/', 'not a url', '', 42]) {
      const r = await ask(w, { returnUrl });
      expect(r.status, String(returnUrl)).toBe(400);
      expect(r.json.error).toBe('bad_return_url');
    }
    expect(w.outbound).toHaveLength(0);
    expect((await ask(w, { returnUrl: 'https://localhost/shop' })).status).toBe(200);
  });

  it('refuses unknown products and products with no price set up', async () => {
    const w = new World();
    expect((await ask(w, { productId: 'free_money' })).json.error).toBe('unknown_product');
    expect((await ask(w, { productId: 'pack01' })).json.error).toBe('not_available'); // no price id in STRIPE_PRICES
    expect(w.outbound).toHaveLength(0);
  });

  it('says so when Stripe is not set up or fails', async () => {
    const none = new World({ STRIPE_SECRET_KEY: undefined });
    expect((await ask(none, {})).status).toBe(503);
    const w = new World();
    w.outside = () => jsonReply({ error: { message: 'boom' } }, 500);
    expect((await ask(w, {})).status).toBe(502);
  });

  it('limits checkout sessions to 30 an hour per address', async () => {
    const w = new World();
    w.outside = () => jsonReply({ id: SID, url: 'https://checkout.stripe.com/c/pay/x' });
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await w.post('/v1/stripe/checkout', { productId: 'hints_10', returnUrl: 'https://play.test/' }, { ip: '198.51.100.99' })).status;
    expect(last).toBe(429);
  });
});

describe('POST /v1/purchases/verify (Stripe)', () => {
  const verify = (w: World, over: Record<string, unknown> = {}, token?: string) =>
    w.post('/v1/purchases/verify', { platform: 'stripe', productId: 'hints_10', transaction: SID, ...over }, { token });

  it('grants a hint pack once: a replayed receipt grants nothing new', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    const first = await verify(w);
    expect(first.status).toBe(200);
    expect(first.json).toMatchObject({ ok: true, transactionId: SID, grants: { owned: [], member: null, tokens: 10 } });
    const again = await verify(w);
    expect(again.status).toBe(200);
    expect(again.json).toMatchObject({ ok: true, transactionId: SID, replay: true, grants: { owned: [], member: null, tokens: 0 } });
    const n = await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>();
    expect(n!.n).toBe(1);
    // Two requests at the same moment: still one grant.
    await clearDb();
    const w2 = new World();
    stripe(w2, { [`/checkout/sessions/${SID}`]: session() });
    const both = await Promise.all([verify(w2), verify(w2)]);
    expect(both.map((r) => r.json.grants.tokens).sort()).toEqual([0, 10]);
  });

  it('grants a disk, and says it again for a replay (owned is not consumable)', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session({ metadata: { productId: 'disk02' } }) });
    const r = await verify(w, { productId: 'disk02' });
    expect(r.json.grants).toEqual({ owned: ['disk02'], member: null, tokens: 0 });
    expect((await verify(w, { productId: 'disk02' })).json.grants.owned).toEqual(['disk02']);
  });

  it('the Box Set grants every disk and pack released when it was bought; the Retro Pack every cosmetic', async () => {
    const w = new World();
    stripe(w, {
      '/checkout/sessions/cs_test_box00000001': session({ id: 'cs_test_box00000001', metadata: { productId: 'boxset' } }),
      '/checkout/sessions/cs_test_retro00001': session({ id: 'cs_test_retro00001', metadata: { productId: 'retro_pack' } }),
    });
    const box = await verify(w, { productId: 'boxset', transaction: 'cs_test_box00000001' });
    expect(box.json.grants.owned.sort()).toEqual(['boxset', 'disk02', 'disk03', 'pack01']);
    const retro = await verify(w, { productId: 'retro_pack', transaction: 'cs_test_retro00001' });
    expect(retro.json.grants.owned.sort()).toEqual(['boot_286', 'boot_pentium', 'clicks_modelm', 'clicks_typewriter', 'fx_crt', 'retro_pack', 'theme_ibmblue', 'theme_paper', 'theme_plasma']);
    // When disk 4 comes out, a later Box Set covers it; the one already bought keeps what it had.
    const later = new World({ RELEASED_PRODUCTS: 'disk02,disk03,disk04,pack01' });
    stripe(later, { '/checkout/sessions/cs_test_box00000002': session({ id: 'cs_test_box00000002', metadata: { productId: 'boxset' } }) });
    expect((await verify(later, { productId: 'boxset', transaction: 'cs_test_box00000002' })).json.grants.owned).toContain('disk04');
    expect(box.json.grants.owned).not.toContain('disk04');
  });

  it('grants LOCKNET membership with the expiry Stripe reports', async () => {
    const w = new World();
    const end = w.clock.now + 30 * DAY;
    stripe(w, { [`/checkout/sessions/${SID}`]: session({ mode: 'subscription', metadata: { productId: 'locknet_monthly' }, subscription: subscription({ current_period_end: sec(end) }) }) });
    const r = await verify(w, { productId: 'locknet_monthly' });
    expect(r.json).toMatchObject({ ok: true, transactionId: SUB, grants: { owned: [], tokens: 0, member: { plan: 'monthly', until: sec(end) * 1000 } } });
    // Newer Stripe API versions keep the period on the subscription item.
    await clearDb();
    const w2 = new World();
    stripe(w2, { [`/checkout/sessions/${SID}`]: session({ mode: 'subscription', metadata: { productId: 'locknet_yearly' }, subscription: subscription({ items: { data: [{ current_period_end: sec(w2.clock.now + 365 * DAY) }] } }) }) });
    expect((await verify(w2, { productId: 'locknet_yearly' })).json.grants.member).toEqual({ plan: 'yearly', until: sec(w2.clock.now + 365 * DAY) * 1000 });
  });

  it('asks Stripe for the subscription when the session does not carry it', async () => {
    const w = new World();
    stripe(w, {
      [`/checkout/sessions/${SID}`]: session({ mode: 'subscription', metadata: { productId: 'locknet_monthly' }, subscription: SUB }),
      [`/subscriptions/${SUB}`]: subscription({ current_period_end: sec(w.clock.now + 30 * DAY) }),
    });
    expect((await verify(w, { productId: 'locknet_monthly' })).json.grants.member.until).toBe(sec(w.clock.now + 30 * DAY) * 1000);
  });

  it('does not let a cheap session pay for an expensive product', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session({ metadata: { productId: 'hints_10' } }) });
    const r = await verify(w, { productId: 'boxset' });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('product_mismatch');
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(0);
  });

  it('refuses a session that is not paid, one that does not exist, and an id that is not a session id', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session({ payment_status: 'unpaid', status: 'open' }) });
    const unpaid = await verify(w);
    expect(unpaid.status).toBe(402);
    expect(unpaid.json.error).toBe('not_paid');
    expect((await verify(w, { transaction: 'cs_test_doesnotexist1' })).status).toBe(404);
    for (const transaction of ['../../v1/customers', 'cs_test_', 'pi_123', 'cs_test_a b c d e f g h']) {
      expect((await verify(w, { transaction })).status, transaction).toBe(400);
    }
    const none = await w.post('/v1/purchases/verify', { platform: 'stripe', productId: 'hints_10' });
    expect(none.json.error).toBe('bad_transaction');
  });

  it('checks the request itself: platform, product, transaction, account', async () => {
    const w = new World();
    expect((await verify(w, { platform: 'paypal' })).json.error).toBe('bad_platform');
    expect((await verify(w, { productId: 'free_money' })).json.error).toBe('unknown_product');
    expect((await verify(w, { transaction: 5 })).json.error).toBe('bad_transaction');
    expect((await verify(w, { transaction: 'x'.repeat(16_001) })).status).toBe(400);
    expect((await verify(w, { accountId: 7 })).json.error).toBe('bad_account');
  });

  it('refuses test-mode purchases when the service is set to accept only real ones', async () => {
    const live = new World({ ACCEPT_TEST_PURCHASES: 'false' });
    stripe(live, { [`/checkout/sessions/${SID}`]: session({ livemode: false }), '/checkout/sessions/cs_live_realsession1': session({ id: 'cs_live_realsession1', livemode: true }) });
    const test = await verify(live);
    expect(test.status).toBe(400);
    expect(test.json.error).toBe('test_purchase_not_accepted');
    expect((await verify(live, { transaction: 'cs_live_realsession1' })).status).toBe(200);
  });

  it('attaches a purchase to the account when the caller is logged in, and entitlements come from it', async () => {
    const w = new World();
    const { token, accountId } = await w.signup('ALICE');
    stripe(w, {
      [`/checkout/sessions/${SID}`]: session({ metadata: { productId: 'disk02' } }),
      '/checkout/sessions/cs_test_second00001': session({ id: 'cs_test_second00001', metadata: { productId: 'hints_50' } }),
    });
    const r = await verify(w, { productId: 'disk02', accountId }, token);
    expect(r.json).toMatchObject({ ok: true, attached: true });
    await verify(w, { productId: 'hints_50', transaction: 'cs_test_second00001' }, token);
    const ent = await w.get('/v1/entitlements', { token });
    expect(ent.json).toEqual({ ok: true, owned: ['disk02'], member: null, tokens: 50, revoked: [], undelivered: [] });
    // The same receipt on another device without a login still gets the disk (it is theirs), and tokens only once.
    expect((await verify(w, { productId: 'disk02' })).json.grants.owned).toEqual(['disk02']);
  });

  it('does not attach to an account the caller is not logged in as', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    stripe(w, { [`/checkout/sessions/${SID}`]: session({ metadata: { productId: 'disk02' } }) });
    const mismatch = await verify(w, { productId: 'disk02', accountId: b.accountId }, a.token);
    expect(mismatch.status).toBe(403);
    expect(mismatch.json.error).toBe('account_mismatch');
    // Naming an account without a login: still verified and returned, but not attached.
    const anon = await verify(w, { productId: 'disk02', accountId: b.accountId });
    expect(anon.json).toMatchObject({ ok: true, attached: false, grants: { owned: ['disk02'] } });
    expect((await w.get('/v1/entitlements', { token: b.token })).json.owned).toEqual([]);
    // Logging in later and verifying again claims it.
    const claim = await verify(w, { productId: 'disk02' }, b.token);
    expect(claim.json).toMatchObject({ attached: true, replay: true });
    expect((await w.get('/v1/entitlements', { token: b.token })).json.owned).toEqual(['disk02']);
  });

  it('a purchase belongs to one account: a second account cannot claim the same receipt', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    stripe(w, { [`/checkout/sessions/${SID}`]: session({ metadata: { productId: 'disk02' } }) });
    expect((await verify(w, { productId: 'disk02' }, a.token)).status).toBe(200);
    const r = await verify(w, { productId: 'disk02' }, b.token);
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('receipt_claimed');
    expect((await w.get('/v1/entitlements', { token: b.token })).json.owned).toEqual([]);
  });

  it('files a checkout made by an account under that account, even when the return beats the webhook and the caller is someone else or nobody', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    stripe(w, { [`/checkout/sessions/${SID}`]: session({ metadata: { productId: 'hints_10', accountId: a.accountId }, client_reference_id: a.accountId }) });
    // Signed out by the time the player comes back: verified, but the tokens wait for ALICE's account.
    const anon = await verify(w, { claimId: 'c'.repeat(32) });
    expect(anon.status).toBe(200);
    expect(anon.json).toMatchObject({ attached: false, delivery: 'account_only', grants: { tokens: 0 } });
    // Someone else signed in: refused, and it does not become theirs.
    const other = await verify(w, { claimId: 'd'.repeat(32) }, b.token);
    expect(other.status).toBe(409);
    expect(other.json.error).toBe('receipt_claimed');
    expect((await w.get('/v1/entitlements', { token: b.token })).json.undelivered).toEqual([]);
    // ALICE has it waiting; the webhook arriving afterwards changes nothing.
    await webhook(w, 'checkout.session.completed', session({ metadata: { productId: 'hints_10', accountId: a.accountId }, client_reference_id: a.accountId }));
    const ent = await w.get('/v1/entitlements', { token: a.token });
    expect(ent.json.undelivered).toHaveLength(1);
    expect(ent.json.undelivered[0].tokens).toBe(10);
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(1);
    // ALICE coming back gets the tokens.
    expect((await verify(w, { claimId: 'e'.repeat(32) }, a.token)).json).toMatchObject({ attached: true, delivery: 'delivered', grants: { tokens: 10 } });
  });

  it('deleting the account does not let the same hint-pack receipt be used again for free', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    expect((await verify(w, {}, a.token)).json.grants.tokens).toBe(10);
    await w.del('/v1/accounts/me', { token: a.token });
    const b = await w.signup('ALICE');
    const again = await verify(w, {}, b.token);
    expect(again.json.grants.tokens).toBe(0);
    expect(again.json.replay).toBe(true);
  });
});

describe('Stripe signatures', () => {
  const body = '{"id":"evt_1","type":"x"}';
  const NOW = 1_800_000_000_000;

  it('accepts a good signature', async () => {
    expect(await verifyStripeSignature(body, `t=${sec(NOW)},v1=${await sign(body, sec(NOW))}`, SECRET, NOW)).toBe(true);
  });

  it('refuses a wrong secret, a changed body, a missing or broken header', async () => {
    const t = sec(NOW);
    const good = await sign(body, t);
    expect(await verifyStripeSignature(body, `t=${t},v1=${await sign(body, t, 'whsec_someone_else')}`, SECRET, NOW)).toBe(false);
    expect(await verifyStripeSignature(body + ' ', `t=${t},v1=${good}`, SECRET, NOW)).toBe(false);
    expect(await verifyStripeSignature(body, `t=${t + 1},v1=${good}`, SECRET, NOW)).toBe(false); // the timestamp is signed too
    expect(await verifyStripeSignature(body, null, SECRET, NOW)).toBe(false);
    expect(await verifyStripeSignature(body, '', SECRET, NOW)).toBe(false);
    expect(await verifyStripeSignature(body, `v1=${good}`, SECRET, NOW)).toBe(false);
    expect(await verifyStripeSignature(body, `t=${t}`, SECRET, NOW)).toBe(false);
    expect(await verifyStripeSignature(body, `t=abc,v1=${good}`, SECRET, NOW)).toBe(false);
    expect(await verifyStripeSignature(body, `t=${t},v1=nothex`, SECRET, NOW)).toBe(false);
    expect(await verifyStripeSignature(body, `t=${t},v1=${good.slice(0, 40)}`, SECRET, NOW)).toBe(false);
    expect(await verifyStripeSignature(body, `t=${t},v0=${good}`, SECRET, NOW)).toBe(false); // only v1 counts
  });

  it('refuses a signature outside the 5 minute window, in either direction', async () => {
    const check = async (ageSec: number) => {
      const t = sec(NOW) - ageSec;
      return verifyStripeSignature(body, `t=${t},v1=${await sign(body, t)}`, SECRET, NOW);
    };
    expect(await check(0)).toBe(true);
    expect(await check(299)).toBe(true);
    expect(await check(301)).toBe(false); // too old: a replayed webhook
    expect(await check(-299)).toBe(true);
    expect(await check(-301)).toBe(false); // from the future
    expect(await check(86_400)).toBe(false);
  });

  it('accepts any one good signature among several (Stripe sends two while a secret is being rolled)', async () => {
    const t = sec(NOW);
    const good = await sign(body, t);
    const bad = await sign(body, t, 'whsec_old');
    expect(await verifyStripeSignature(body, `t=${t},v1=${bad},v1=${good}`, SECRET, NOW)).toBe(true);
    expect(await verifyStripeSignature(body, `t=${t},v1=${good},v1=${bad}`, SECRET, NOW)).toBe(true);
    expect(await verifyStripeSignature(body, `t=${t},v1=${bad},v1=${bad}`, SECRET, NOW)).toBe(false);
  });
});

describe('POST /v1/stripe/webhook', () => {
  it('refuses a bad signature, an old one, a missing one, and does nothing', async () => {
    const w = new World();
    const obj = session({ metadata: { productId: 'disk02' } });
    const cases = [
      await webhook(w, 'checkout.session.completed', obj, { secret: 'whsec_wrong' }),
      await webhook(w, 'checkout.session.completed', obj, { t: sec(w.clock.now) - 3600 }),
      await webhook(w, 'checkout.session.completed', obj, { header: 'garbage' }),
      await w.post('/v1/stripe/webhook', undefined, { raw: '{}' }),
    ];
    for (const r of cases) { expect(r.status).toBe(400); expect(r.json.error).toBe('bad_signature'); }
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(0);
  });

  it('refuses a signed body that was changed afterwards', async () => {
    const w = new World();
    const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: session({ metadata: { productId: 'hints_10' } }) } });
    const t = sec(w.clock.now);
    const header = `t=${t},v1=${await sign(body, t)}`;
    const tampered = body.replace('hints_10', 'boxset');
    const r = await w.post('/v1/stripe/webhook', undefined, { raw: tampered, headers: { 'Stripe-Signature': header } });
    expect(r.status).toBe(400);
  });

  it('is not configured without a webhook secret', async () => {
    const w = new World({ STRIPE_WEBHOOK_SECRET: undefined });
    expect((await webhook(w, 'x', {})).status).toBe(503);
  });

  it('answers 400 for a signed body that is not an event', async () => {
    const w = new World();
    expect((await webhook(w, '', {}, { body: 'not json' })).json.error).toBe('bad_json');
    expect((await webhook(w, '', {}, { body: '{"type":"x"}' })).json.error).toBe('bad_event');
  });

  it('ignores event types it does not handle', async () => {
    const w = new World();
    const r = await webhook(w, 'customer.created', { id: 'cus_1' });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, received: true });
  });

  it('checkout.session.completed records the purchase for the account named in the session, even if the player never comes back', async () => {
    const w = new World();
    const { token, accountId } = await w.signup('ALICE');
    const r = await webhook(w, 'checkout.session.completed', session({ metadata: { productId: 'disk02', accountId }, client_reference_id: accountId }));
    expect(r.status).toBe(200);
    expect((await w.get('/v1/entitlements', { token })).json.owned).toEqual(['disk02']);
    // Sent twice (Stripe retries): still one purchase.
    await webhook(w, 'checkout.session.completed', session({ metadata: { productId: 'disk02', accountId } }));
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(1);
  });

  it('a hint pack recorded by the webhook is still handed to the player\'s game once, by verify', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    await webhook(w, 'checkout.session.completed', session());
    const first = await w.post('/v1/purchases/verify', { platform: 'stripe', productId: 'hints_10', transaction: SID });
    expect(first.json.grants.tokens).toBe(10);
    const second = await w.post('/v1/purchases/verify', { platform: 'stripe', productId: 'hints_10', transaction: SID });
    expect(second.json.grants.tokens).toBe(0);
    // And the other way round: verify first, then the webhook: nothing doubles.
    await clearDb();
    const w2 = new World();
    stripe(w2, { [`/checkout/sessions/${SID}`]: session() });
    expect((await w2.post('/v1/purchases/verify', { platform: 'stripe', productId: 'hints_10', transaction: SID })).json.grants.tokens).toBe(10);
    await webhook(w2, 'checkout.session.completed', session());
    expect((await w2.db.prepare('SELECT COUNT(*) AS n, SUM(tokens) AS t FROM purchases').first<{ n: number; t: number }>())).toEqual({ n: 1, t: 10 });
  });

  it('ignores an account id that does not exist, and a session that is not paid yet', async () => {
    const w = new World();
    await webhook(w, 'checkout.session.completed', session({ metadata: { productId: 'disk02', accountId: 'f'.repeat(32) } }));
    const row = await w.db.prepare('SELECT account_id FROM purchases').first<{ account_id: string | null }>();
    expect(row!.account_id).toBeNull();
    await clearDb();
    const w2 = new World();
    await webhook(w2, 'checkout.session.completed', session({ payment_status: 'unpaid', status: 'open' }));
    expect((await w2.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(0);
    await webhook(w2, 'checkout.session.async_payment_succeeded', session());
    expect((await w2.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(1);
  });

  it('acknowledges an event it can never process, so Stripe stops resending it', async () => {
    const w = new World();
    const r = await webhook(w, 'checkout.session.completed', session({ metadata: { productId: 'something_else' } }));
    expect(r.status).toBe(200);
    expect(r.json.ignored).toBe('unknown_product');
    // But trouble on our side is a 5xx, which makes Stripe retry.
    const w2 = new World();
    w2.outside = () => jsonReply({}, 500);
    const sub = session({ mode: 'subscription', metadata: { productId: 'locknet_monthly' }, subscription: SUB });
    expect((await webhook(w2, 'checkout.session.completed', sub)).status).toBe(502);
  });

  describe('a LOCKNET subscription over its life', () => {
    async function member(w: World, until: number) {
      const { token, accountId } = await w.signup('ALICE');
      await webhook(w, 'checkout.session.completed', session({
        mode: 'subscription', metadata: { productId: 'locknet_monthly', accountId }, client_reference_id: accountId,
        subscription: subscription({ current_period_end: sec(until) }),
      }));
      return token;
    }
    const status = async (w: World, token: string) => (await w.get('/v1/entitlements', { token })).json.member;

    it('links an older charge to its invoice even when the paid event was missed', async () => {
      const w = new World();
      const end = w.clock.now + 30 * DAY;
      const token = await member(w, end);
      stripe(w, { '/invoices/in_old': { id: 'in_old', subscription: SUB, lines: { data: [{ period: { end: sec(end) } }] } } });
      await webhook(w, 'charge.refunded', { invoice: 'in_old', payment_intent: 'pi_old', refunded: true });
      expect(await status(w, token)).toBeNull();
    });

    it('keeps deletion terminal even before checkout or a delayed invoice', async () => {
      const w = new World();
      await webhook(w, 'customer.subscription.deleted', subscription());
      const token = await member(w, w.clock.now + 30 * DAY);
      await webhook(w, 'invoice.paid', { subscription: SUB, lines: { data: [{ period: { end: sec(w.clock.now + 60 * DAY) } }] } });
      expect(await status(w, token)).toBeNull();
    });

    it('removes a disputed renewal while preserving a separately paid term', async () => {
      const w = new World();
      const first = w.clock.now + 30 * DAY;
      const token = await member(w, first);
      const lines = (end: number) => ({ data: [{ period: { end: sec(end) } }] });
      await webhook(w, 'invoice.paid', { id: 'in_a', subscription: SUB, payment_intent: 'pi_a', lines: lines(first) });
      const renewal = { id: 'in_b', subscription: SUB, payments: { data: [{ payment: { payment_intent: 'pi_b' } }] }, lines: lines(first + 365 * DAY) };
      await webhook(w, 'invoice.paid', renewal);
      await webhook(w, 'charge.refunded', { refunded: false, payment_intent: 'pi_b' });
      expect((await status(w, token)).until).toBe(first + 365 * DAY);
      await webhook(w, 'charge.dispute.created', { payment_intent: 'pi_b' });
      await webhook(w, 'invoice.paid', renewal);
      expect((await status(w, token)).until).toBe(first);
      await webhook(w, 'charge.refunded', { refunded: true, payment_intent: 'pi_a' });
      expect(await status(w, token)).toBeNull();
    });

    it('matches an early refund at checkout and allows a later paid renewal', async () => {
      const w = new World();
      const { token, accountId } = await w.signup('ALICE');
      const end = w.clock.now + 365 * DAY;
      await webhook(w, 'charge.refunded', { refunded: true, payment_intent: 'pi_old' });
      stripe(w, { '/invoices/in_old': { id: 'in_old', status: 'paid', payment_intent: 'pi_old' } });
      const checkout = session({ mode: 'subscription', metadata: { productId: 'locknet_yearly', accountId },
        subscription: subscription({ current_period_end: sec(end), latest_invoice: 'in_old' }) });
      await webhook(w, 'checkout.session.completed', checkout);
      expect(await status(w, token)).toBeNull();
      expect(await w.db.prepare('SELECT intent FROM stripe_payments').first('intent')).toBe('pi_old');
      await webhook(w, 'invoice.paid', { id: 'in_new', payment_intent: 'pi_new', subscription: SUB,
        lines: { data: [{ period: { end: sec(end + 365 * DAY) } }] } });
      await webhook(w, 'charge.refunded', { refunded: true, payment_intent: 'pi_old' });
      expect((await status(w, token)).until).toBe(end + 365 * DAY);
    });

    it('starts at checkout, is extended by invoice.paid, and a late or repeated invoice does not shorten it', async () => {
      const w = new World();
      const first = w.clock.now + 30 * DAY;
      const token = await member(w, first);
      expect(await status(w, token)).toEqual({ plan: 'monthly', until: sec(first) * 1000 });

      const second = first + 30 * DAY;
      const invoice = (end: number) => ({ id: 'in_1', subscription: SUB, lines: { data: [{ period: { start: 1, end: sec(end) } }] } });
      await webhook(w, 'invoice.paid', invoice(second));
      expect(await status(w, token)).toEqual({ plan: 'monthly', until: sec(second) * 1000 });
      await webhook(w, 'invoice.paid', invoice(first)); // an old invoice arriving late
      expect((await status(w, token)).until).toBe(sec(second) * 1000);
      // The newer API shape: the subscription is under parent.subscription_details.
      const third = second + 30 * DAY;
      await webhook(w, 'invoice.paid', { id: 'in_2', parent: { subscription_details: { subscription: SUB } }, lines: { data: [{ period: { end: sec(third) } }] } });
      expect((await status(w, token)).until).toBe(sec(third) * 1000);
    });

    it('stops at the end date when the subscription is cancelled (access lasts to the end of what was paid)', async () => {
      const w = new World();
      const end = w.clock.now + 10 * DAY;
      const token = await member(w, end);
      stripe(w, { ['/subscriptions/' + SUB]: subscription({ status: 'active', cancel_at_period_end: true, current_period_end: sec(end) }) });
      await webhook(w, 'customer.subscription.updated', subscription({ status: 'active', cancel_at_period_end: true, current_period_end: sec(end) }));
      expect((await status(w, token)).until).toBe(sec(end) * 1000); // still a member until the period ends
      w.advance(11 * DAY);
      await webhook(w, 'customer.subscription.deleted', subscription({ status: 'canceled', ended_at: sec(end) }));
      expect(await status(w, token)).toBeNull();
    });

    it('ends access at once when the subscription is deleted now (refund, fraud, failed payment)', async () => {
      const w = new World();
      const token = await member(w, w.clock.now + 20 * DAY);
      expect(await status(w, token)).not.toBeNull();
      await webhook(w, 'customer.subscription.deleted', subscription({ status: 'canceled', ended_at: sec(w.clock.now) }));
      expect(await status(w, token)).toBeNull();
    });

    it('subscription.updated moves the end date to what Stripe says now, and a dead status ends it', async () => {
      const w = new World();
      const token = await member(w, w.clock.now + 30 * DAY);
      const later = w.clock.now + 60 * DAY;
      const now = (over: Record<string, unknown>) => stripe(w, { ['/subscriptions/' + SUB]: subscription(over) });
      now({ status: 'active', current_period_end: sec(later) });
      await webhook(w, 'customer.subscription.updated', subscription({ id: SUB }));
      expect((await status(w, token)).until).toBe(sec(later) * 1000);
      now({ status: 'past_due', current_period_end: sec(later) });
      await webhook(w, 'customer.subscription.updated', subscription({ id: SUB }));
      expect((await status(w, token)).until).toBe(sec(later) * 1000); // still within the paid period
      now({ status: 'unpaid', current_period_end: sec(later) });
      await webhook(w, 'customer.subscription.updated', subscription({ id: SUB }));
      expect(await status(w, token)).toBeNull();
    });

    it('a late, old subscription.updated does not shorten access: the event is only a nudge, Stripe is asked for the truth', async () => {
      const w = new World();
      const token = await member(w, w.clock.now + 30 * DAY);
      const renewed = w.clock.now + 60 * DAY;
      stripe(w, { ['/subscriptions/' + SUB]: subscription({ status: 'active', current_period_end: sec(renewed) }) });
      // The event carries a snapshot from before the renewal (an end date 5 days out) ...
      await webhook(w, 'customer.subscription.updated', subscription({ status: 'active', current_period_end: sec(w.clock.now + 5 * DAY) }));
      // ... but the membership follows the subscription as it is now.
      expect((await status(w, token)).until).toBe(sec(renewed) * 1000);
      expect(w.outbound.some((c) => c.url.endsWith('/subscriptions/' + SUB))).toBe(true);
    });

    it('follows a plan change on the same subscription (monthly to yearly) by its price', async () => {
      const w = new World();
      const token = await member(w, w.clock.now + 30 * DAY);
      stripe(w, { ['/subscriptions/' + SUB]: subscription({ status: 'active', current_period_end: sec(w.clock.now + 365 * DAY), items: { data: [{ price: { id: 'price_yearly' } }] } }) });
      await webhook(w, 'customer.subscription.updated', subscription({}));
      expect(await status(w, token)).toEqual({ plan: 'yearly', until: sec(w.clock.now + 365 * DAY) * 1000 });
    });

    it('ignores an update for a subscription it never saw without asking Stripe anything', async () => {
      const w = new World();
      await webhook(w, 'customer.subscription.updated', subscription({ id: 'sub_unknown' }));
      expect(w.outbound).toHaveLength(0);
    });

    it('ignores subscriptions it never saw, and a subscription whose membership has run out stops counting', async () => {
      const w = new World();
      expect((await webhook(w, 'invoice.paid', { subscription: 'sub_unknown', lines: { data: [{ period: { end: sec(w.clock.now + DAY) } }] } })).status).toBe(200);
      expect((await webhook(w, 'customer.subscription.deleted', subscription({ id: 'sub_unknown' }))).status).toBe(200);
      const token = await member(w, w.clock.now + 5 * DAY);
      w.advance(6 * DAY);
      expect(await status(w, token)).toBeNull();
    });
  });
});

describe('refunds and lost replies (Stripe)', () => {
  const verifyWith = (w: World, productId = 'disk02', token?: string, extra: Record<string, unknown> = {}) =>
    w.post('/v1/purchases/verify', { platform: 'stripe', productId, transaction: SID, ...extra }, { token });
  const intent = 'pi_3AbCdEfGhIjKlMnO';

  async function bought(w: World, productId: string, token: string) {
    stripe(w, { ['/checkout/sessions/' + SID]: session({ metadata: { productId }, payment_intent: intent }) });
    return verifyWith(w, productId, token);
  }

  it('a refunded one-off purchase is taken away, and the entitlements say what was refunded', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    await bought(w, 'disk02', token);
    expect((await w.get('/v1/entitlements', { token })).json).toMatchObject({ owned: ['disk02'], revoked: [] });
    expect((await webhook(w, 'charge.refunded', { id: 'ch_1', payment_intent: intent, refunded: true })).status).toBe(200);
    expect((await w.get('/v1/entitlements', { token })).json).toMatchObject({ owned: [], revoked: ['disk02'] });
    const again = await verifyWith(w, 'disk02', token);
    expect([again.status, again.json.error]).toEqual([403, 'purchase_revoked']);
  });

  it('a part refund changes nothing; a dispute takes the purchase back; refunded hint tokens leave the total', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    await bought(w, 'hints_50', token);
    await webhook(w, 'charge.refunded', { id: 'ch_1', payment_intent: intent, refunded: false, amount_refunded: 50 });
    expect((await w.get('/v1/entitlements', { token })).json.tokens).toBe(50);
    await webhook(w, 'charge.dispute.created', { id: 'dp_1', payment_intent: intent });
    expect((await w.get('/v1/entitlements', { token })).json.tokens).toBe(0);
  });

  it('refuses a purchase that Stripe already shows as refunded when the player first checks it', async () => {
    const w = new World();
    stripe(w, { ['/checkout/sessions/' + SID]: session({ metadata: { productId: 'disk02' }, payment_intent: { id: intent, latest_charge: { id: 'ch_1', refunded: true, disputed: false } } }) });
    const r = await verifyWith(w);
    expect([r.status, r.json.error]).toEqual([403, 'purchase_revoked']);
    // The check asked Stripe for the charge.
    expect(w.outbound[0].url).toContain('expand[]=payment_intent.latest_charge');
  });

  it('a refund for something it never saw is acknowledged (and remembered: see the next tests)', async () => {
    const w = new World();
    expect((await webhook(w, 'charge.refunded', { payment_intent: 'pi_unknown', refunded: true })).status).toBe(200);
  });

  describe('a refund that arrives before the purchase it is about', () => {
    // Stripe sends charge.refunded and checkout.session.completed independently: either may come first.
    const paid = (productId: string, accountId?: string) =>
      session({ metadata: { productId, ...(accountId ? { accountId } : {}) }, client_reference_id: accountId ?? null, payment_intent: intent });
    const owned = async (w: World, token: string) => (await w.get('/v1/entitlements', { token })).json;
    const rows = (w: World) => w.db.prepare('SELECT status, tokens FROM purchases').all<{ status: string; tokens: number }>().then((r) => r.results);

    it('a later completion cannot grant it: the purchase is recorded already revoked', async () => {
      const w = new World();
      const { token, accountId } = await w.signup('ALICE');
      expect((await webhook(w, 'charge.refunded', { id: 'ch_1', payment_intent: intent, refunded: true })).status).toBe(200);
      const done = await webhook(w, 'checkout.session.completed', paid('disk02', accountId));
      expect(done.status).toBe(200); // acknowledged, so Stripe stops resending it
      expect(await owned(w, token)).toMatchObject({ owned: [], revoked: ['disk02'] });
      expect(await rows(w)).toEqual([{ status: 'revoked', tokens: 0 }]);
      // And the receipt does not work afterwards either.
      stripe(w, { ['/checkout/sessions/' + SID]: session({ metadata: { productId: 'disk02' }, payment_intent: intent }) });
      const r = await verifyWith(w, 'disk02', token);
      expect([r.status, r.json.error]).toEqual([403, 'purchase_revoked']);
    });

    it('the same for a dispute, a hint pack (no tokens), and a session that arrives by async payment', async () => {
      const w = new World();
      const { token, accountId } = await w.signup('ALICE');
      await webhook(w, 'charge.dispute.created', { id: 'dp_1', payment_intent: intent });
      await webhook(w, 'checkout.session.async_payment_succeeded', paid('hints_50', accountId));
      expect(await owned(w, token)).toMatchObject({ tokens: 0, undelivered: [] }); // nothing to collect for a refunded pack
      expect(await rows(w)).toEqual([{ status: 'revoked', tokens: 50 }]);
    });

    it('the player\'s own check cannot grant it either, even if Stripe\'s charge is not expanded in that reply', async () => {
      const w = new World();
      await webhook(w, 'charge.refunded', { id: 'ch_1', payment_intent: intent, refunded: true });
      stripe(w, { ['/checkout/sessions/' + SID]: session({ metadata: { productId: 'hints_10' }, payment_intent: intent }) }); // no latest_charge in it
      const r = await verifyWith(w, 'hints_10', undefined, { claimId: 'claim-1234567890abcdef' });
      expect([r.status, r.json.error]).toEqual([403, 'purchase_revoked']);
    });

    it('a part refund leaves nothing behind, and one purchase\'s refund never touches another\'s', async () => {
      const w = new World();
      await webhook(w, 'charge.refunded', { id: 'ch_1', payment_intent: intent, refunded: false, amount_refunded: 50 });
      await webhook(w, 'charge.refunded', { id: 'ch_2', payment_intent: 'pi_somebodyelse01', refunded: true });
      await webhook(w, 'checkout.session.completed', paid('disk02'));
      expect(await rows(w)).toEqual([{ status: 'active', tokens: 0 }]);
    });

    it('a refund that arrives after the completion still works, and sending the refund twice changes nothing', async () => {
      const w = new World();
      const { token, accountId } = await w.signup('ALICE');
      await webhook(w, 'checkout.session.completed', paid('disk02', accountId));
      expect((await owned(w, token)).owned).toEqual(['disk02']);
      await webhook(w, 'charge.refunded', { id: 'ch_1', payment_intent: intent, refunded: true });
      await webhook(w, 'charge.refunded', { id: 'ch_1', payment_intent: intent, refunded: true });
      expect(await owned(w, token)).toMatchObject({ owned: [], revoked: ['disk02'] });
      expect((await w.db.prepare('SELECT COUNT(*) AS n FROM refund_tombstones').first<{ n: number }>())!.n).toBe(1);
    });

    it('the tombstone is a payment reference and a time, nothing about a person', async () => {
      const w = new World();
      await webhook(w, 'charge.refunded', { id: 'ch_1', payment_intent: intent, refunded: true, billing_details: { name: 'A Person', email: 'a@example.com' } });
      const row = await w.db.prepare('SELECT * FROM refund_tombstones').first<Record<string, unknown>>();
      expect(row).toEqual({ platform: 'stripe', ref: intent, created_at: w.clock.now });
    });
  });

  it('the Box Set refunded takes back what only it gave, not a disk that was also bought on its own', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    stripe(w, {
      ['/checkout/sessions/' + SID]: session({ metadata: { productId: 'boxset' }, payment_intent: intent }),
      '/checkout/sessions/cs_test_disk000001': session({ id: 'cs_test_disk000001', metadata: { productId: 'disk02' }, payment_intent: 'pi_other0000001' }),
    });
    await verifyWith(w, 'boxset', token);
    await w.post('/v1/purchases/verify', { platform: 'stripe', productId: 'disk02', transaction: 'cs_test_disk000001' }, { token });
    await webhook(w, 'charge.refunded', { payment_intent: intent, refunded: true });
    const ent = (await w.get('/v1/entitlements', { token })).json;
    expect(ent.owned).toEqual(['disk02']);
    expect(ent.revoked).toEqual(['boxset', 'disk03', 'pack01']);
  });

  it('repeats the tokens of a hint pack to the same claim id if the reply was lost, and to nobody else', async () => {
    const w = new World();
    stripe(w, { ['/checkout/sessions/' + SID]: session() });
    const claim = 'claim-1234567890abcdef';
    const first = await verifyWith(w, 'hints_10', undefined, { claimId: claim });
    expect(first.json.grants.tokens).toBe(10);
    // The reply never arrived: the game asks again with the same claim id.
    expect((await verifyWith(w, 'hints_10', undefined, { claimId: claim })).json.grants.tokens).toBe(10);
    // Anyone without that claim id gets nothing, and so does a different claim.
    expect((await verifyWith(w, 'hints_10')).json.grants.tokens).toBe(0);
    expect((await verifyWith(w, 'hints_10', undefined, { claimId: 'another-claim-1234567890' })).json.grants.tokens).toBe(0);
    expect(await w.db.prepare('SELECT COUNT(*) AS n, SUM(tokens) AS t FROM purchases').first<{ n: number; t: number }>()).toEqual({ n: 1, t: 10 });
    for (const bad of ['short', 'has spaces in it!!', 'x'.repeat(65), 12345678]) expect((await verifyWith(w, 'hints_10', undefined, { claimId: bad })).json.error, String(bad)).toBe('bad_claim');
  });
});

describe('the longer picture', () => {
  it('limits receipt checks to 60 an hour per address', async () => {
    const w = new World();
    let last = 0;
    for (let i = 0; i < 61; i++) last = (await w.post('/v1/purchases/verify', { platform: 'stripe', productId: 'hints_10', transaction: 'bad' }, { ip: '198.51.100.55' })).status;
    expect(last).toBe(429);
    w.advance(HOUR + 1000);
    expect((await w.post('/v1/purchases/verify', { platform: 'stripe', productId: 'hints_10', transaction: 'bad' }, { ip: '198.51.100.55' })).status).toBe(400);
  });

  it('never writes secrets into replies', async () => {
    const w = new World();
    stripe(w, { [`/checkout/sessions/${SID}`]: session() });
    const r = await w.post('/v1/purchases/verify', { platform: 'stripe', productId: 'hints_10', transaction: SID });
    expect(r.text).not.toContain(TEST_ENV.STRIPE_SECRET_KEY);
    const bad = await webhook(w, 'x', {}, { secret: 'whsec_wrong' });
    expect(bad.text).not.toContain(TEST_ENV.STRIPE_WEBHOOK_SECRET);
  });
});
