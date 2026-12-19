// Stripe (web sales): Checkout Sessions over Stripe's REST API with fetch (no SDK), checking a
// finished Checkout Session, and the webhook (HMAC-SHA256 signature, with a time window).
//
// Flow: the game asks POST /v1/stripe/checkout for a session and sends the player to its url.
// Stripe sends the player back to returnUrl?checkout=success&product=<id>&session_id=cs_... (or
// returnUrl?checkout=cancel: see returnUrls.ts), and the game calls /v1/purchases/verify with that
// session id. Meanwhile the webhook records the same purchase, so an account gets what it paid for
// even if the player never comes back. Whichever arrives first, the other finds the purchase already
// recorded (see purchases.ts).

import type { Ctx } from './env';
import { allowedOrigins, HttpError, isPlainObject, ok, readJson, readText } from './http';
import { fromHex, hmacSha256, timingSafeEqual } from './crypto';
import { productById } from './catalog';
import { sessionOf } from './auth';
import { rateLimit, LIMITS } from './ratelimit';
import { activeStripeSubscriptions, eligible, getPurchase, recordPurchase, revokePurchase, updatePurchase, type Verified } from './ledger';
import { checkoutReturnUrls } from './returnUrls';
import { checkoutForm, DEFAULT_SITE_URL, termsUrl, TAX_MODES, type TaxMode } from './checkoutParams';

const API = 'https://api.stripe.com/v1';
/** How far a webhook's timestamp may be from now (seconds). Stripe's own default. */
export const SIGNATURE_TOLERANCE_SEC = 300;

type Json = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

// ── Signature ─────────────────────────────────────────────────────────────

/**
 * Check a Stripe-Signature header ("t=...,v1=...") against the raw request body: the signature is
 * HMAC-SHA256 over "<t>.<body>" with the webhook secret, and t must be within `toleranceSec` of now.
 */
export async function verifyStripeSignature(
  payload: string, header: string | null, secret: string, nowMs: number, toleranceSec = SIGNATURE_TOLERANCE_SEC,
): Promise<boolean> {
  if (!header) return false;
  let t = '';
  const sigs: string[] = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === 't') t = v; else if (k === 'v1') sigs.push(v);
  }
  if (!/^\d{1,12}$/.test(t) || sigs.length === 0 || sigs.length > 8) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > toleranceSec) return false;
  const expected = await hmacSha256(secret, `${t}.${payload}`);
  let match = false;
  for (const s of sigs) { // no early exit: every candidate is compared the same way
    const bytes = fromHex(s);
    if (bytes && timingSafeEqual(expected, bytes)) match = true;
  }
  return match;
}

// ── Talking to Stripe ─────────────────────────────────────────────────────

function secretKey(ctx: Ctx): string {
  const k = ctx.env.STRIPE_SECRET_KEY;
  if (!k) throw new HttpError(503, 'not_configured');
  return k;
}

