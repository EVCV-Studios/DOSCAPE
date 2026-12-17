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
import { getPurchase, recordPurchase, revokePurchase, updatePurchase, type Verified } from './ledger';
import { checkoutReturnUrls } from './returnUrls';

const API = 'https://api.stripe.com/v1';
/** How far a webhook's timestamp may be from now (seconds). Stripe's own default. */
export const SIGNATURE_TOLERANCE_SEC = 300;

type Json = Record<string, unknown>;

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

export async function createCheckout(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, LIMITS.checkout, ctx.ip);
  const body = await readJson(ctx.req, 4096);
  const product = productById(body.productId);
  if (!product) throw new HttpError(400, 'unknown_product');

  // The player goes back to a page of the game, and only to one of the game's own origins.
  let ret: URL;
  try { ret = new URL(String(body.returnUrl)); } catch { throw new HttpError(400, 'bad_return_url'); }
  if (!['https:', 'http:'].includes(ret.protocol) || ret.username || ret.password || !allowedOrigins(ctx.env).includes(ret.origin)) {
    throw new HttpError(400, 'bad_return_url');
  }

  const session = await sessionOf(ctx);
  if (typeof body.accountId === 'string' && session && session.accountId !== body.accountId) throw new HttpError(403, 'account_mismatch');
  const accountId = session?.accountId ?? null;

  let prices: Json = {};
  try { const p = JSON.parse(ctx.env.STRIPE_PRICES || '{}'); if (isPlainObject(p)) prices = p; } catch { /* misconfigured */ }
  const price = prices[product.id];
  if (typeof price !== 'string' || !/^price_[A-Za-z0-9]{6,64}$/.test(price)) throw new HttpError(400, 'not_available');

  const urls = checkoutReturnUrls(ret, product.id);
  const form = new URLSearchParams();
  form.set('mode', product.kind === 'subscription' ? 'subscription' : 'payment');
  form.set('line_items[0][price]', price);
  form.set('line_items[0][quantity]', '1');
  form.set('success_url', urls.success);
  form.set('cancel_url', urls.cancel);
  form.set('metadata[productId]', product.id);
  if (accountId) { form.set('metadata[accountId]', accountId); form.set('client_reference_id', accountId); }
  if (product.kind === 'subscription') {
    form.set('subscription_data[metadata][productId]', product.id);
    if (accountId) form.set('subscription_data[metadata][accountId]', accountId);
  }
  const made = await stripeCall(ctx, 'POST', '/checkout/sessions', form);
  if (typeof made.url !== 'string' || typeof made.id !== 'string') throw new HttpError(502, 'stripe_error');
  return ok({ url: made.url, sessionId: made.id });
}

// ── A finished Checkout Session -> a verified purchase ────────────────────

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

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
  if (session.status !== 'complete' || !['paid', 'no_payment_required'].includes(String(session.payment_status))) return null;
  const test = session.livemode === false;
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
