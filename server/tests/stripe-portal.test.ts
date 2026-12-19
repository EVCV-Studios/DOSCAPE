// The parts of Stripe selling that were added for the launch: who works out tax (STRIPE_TAX_MODE), the right-to-cancel
// confirmation, "already a member" and the customer portal (POST /v1/stripe/portal).

import { describe, it, expect, vi } from 'vitest';
import { World, jsonReply, TEST_ENV, DAY } from './helpers';

const SECRET = TEST_ENV.STRIPE_WEBHOOK_SECRET;
const SID = 'cs_test_a1B2c3D4e5F6g7H8';
const SUB = 'sub_1AbCdEfGhIjK';
const sec = (ms: number) => Math.floor(ms / 1000);

async function sign(body: string, t: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)));
  return Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function webhook(w: World, type: string, object: unknown) {
  const body = JSON.stringify({ id: 'evt_1', object: 'event', type, livemode: false, data: { object } });
  const t = sec(w.clock.now);
  return w.post('/v1/stripe/webhook', undefined, { raw: body, headers: { 'Stripe-Signature': `t=${t},v1=${await sign(body, t)}` } });
}

/** A LOCKNET account with a running Stripe membership, recorded the way the real webhook records it. */
async function member(w: World, handle: string, until: number, sid = SID, sub = SUB) {
  const a = await w.signup(handle);
  await webhook(w, 'checkout.session.completed', {
    id: sid, object: 'checkout.session', mode: 'subscription', status: 'complete', payment_status: 'paid', amount_total: 199, consent: { terms_of_service: 'accepted' }, livemode: false,
    metadata: { productId: 'locknet_monthly', accountId: a.accountId }, client_reference_id: a.accountId,
    subscription: { id: sub, object: 'subscription', status: 'active', current_period_end: sec(until), items: { data: [] } },
  });
  return a;
}

const form = (w: World, i = 0) => new URLSearchParams(String(w.outbound[i].init?.body));

describe('tax mode and the right-to-cancel confirmation at Checkout', () => {
  const ask = (w: World, productId = 'hints_10') => w.post('/v1/stripe/checkout', { productId, returnUrl: 'https://play.test/play/' });
  const made = (w: World) => { w.outside = () => jsonReply({ id: SID, url: 'https://checkout.stripe.com/c/pay/x' }); return w; };

  it('by default asks for the "deliver now, I lose my right to cancel" confirmation and does not ask Stripe to calculate tax', async () => {
    const w = made(new World());
    expect((await ask(w)).status).toBe(200);
    const f = form(w);
    expect(f.get('consent_collection[terms_of_service]')).toBe('required');
    const msg = f.get('custom_text[terms_of_service_acceptance][message]') ?? '';
    expect(msg).toContain('right to cancel');
    expect(msg).toContain('(https://playdoscape.com/legal/terms-of-service)'); // the fixed site, not the page the browser came from
    expect(f.has('automatic_tax[enabled]')).toBe(false);
    expect(f.has('managed_payments[enabled]')).toBe(false);
    // The payment carries the product, for the Stripe dashboard.
    expect(f.get('payment_intent_data[metadata][productId]')).toBe('hints_10');
    expect(f.has('subscription_data[metadata][productId]')).toBe(false);
  });

  it('points the Terms link at SITE_URL, whatever return address the browser gave', async () => {
    const w = made(new World({ SITE_URL: 'https://staging.playdoscape.com/' }));
    expect((await ask(w)).status).toBe(200);
    expect(form(w).get('custom_text[terms_of_service_acceptance][message]')).toContain('(https://staging.playdoscape.com/legal/terms-of-service)');
    const bad = made(new World({ SITE_URL: 'javascript:alert(1)' }));
    expect((await ask(bad)).status).toBe(503);
  });

  it('stripe_tax switches automatic tax on, and keeps the confirmation', async () => {
    const w = made(new World({ STRIPE_TAX_MODE: 'stripe_tax' }));
    expect((await ask(w, 'locknet_monthly')).status).toBe(200);
    const f = form(w);
    expect(f.get('automatic_tax[enabled]')).toBe('true');
    expect(f.get('consent_collection[terms_of_service]')).toBe('required');
    expect(f.get('subscription_data[metadata][productId]')).toBe('locknet_monthly');
    expect(f.has('payment_intent_data[metadata][productId]')).toBe(false);
  });

  it('managed_payments makes Stripe the seller, and sends none of the parameters Managed Payments forbids', async () => {
    const w = made(new World({ STRIPE_TAX_MODE: 'managed_payments' }));
    expect((await ask(w)).status).toBe(200);
    const f = form(w);
    expect(f.get('managed_payments[enabled]')).toBe('true');
    for (const k of ['automatic_tax[enabled]', 'custom_text[terms_of_service_acceptance][message]', 'custom_text[submit][message]', 'invoice_creation[enabled]']) {
      expect(f.has(k), k).toBe(false);
    }
  });

  it('with a LIVE key a blank tax setting is refused: "none" has to be chosen on purpose', async () => {
    const LIVE = 'sk_live_' + 'a'.repeat(24);
    const blank = made(new World({ STRIPE_SECRET_KEY: LIVE }));
    const r = await ask(blank);
    expect(r.status).toBe(503);
    expect(r.json.error).toBe('not_configured');
    expect(blank.outbound).toHaveLength(0);
    const none = made(new World({ STRIPE_SECRET_KEY: LIVE, STRIPE_TAX_MODE: 'none' }));
    expect((await ask(none)).status).toBe(200);
    expect((await ask(made(new World({ STRIPE_SECRET_KEY: 'rk_live_' + 'a'.repeat(24) })))).status).toBe(503);
    // and a test key keeps working with the setting left blank
    expect((await ask(made(new World()))).status).toBe(200);
  });

  it('refuses a tax setting it does not know instead of selling without the one that was meant', async () => {
    const w = made(new World({ STRIPE_TAX_MODE: 'managed-payments' }));
    const r = await ask(w);
    expect(r.status).toBe(503);
    expect(r.json.error).toBe('not_configured');
    expect(w.outbound).toHaveLength(0);
  });
});