async function stripeCall(ctx: Ctx, method: 'GET' | 'POST', path: string, form?: URLSearchParams): Promise<Json> {
  let res: Response;
  try {
    res = await ctx.deps.fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${secretKey(ctx)}`, ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
      body: form?.toString(),
    });
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, 'stripe_unreachable');
  }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok || !isPlainObject(data)) {
    // Say what Stripe complained about (a missing Terms of Service URL, a price in the wrong mode, a key without the right
    // permission...) in `wrangler tail`: type, code and message only. Never the request, never a key.
    const err = isPlainObject(data) && isPlainObject(data.error) ? data.error : {};
    // A 404 "no such ..." (resource_missing) is an ordinary answer for an unknown id and its message repeats the id: type and code only.
    const missing = res.status === 404 || err.code === 'resource_missing';
    console.error('stripe call failed', method, path.split('?')[0].replace(/\/(cs|sub|in|cus)_[A-Za-z0-9_]+/g, '/$1_...'), res.status, str(err.type), str(err.code), missing ? undefined : str(err.message)?.slice(0, 200));
  }
  if (!res.ok || !isPlainObject(data)) throw new HttpError(res.status === 404 ? 404 : 502, res.status === 404 ? 'unknown_transaction' : 'stripe_error');
  return data;
}

const periodEndMs = (sub: Json): number | null => {
  // Newer Stripe API versions keep the period on the subscription items, older ones on the subscription.
  const ends: number[] = [];
  if (typeof sub.current_period_end === 'number') ends.push(sub.current_period_end);
  const items = isPlainObject(sub.items) && Array.isArray(sub.items.data) ? sub.items.data : [];
  for (const it of items) if (isPlainObject(it) && typeof it.current_period_end === 'number') ends.push(it.current_period_end);
  return ends.length ? Math.max(...ends) * 1000 : null;
};

const DEAD_STATUSES = ['canceled', 'unpaid', 'incomplete_expired', 'incomplete'];

// ── POST /v1/stripe/checkout ──────────────────────────────────────────────

/** The player goes back to a page of the game, and only to one of the game's own origins. */
function checkedReturnUrl(ctx: Ctx, value: unknown): URL {
  let ret: URL;
  try { ret = new URL(String(value)); } catch { throw new HttpError(400, 'bad_return_url'); }
  if (!['https:', 'http:'].includes(ret.protocol) || ret.username || ret.password || !allowedOrigins(ctx.env).includes(ret.origin)) {
    throw new HttpError(400, 'bad_return_url');
  }
  return ret;
}

const isLiveKey = (key: string | undefined) => /^(sk|rk)_live_/.test(key ?? '');

/**
 * Who works out the tax: STRIPE_TAX_MODE, one of "none", "stripe_tax", "managed_payments" (see checkoutParams.ts).
 * With a LIVE key it must be set, "none" included: a blank setting in production is a forgotten decision, not a choice, and selling
 * without having made it could mean selling without the VAT handling the owner meant. With a test key blank means "none".
 * Anything else is a configuration mistake: refuse it, never quietly sell without the setting that was meant.
 */
export function taxMode(env: { STRIPE_TAX_MODE?: string; STRIPE_SECRET_KEY?: string }): TaxMode {
  const m = (env.STRIPE_TAX_MODE ?? '').trim().toLowerCase();
  if (m === '') {
    if (isLiveKey(env.STRIPE_SECRET_KEY)) throw new HttpError(503, 'not_configured');
    return 'none';
  }
  if ((TAX_MODES as readonly string[]).includes(m)) return m as TaxMode;
  throw new HttpError(503, 'not_configured');
}

/** The website the Terms link points at (SITE_URL, default the real site). Never the address the browser says it came from. */
function siteUrl(env: { SITE_URL?: string }): string {
  const v = (env.SITE_URL ?? '').trim() || DEFAULT_SITE_URL;
  try { const u = new URL(v); if (u.protocol === 'https:' || u.protocol === 'http:') return u.origin; } catch { /* below */ }
  throw new HttpError(503, 'not_configured');
}

export async function createCheckout(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, LIMITS.checkout, ctx.ip);
  const body = await readJson(ctx.req, 4096);
  const product = productById(body.productId);
  if (!product) throw new HttpError(400, 'unknown_product');
  const ret = checkedReturnUrl(ctx, body.returnUrl);

  const session = await sessionOf(ctx);
  if (typeof body.accountId === 'string' && session && session.accountId !== body.accountId) throw new HttpError(403, 'account_mismatch');
  const accountId = session?.accountId ?? null;
  const tax = taxMode(ctx.env);

  let prices: Json = {};
  try { const p = JSON.parse(ctx.env.STRIPE_PRICES || '{}'); if (isPlainObject(p)) prices = p; } catch { /* misconfigured */ }
  const price = prices[product.id];
  if (typeof price !== 'string' || !/^price_[A-Za-z0-9]{6,64}$/.test(price)) throw new HttpError(400, 'not_available');

  // A second membership on top of a running one would bill twice: a member changes or cancels theirs in Stripe's customer portal.
  if (product.kind === 'subscription' && accountId && (await activeStripeSubscriptions(ctx, accountId)).length) {
    throw new HttpError(409, 'already_member');
  }

  const urls = checkoutReturnUrls(ret, product.id);
  const form = checkoutForm({
    productId: product.id, subscription: product.kind === 'subscription', priceId: price, successUrl: urls.success, cancelUrl: urls.cancel,
    accountId, taxMode: tax, termsUrl: termsUrl(siteUrl(ctx.env)),
  });
  const made = await stripeCall(ctx, 'POST', '/checkout/sessions', form);
  if (typeof made.url !== 'string' || typeof made.id !== 'string') throw new HttpError(502, 'stripe_error');
  return ok({ url: made.url, sessionId: made.id });
}

// ── POST /v1/stripe/portal ────────────────────────────────────────────────

/**
 * POST /v1/stripe/portal { returnUrl, sessionId? } -> { url }: Stripe's customer portal for the caller's LOCKNET membership, where they
 * cancel it, change the card or read invoices. The caller is found by login (their account's running Stripe subscription), or, for a
 * membership bought while signed out and never attached to an account, by the Checkout Session id the game kept from that purchase (the
 * pattern Stripe documents for a success page). A membership that belongs to an account is only ever opened by a login as that account.
 * 404 `no_subscription` when there is no Stripe membership to manage (it may have been bought in the App Store or Google Play).
 */
export async function createPortal(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, LIMITS.portal, ctx.ip);
  const body = await readJson(ctx.req, 4096);
  const ret = checkedReturnUrl(ctx, body.returnUrl);
  const session = await sessionOf(ctx);

  let subId = session ? (await activeStripeSubscriptions(ctx, session.accountId))[0]?.transactionId ?? null : null;
  let customer: string | null = null;
  if (!subId && body.sessionId !== undefined && body.sessionId !== null) {
    const sid = body.sessionId;
    if (typeof sid !== 'string' || !/^cs_(test|live)_[A-Za-z0-9]{8,200}$/.test(sid)) throw new HttpError(400, 'bad_transaction');
    const cs = await stripeCall(ctx, 'GET', `/checkout/sessions/${sid}`);
    const fromSub = objectId(cs.subscription);
    const row = fromSub && /^sub_[A-Za-z0-9]+$/.test(fromSub) ? await getPurchase(ctx, 'stripe', fromSub) : null;
    if (!row || row.kind !== 'subscription' || row.status !== 'active' || !eligible(ctx, row.is_test)
      || (row.account_id !== null && row.account_id !== session?.accountId)) throw new HttpError(404, 'no_subscription');
    subId = fromSub;
    customer = objectId(cs.customer);
  }
  if (!subId) throw new HttpError(404, 'no_subscription');
  if (!customer) customer = objectId((await stripeCall(ctx, 'GET', `/subscriptions/${subId}`)).customer);
  if (!customer) throw new HttpError(404, 'no_subscription');

  const form = new URLSearchParams();
  form.set('customer', customer);
  form.set('return_url', ret.toString());
  const config = (ctx.env.STRIPE_PORTAL_CONFIG ?? '').trim();
  if (!config && isLiveKey(ctx.env.STRIPE_SECRET_KEY)) console.warn('STRIPE_PORTAL_CONFIG is empty: the customer portal uses Stripe\'s default configuration, not the one the setup script made');
  if (config) {
    if (!/^bpc_[A-Za-z0-9]{6,64}$/.test(config)) throw new HttpError(503, 'not_configured');
    form.set('configuration', config);
  }
  const made = await stripeCall(ctx, 'POST', '/billing_portal/sessions', form);
  if (typeof made.url !== 'string') throw new HttpError(502, 'stripe_error');
  return ok({ url: made.url });
}

// ── A finished Checkout Session -> a verified purchase ────────────────────

/** Turn a Checkout Session into a Verified purchase, or null if it was not paid (yet). */
const objectId = (value: unknown) => str(isPlainObject(value) ? value.id : value);

async function rememberInvoice(ctx: Ctx, invoice: Json, subscription: string, end: number) {
  const id = str(invoice.id);
  if (!id || !end) return;
  const intents = new Set<string>();
  const direct = objectId(invoice.payment_intent);
  if (direct) intents.add(direct);
  // Recent Stripe versions expose InvoicePayment objects instead of invoice.payment_intent.
  let page = isPlainObject(invoice.payments) ? invoice.payments : null;
  if (!page && !direct && Number(invoice.amount_paid) > 0) {
    page = await stripeCall(ctx, 'GET', '/invoice_payments?invoice=' + encodeURIComponent(id));
  }
  while (page) {
    const data = Array.isArray(page.data) ? page.data : [];
    for (const entry of data) {
      if (!isPlainObject(entry) || !isPlainObject(entry.payment) || (entry.status && entry.status !== 'paid')) continue;
      const intent = objectId(entry.payment.payment_intent);
      if (intent) intents.add(intent);
    }
    if (!page.has_more) break;
    const cursor = objectId(data.at(-1));
    if (!cursor) throw new HttpError(502, 'stripe_error');
    page = await stripeCall(ctx, 'GET', '/invoice_payments?invoice=' + encodeURIComponent(id) + '&starting_after=' + encodeURIComponent(cursor));
  }
  const db = ctx.env.LOCKNET_DB;
  if (intents.size) await db.batch([...intents].map(intent =>
    db.prepare('INSERT OR IGNORE INTO stripe_payments (subscription_id, invoice_id, intent, period_end) VALUES (?, ?, ?, ?)')
      .bind(subscription, id, intent, end)));
}

function invoicePeriod(invoice: Json) {
  const parent = isPlainObject(invoice.parent) && isPlainObject(invoice.parent.subscription_details) ? invoice.parent.subscription_details : {};
  const subscription = objectId(invoice.subscription) ?? objectId(parent.subscription);
  const lines = isPlainObject(invoice.lines) && Array.isArray(invoice.lines.data) ? invoice.lines.data : [];
  const end = Math.max(0, ...lines.map(line =>
    isPlainObject(line) && isPlainObject(line.period) && typeof line.period.end === 'number' ? line.period.end * 1000 : 0));
  return { subscription, end };
}

async function rememberLatest(ctx: Ctx, sub: Json, id: string, end: number | null) {
  const latest = sub.latest_invoice;
  if (!latest || !end) return;
  const invoice = isPlainObject(latest) ? latest : await stripeCall(ctx, 'GET', '/invoices/' + encodeURIComponent(String(latest)));
  if (invoice.status === 'paid' || invoice.paid === true) await rememberInvoice(ctx, invoice, id, invoicePeriod(invoice).end || end);
}

async function fromSession(ctx: Ctx, session: Json): Promise<Verified | null> {
  const meta = isPlainObject(session.metadata) ? session.metadata : {};
  const product = productById(meta.productId);
  if (!product || typeof session.id !== 'string') throw new HttpError(400, 'unknown_product');
  const mode = session.mode;
  if ((mode === 'subscription') !== (product.kind === 'subscription') || (mode !== 'subscription' && mode !== 'payment')) {
    throw new HttpError(400, 'product_type_mismatch');
  }
  // Everything in the catalog costs money: only a session that is complete and PAID, for more than nothing, counts. "no_payment_required"
  // (a 100% discount, a free trial) and a zero total never deliver anything.
  if (session.status !== 'complete' || session.payment_status !== 'paid') return null;
  if (typeof session.amount_total !== 'number' || !(session.amount_total > 0)) {
    console.warn('stripe session is paid but its total is not above zero: not delivered', session.id);
    return null;
  }
  // The buyer's confirmation of "deliver now, I lose my right to cancel" lives on the Checkout Session at Stripe (consent.terms_of_service),
  // retrievable by this id. The Worker keeps no copy: it says in its log when a paid session lacks it. Managed Payments has no such box.
  const accepted = isPlainObject(session.consent) && session.consent.terms_of_service === 'accepted';
  if (!accepted && (ctx.env.STRIPE_TAX_MODE ?? '').trim().toLowerCase() !== 'managed_payments') {
    console.warn('stripe session paid without the terms of service confirmation', session.id, 'livemode', session.livemode === true);
  }
  const test = session.livemode !== true;
  // Who it was bought for: the account named when the checkout was made (see createCheckout), not whoever reports it.
  const owner = str(meta.accountId) ?? str(session.client_reference_id);

  if (mode === 'payment') {
    // The payment intent is how a later refund or dispute finds this purchase. If the session came with the charge
    // expanded (a verify call), a purchase that was already refunded or disputed is not granted.
    const pi = session.payment_intent;
    const intent = typeof pi === 'string' ? pi : isPlainObject(pi) && typeof pi.id === 'string' ? pi.id : null;
    const charge = isPlainObject(pi) && isPlainObject(pi.latest_charge) ? pi.latest_charge : null;
    const gone = !!charge && (charge.refunded === true || charge.disputed === true);
    return { platform: 'stripe', transactionId: session.id, productId: product.id, expiresAt: null, revoked: gone, test, ref: intent, owner };
  }
  let sub = session.subscription;
  const subId = typeof sub === 'string' ? sub : isPlainObject(sub) && typeof sub.id === 'string' ? sub.id : null;
  if (!subId || !/^sub_[A-Za-z0-9]+$/.test(subId)) throw new HttpError(400, 'bad_transaction');
  if (!isPlainObject(sub) || periodEndMs(sub) === null) sub = await stripeCall(ctx, 'GET', `/subscriptions/${subId}`);
  const end = isPlainObject(sub) ? periodEndMs(sub) : null;
  if (isPlainObject(sub)) await rememberLatest(ctx, sub, subId, end);
  const dead = isPlainObject(sub) && DEAD_STATUSES.includes(String(sub.status));
  return {
    platform: 'stripe', transactionId: subId, productId: product.id, expiresAt: dead ? Math.min(end ?? 0, ctx.deps.now()) : end, revoked: false, test, owner,
  };
}

/** For POST /v1/purchases/verify: `sessionId` is the Checkout Session id the player came back with. */
export async function verifyStripeSession(ctx: Ctx, productId: string, sessionId: string): Promise<Verified> {
  if (!/^cs_(test|live)_[A-Za-z0-9]{8,200}$/.test(sessionId)) throw new HttpError(400, 'bad_transaction');
  const session = await stripeCall(ctx, 'GET', `/checkout/sessions/${sessionId}?expand[]=subscription&expand[]=payment_intent.latest_charge`);
  const v = await fromSession(ctx, session);
  if (!v) throw new HttpError(402, 'not_paid');
  if (v.productId !== productId) throw new HttpError(400, 'product_mismatch');
  return v;
}

// ── POST /v1/stripe/webhook ───────────────────────────────────────────────

/** `id` if it is an account that exists, else null (a deleted or made-up account files the purchase under nobody). */
export async function knownAccount(ctx: Ctx, id: string | null): Promise<string | null> {
  if (!id || !/^[0-9a-f]{32}$/.test(id)) return null;
  const row = await ctx.env.LOCKNET_DB.prepare('SELECT id FROM accounts WHERE id = ?').bind(id).first<{ id: string }>();
  return row ? row.id : null;
}

/** The product a Stripe price id belongs to (STRIPE_PRICES, the other way round). */
function productForPrice(ctx: Ctx, priceId: string): string | undefined {
  try {
    const prices = JSON.parse(ctx.env.STRIPE_PRICES || '{}');
    if (isPlainObject(prices)) return Object.keys(prices).find((id) => prices[id] === priceId);
  } catch { /* misconfigured */ }
  return undefined;
}

async function handleEvent(ctx: Ctx, type: string, obj: Json): Promise<void> {
  const now = ctx.deps.now();
  switch (type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const v = await fromSession(ctx, obj);
      if (!v) return; // not paid yet: Stripe sends async_payment_succeeded when it is
      const accountId = await knownAccount(ctx, v.owner ?? null);
      await recordPurchase(ctx, v, accountId, { deliver: false, authoritative: true });
      return;
    }
    case 'invoice.paid': {
      const { subscription: subId, end } = invoicePeriod(obj);
      if (subId && end > 0) {
        await rememberInvoice(ctx, obj, subId, end);
        await updatePurchase(ctx, 'stripe', subId, { expiresAt: end });
      }
      return;
    }
    case 'customer.subscription.updated': {
      const subId = str(obj.id);
      if (!subId || !/^sub_[A-Za-z0-9]+$/.test(subId) || !(await getPurchase(ctx, 'stripe', subId))) return;
      // Events can arrive late and out of order, so an old "updated" must never shorten access that a renewal
      // has since extended: ask Stripe for the subscription as it is now, and use that.
      const cur = await stripeCall(ctx, 'GET', `/subscriptions/${subId}`);
      await rememberLatest(ctx, cur, subId, periodEndMs(cur));
      const dead = DEAD_STATUSES.includes(String(cur.status));
      const expiresAt = dead ? now : periodEndMs(cur);
      // A plan change (monthly to yearly in Stripe's customer portal) keeps the subscription id: follow it by price.
      const items = isPlainObject(cur.items) && Array.isArray(cur.items.data) ? cur.items.data : [];
      const priceId = items.length && isPlainObject(items[0]) && isPlainObject(items[0].price) ? str(items[0].price.id) : null;
      const productId = priceId ? productForPrice(ctx, priceId) : undefined;
      if (expiresAt !== null) await updatePurchase(ctx, 'stripe', subId, { expiresAt, authoritative: true, productId });
      return;
    }
    case 'charge.refunded':
    case 'charge.dispute.created': {
      // Keep a marker for both one-off purchases and each subscription payment.
      const charge = type === 'charge.refunded' ? obj : null;
      const full = type === 'charge.dispute.created' || charge?.refunded === true;
      const intent = objectId(obj.payment_intent);
      if (!full || !intent) return;
      if (await revokePurchase(ctx, 'stripe', { ref: intent })) return;
      // Older charges can identify an invoice even if we never saw invoice.paid.
      const invoiceId = objectId(obj.invoice);
      if (invoiceId && !(await ctx.env.LOCKNET_DB.prepare('SELECT 1 FROM stripe_payments WHERE intent = ?').bind(intent).first())) {
        const invoice = await stripeCall(ctx, 'GET', '/invoices/' + encodeURIComponent(invoiceId));
        const { subscription, end } = invoicePeriod(invoice);
        if (subscription) await rememberInvoice(ctx, { ...invoice, payment_intent: intent }, subscription, end);
      }
      return;
    }
    case 'customer.subscription.deleted': {
      const subId = str(obj.id);
      if (!subId) return;
      await revokePurchase(ctx, 'stripe', { transactionId: subId });
      return;
    }
  }
}

export async function stripeWebhook(ctx: Ctx): Promise<Response> {
  const secret = ctx.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new HttpError(503, 'not_configured');
  const raw = await readText(ctx.req, 1024 * 1024);
  if (!(await verifyStripeSignature(raw, ctx.req.headers.get('Stripe-Signature'), secret, ctx.deps.now()))) {
    throw new HttpError(400, 'bad_signature');
  }
  let event: unknown;
  try { event = JSON.parse(raw); } catch { throw new HttpError(400, 'bad_json'); }
  if (!isPlainObject(event) || typeof event.type !== 'string' || !isPlainObject(event.data) || !isPlainObject(event.data.object)) {
    throw new HttpError(400, 'bad_event');
  }
  try {
    await handleEvent(ctx, event.type, event.data.object);
  } catch (e) {
    // An event that can never be processed (unknown product...) is acknowledged, so Stripe stops resending it.
    // Anything else (database or network trouble) is a 5xx, and Stripe tries again later.
    if (e instanceof HttpError && e.status < 500) return ok({ received: true, ignored: e.code });
    throw e;
  }
  return ok({ received: true });
}