describe('a second membership on top of a running one', () => {
  it('is refused for an account that has a running Stripe membership, and allowed once it has ended', async () => {
    const w = new World();
    w.outside = () => jsonReply({ id: SID, url: 'https://checkout.stripe.com/c/pay/x' });
    const a = await member(w, 'ALICE', w.clock.now + 10 * DAY);
    const ask = () => w.post('/v1/stripe/checkout', { productId: 'locknet_yearly', returnUrl: 'https://play.test/' }, { token: a.token });
    const refused = await ask();
    expect(refused.status).toBe(409);
    expect(refused.json.error).toBe('already_member');
    expect(w.outbound).toHaveLength(0);
    // Other things can still be bought, and a membership can be bought after it has ended.
    expect((await w.post('/v1/stripe/checkout', { productId: 'hints_10', returnUrl: 'https://play.test/' }, { token: a.token })).status).toBe(200);
    // Stripe says the subscription is over: only then may another be bought.
    await webhook(w, 'customer.subscription.deleted', { id: SUB });
    expect((await ask()).status).toBe(200);
  });

  it('still counts a subscription whose recorded end has passed (a late renewal webhook, or a refund while Stripe goes on billing)', async () => {
    const w = new World();
    w.outside = () => jsonReply({ id: SID, url: 'https://checkout.stripe.com/c/pay/x' });
    const a = await member(w, 'ALICE', w.clock.now + 10 * DAY);
    w.advance(20 * DAY);
    const r = await w.post('/v1/stripe/checkout', { productId: 'locknet_yearly', returnUrl: 'https://play.test/' }, { token: a.token });
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('already_member');
  });

  it('does not stop another account, or someone who is not signed in', async () => {
    const w = new World();
    w.outside = () => jsonReply({ id: SID, url: 'https://checkout.stripe.com/c/pay/x' });
    await member(w, 'ALICE', w.clock.now + 10 * DAY);
    const bob = await w.signup('BOBBY');
    expect((await w.post('/v1/stripe/checkout', { productId: 'locknet_yearly', returnUrl: 'https://play.test/' }, { token: bob.token })).status).toBe(200);
    expect((await w.post('/v1/stripe/checkout', { productId: 'locknet_yearly', returnUrl: 'https://play.test/' })).status).toBe(200);
  });
});

describe('POST /v1/stripe/portal', () => {
  const portal = (w: World, body: Record<string, unknown>, token?: string) =>
    w.post('/v1/stripe/portal', { returnUrl: 'https://play.test/play/', ...body }, { token });
  /** Fake Stripe: the subscription, the checkout session and a portal session. */
  const stripe = (w: World) => {
    w.outside = (url, init) => {
      const path = url.replace('https://api.stripe.com/v1', '');
      if (path === `/subscriptions/${SUB}`) return jsonReply({ id: SUB, customer: 'cus_alice' });
      if (path === `/checkout/sessions/${SID}`) return jsonReply({ id: SID, customer: 'cus_alice', subscription: SUB });
      if (path === '/billing_portal/sessions' && init?.method === 'POST') return jsonReply({ id: 'bps_1', url: 'https://billing.stripe.com/p/session/test_x' });
      return jsonReply({ error: { message: 'No such thing' } }, 404);
    };
  };
  const portalCall = (w: World) => w.outbound.find((o) => o.url.endsWith('/billing_portal/sessions'));

  it('opens the portal for the signed-in account\'s own membership, and comes back to the game', async () => {
    const w = new World();
    stripe(w);
    const a = await member(w, 'ALICE', w.clock.now + 10 * DAY);
    const r = await portal(w, {}, a.token);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, url: 'https://billing.stripe.com/p/session/test_x' });
    const f = new URLSearchParams(String(portalCall(w)?.init?.body));
    expect(f.get('customer')).toBe('cus_alice');
    expect(f.get('return_url')).toBe('https://play.test/play/');
    expect(f.has('configuration')).toBe(false);
  });

  it('uses the portal configuration the setup script made, when one is set', async () => {
    const w = new World({ STRIPE_PORTAL_CONFIG: 'bpc_1AbCdEf' });
    stripe(w);
    const a = await member(w, 'ALICE', w.clock.now + 10 * DAY);
    expect((await portal(w, {}, a.token)).status).toBe(200);
    expect(new URLSearchParams(String(portalCall(w)?.init?.body)).get('configuration')).toBe('bpc_1AbCdEf');
  });

  it('refuses a portal configuration setting that is not an id', async () => {
    const w = new World({ STRIPE_PORTAL_CONFIG: 'not a config' });
    stripe(w);
    const a = await member(w, 'ALICE', w.clock.now + 10 * DAY);
    expect((await portal(w, {}, a.token)).status).toBe(503);
  });

  it('says there is nothing to manage for an account with no Stripe membership, and for nobody signed in', async () => {
    const w = new World();
    stripe(w);
    const bob = await w.signup('BOBBY');
    const r = await portal(w, {}, bob.token);
    expect(r.status).toBe(404);
    expect(r.json.error).toBe('no_subscription');
    expect((await portal(w, {})).status).toBe(404);
    expect(portalCall(w)).toBeUndefined();
  });

  it('never opens one account\'s membership for another account, even with the right session id', async () => {
    const w = new World();
    stripe(w);
    await member(w, 'ALICE', w.clock.now + 10 * DAY);
    const bob = await w.signup('BOBBY');
    expect((await portal(w, { sessionId: SID }, bob.token)).status).toBe(404);
    expect((await portal(w, { sessionId: SID })).status).toBe(404); // not signed in: it belongs to an account
    expect(portalCall(w)).toBeUndefined();
  });

  it('finds a membership bought while signed out by the session id the game kept', async () => {
    const w = new World();
    stripe(w);
    await webhook(w, 'checkout.session.completed', {
      id: SID, object: 'checkout.session', mode: 'subscription', status: 'complete', payment_status: 'paid', amount_total: 199, consent: { terms_of_service: 'accepted' }, livemode: false,
      metadata: { productId: 'locknet_monthly' }, client_reference_id: null,
      subscription: { id: SUB, object: 'subscription', status: 'active', current_period_end: sec(w.clock.now + 10 * DAY), items: { data: [] } },
    });
    const r = await portal(w, { sessionId: SID });
    expect(r.status).toBe(200);
    expect(new URLSearchParams(String(portalCall(w)?.init?.body)).get('customer')).toBe('cus_alice');
    // Not one the server has never heard of, and not a malformed id.
    expect((await portal(w, { sessionId: 'cs_test_unknownunknown1' })).status).toBe(404);
    expect((await portal(w, { sessionId: 'nonsense' })).json.error).toBe('bad_transaction');
  });

  it('opens the portal for a subscription whose recorded end has passed but which is not revoked', async () => {
    const w = new World();
    stripe(w);
    const a = await member(w, 'ALICE', w.clock.now + 10 * DAY);
    w.advance(20 * DAY);
    expect((await portal(w, {}, a.token)).status).toBe(200);
  });

  it('does not open the portal by session id for a revoked membership or a test-mode one the Worker does not accept', async () => {
    const signedOut = async (w: World) => webhook(w, 'checkout.session.completed', {
      id: SID, object: 'checkout.session', mode: 'subscription', status: 'complete', payment_status: 'paid', amount_total: 199, livemode: false,
      metadata: { productId: 'locknet_monthly' }, client_reference_id: null,
      subscription: { id: SUB, object: 'subscription', status: 'active', current_period_end: sec(w.clock.now + 10 * DAY), items: { data: [] } },
    });
    const w = new World();
    stripe(w);
    await signedOut(w);
    expect((await portal(w, { sessionId: SID })).status).toBe(200);
    await webhook(w, 'customer.subscription.deleted', { id: SUB });
    expect((await portal(w, { sessionId: SID })).status).toBe(404);

    const strict = new World({ ACCEPT_TEST_PURCHASES: 'false' });
    stripe(strict);
    await signedOut(strict);
    expect((await portal(strict, { sessionId: SID })).status).toBe(404);
  });

  it('warns in the log when a live Worker has no portal configuration set', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const w = new World({ STRIPE_SECRET_KEY: 'sk_live_' + 'a'.repeat(24), STRIPE_TAX_MODE: 'none' });
      stripe(w);
      const a = await member(w, 'ALICE', w.clock.now + 10 * DAY);
      warn.mockClear();
      expect((await portal(w, {}, a.token)).status).toBe(200);
      expect(warn.mock.calls.some((c) => String(c[0]).includes('STRIPE_PORTAL_CONFIG'))).toBe(true);
    } finally { warn.mockRestore(); }
  });

  it('only sends the player back to the game\'s own origins, and rate limits', async () => {
    const w = new World();
    stripe(w);
    const a = await member(w, 'ALICE', w.clock.now + 10 * DAY);
    for (const returnUrl of ['https://evil.example/', 'javascript:alert(1)', 'nope', 7]) {
      const r = await portal(w, { returnUrl }, a.token);
      expect(r.status, String(returnUrl)).toBe(400);
      expect(r.json.error).toBe('bad_return_url');
    }
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await w.post('/v1/stripe/portal', { returnUrl: 'https://play.test/' }, { ip: '198.51.100.77' })).status;
    expect(last).toBe(429);
  });

  it('is unavailable without a Stripe key', async () => {
    const none = new World({ STRIPE_SECRET_KEY: undefined });
    const carol = await member(none, 'CAROL', none.clock.now + 10 * DAY);
    expect((await portal(none, {}, carol.token)).status).toBe(503);
  });

  it('says so when Stripe fails', async () => {
    const w = new World();
    const b = await member(w, 'DAVID', w.clock.now + 10 * DAY);
    w.outside = () => jsonReply({ error: { message: 'boom' } }, 500);
    expect((await portal(w, {}, b.token)).status).toBe(502);
  });
});

describe('deleting an account that is paying for a membership', () => {
  it('is refused until the membership is cancelled, then goes through', async () => {
    const w = new World();
    const a = await member(w, 'ALICE', w.clock.now + 10 * DAY);
    const refused = await w.del('/v1/accounts/me', { token: a.token });
    expect(refused.status).toBe(409);
    expect(refused.json.error).toBe('active_subscription');
    expect((await w.get('/v1/accounts/me', { token: a.token })).status).toBe(200); // nothing was erased
    await webhook(w, 'customer.subscription.deleted', { id: SUB });
    expect((await w.del('/v1/accounts/me', { token: a.token })).status).toBe(200);
  });

  it('does not let a row stuck "active" for over 40 days past its end (Stripe\'s deletion never came) block erasure', async () => {
    const w = new World();
    const a = await member(w, 'ALICE', w.clock.now + 10 * DAY);
    w.advance(10 * DAY + 41 * DAY);
    expect((await w.del('/v1/accounts/me', { token: a.token })).status).toBe(200);
  });
});

describe('what counts as a paid session', () => {
  const verify = (w: World) => w.post('/v1/purchases/verify', { platform: 'stripe', productId: 'hints_10', transaction: SID });
  const serve = (w: World, over: Record<string, unknown>) => {
    w.outside = () => jsonReply({ id: SID, mode: 'payment', status: 'complete', payment_status: 'paid', amount_total: 149, livemode: false, metadata: { productId: 'hints_10' }, ...over });
  };

  it('delivers a paid session with a total above zero', async () => {
    const w = new World(); serve(w, {});
    expect((await verify(w)).status).toBe(200);
  });

  it('delivers nothing for no_payment_required, or a total of zero, or no total at all', async () => {
    for (const over of [{ payment_status: 'no_payment_required' }, { amount_total: 0 }, { amount_total: undefined }]) {
      const w = new World(); serve(w, over);
      const r = await verify(w);
      expect(r.status, JSON.stringify(over)).toBe(402);
      expect(r.json.error).toBe('not_paid');
      // the webhook records nothing either
      await webhook(w, 'checkout.session.completed', { id: SID, mode: 'payment', status: 'complete', payment_status: 'paid', amount_total: 0, livemode: false, metadata: { productId: 'hints_10' } });
      expect((await w.db.prepare('SELECT COUNT(*) AS n FROM purchases').first<{ n: number }>())!.n).toBe(0);
    }
  });

  it('says in the log when a paid session lacks the terms confirmation, except under Managed Payments', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const w = new World(); serve(w, {});
      await verify(w);
      expect(warn.mock.calls.some((c) => String(c[0]).includes('terms of service confirmation'))).toBe(true);
      warn.mockClear();
      const ok = new World(); serve(ok, { consent: { terms_of_service: 'accepted' } });
      await verify(ok);
      const mp = new World({ STRIPE_TAX_MODE: 'managed_payments' }); serve(mp, {});
      await verify(mp);
      expect(warn.mock.calls.some((c) => String(c[0]).includes('terms of service'))).toBe(false);
    } finally { warn.mockRestore(); }
  });
});

describe('what the Worker logs about Stripe failures', () => {
  it('never repeats the text of a 404 "no such" answer (it holds the id), but does for other failures', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const w = new World();
      w.outside = () => jsonReply({ error: { type: 'invalid_request_error', code: 'resource_missing', message: 'No such checkout.session: cs_test_SECRETISH' } }, 404);
      await w.post('/v1/purchases/verify', { platform: 'stripe', productId: 'hints_10', transaction: SID });
      const logged = JSON.stringify(err.mock.calls);
      expect(logged).toContain('resource_missing');
      expect(logged).not.toContain('SECRETISH');
      err.mockClear();
      w.outside = () => jsonReply({ error: { type: 'invalid_request_error', code: 'parameter_invalid_empty', message: 'Terms of service URL required' } }, 400);
      await w.post('/v1/stripe/checkout', { productId: 'hints_10', returnUrl: 'https://play.test/' });
      expect(JSON.stringify(err.mock.calls)).toContain('Terms of service URL required');
    } finally { err.mockRestore(); }
  });
});
