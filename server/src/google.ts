// Google Play: checking a purchase token with the Play Developer API, and real-time developer
// notifications (RTDN, delivered by a Pub/Sub push subscription).
//
// The Worker signs in as a service account: it builds a JWT, signs it with the account's RSA key
// (RS256, WebCrypto) and trades it at Google's token endpoint for a short-lived access token.
// The service account needs access to the app in Play Console (Users and permissions > Invite
// new users > "View financial data" and "Manage orders and subscriptions").

import type { Ctx, Deps, Env } from './env';
import { HttpError, isPlainObject, ok, readJson } from './http';
import { fromB64, timingSafeEqualText, toB64u, utf8 } from './crypto';
import { productById, type Product } from './catalog';
import { getPurchase, revokePurchase, updatePurchase, type Verified } from './ledger';

type Json = Record<string, unknown>;

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';
const PLAY = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';

// ── Service account sign-in ───────────────────────────────────────────────

interface ServiceAccount { client_email: string; private_key: string }

function serviceAccount(ctx: Pick<Ctx, 'env'>): ServiceAccount {
  try {
    const sa = JSON.parse(ctx.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? '');
    if (isPlainObject(sa) && typeof sa.client_email === 'string' && typeof sa.private_key === 'string') return sa as unknown as ServiceAccount;
  } catch { /* fall through */ }
  throw new HttpError(503, 'not_configured');
}

async function signJwt(sa: ServiceAccount, now: number): Promise<string> {
  const pem = sa.private_key.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const der = fromB64(pem);
  if (!der) throw new HttpError(503, 'not_configured');
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const iat = Math.floor(now / 1000);
  const enc = (o: unknown) => toB64u(utf8(JSON.stringify(o)));
  const head = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 })}`;
  return `${head}.${toB64u(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, utf8(head))))}`;
}

let cached: { email: string; token: string; expires: number } | null = null;
export const resetGoogleTokenCache = () => { cached = null; };

async function accessToken(ctx: Pick<Ctx, 'env' | 'deps'>): Promise<string> {
  const sa = serviceAccount(ctx);
  const now = ctx.deps.now();
  if (cached && cached.email === sa.client_email && cached.expires - 60_000 > now) return cached.token;
  const res = await ctx.deps.fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await signJwt(sa, now) }).toString(),
  }).catch(() => null);
  const data: unknown = res?.ok ? await res.json().catch(() => null) : null;
  if (!isPlainObject(data) || typeof data.access_token !== 'string') throw new HttpError(502, 'google_auth_failed');
  cached = { email: sa.client_email, token: data.access_token, expires: now + (typeof data.expires_in === 'number' ? data.expires_in : 3000) * 1000 };
  return cached.token;
}

interface PlayReply { status: number; data: Json }

/** One call to the Play API: whatever status Google answered, and its JSON. Only not reaching Google at all is an error. */
async function playCall(ctx: Pick<Ctx, 'env' | 'deps'>, method: 'GET' | 'POST', path: string, body?: unknown): Promise<PlayReply> {
  const res = await ctx.deps.fetch(`${PLAY}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken(ctx)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  if (!res) throw new HttpError(502, 'google_unreachable');
  const data: unknown = res.ok ? await res.json().catch(() => ({})) : {};
  return { status: res.status, data: isPlainObject(data) ? data : {} };
}

const succeeded = (r: PlayReply) => r.status >= 200 && r.status < 300;

/** Call the Play API. Returns the JSON, or null for 404 or 400 (an unknown or malformed token). Other failures are 502. */
async function play(ctx: Pick<Ctx, 'env' | 'deps'>, method: 'GET' | 'POST', path: string, body?: unknown): Promise<Json | null> {
  const r = await playCall(ctx, method, path, body);
  if (r.status === 404 || r.status === 400) return null;
  if (!succeeded(r)) throw new HttpError(502, 'google_error');
  return r.data;
}

// ── Purchase tokens ───────────────────────────────────────────────────────

const TOKEN_RE = /^[A-Za-z0-9._-]{10,2000}$/;
const pkg = (ctx: Pick<Ctx, 'env'>) => encodeURIComponent(ctx.env.GOOGLE_PACKAGE_NAME);

/** Subscription states in which the player still has access until the expiry time. */
const ENTITLED = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_CANCELED', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'];

function fromSubscription(ctx: Ctx, token: string, data: Json, wantProduct?: string): Verified {
  const items = Array.isArray(data.lineItems) ? data.lineItems.filter(isPlainObject) : [];
  const item = items.find((i) => productById(i.productId)?.kind === 'subscription' && (wantProduct === undefined || i.productId === wantProduct));
  if (!item) throw new HttpError(400, 'product_mismatch');
  const state = String(data.subscriptionState);
  if (state === 'SUBSCRIPTION_STATE_PENDING') throw new HttpError(402, 'not_paid');
  const expiry = Date.parse(String(item.expiryTime));
  if (!Number.isFinite(expiry)) throw new HttpError(502, 'google_error');
  return {
    platform: 'google', transactionId: token, productId: String(item.productId),
    owner: isPlainObject(data.externalAccountIdentifiers) && data.externalAccountIdentifiers.obfuscatedExternalAccountId != null
      ? String(data.externalAccountIdentifiers.obfuscatedExternalAccountId) : null,
    // Not in an entitled state (on hold, paused, expired): access ends now at the latest.
    expiresAt: ENTITLED.includes(state) ? expiry : Math.min(expiry, ctx.deps.now()),
    revoked: false, test: data.testPurchase !== undefined,
  };
}

/** What Google's own lookup says has been done with a purchase. */
interface PlayState { acknowledged: boolean; consumed: boolean }

const productState = (d: Json): PlayState => ({ acknowledged: d.acknowledgementState === 1, consumed: d.consumptionState === 1 });
const subscriptionState = (d: Json): PlayState => ({ acknowledged: d.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED', consumed: false });

/**
 * Acknowledge (or, for a consumable, consume) a purchase with Google, and note that it is done.
 * Google refunds a purchase that is not acknowledged within 3 days, so this is not optional. It runs only after
 * the purchase is safely recorded.
 *
 * A purchase is settled only when Google took the call (any 2xx), or when its own lookup already said the
 * work was done (`state`: acknowledged, or consumed). Every other answer, 400 and 404 included, leaves it
 * unsettled, so it is tried again (by the player's next check, or by the daily job: see settleBacklog).
 * Returns whether it is settled.
 */
async function settleGoogle(c: Pick<Ctx, 'env' | 'deps'>, product: Product, token: string, state: PlayState): Promise<boolean> {
  try {
    const base = `${pkg(c)}/purchases`;
    let call: string | null = null;
    if (product.kind === 'consumable') { if (!state.consumed) call = `${base}/products/${product.id}/tokens/${token}:consume`; }
    else if (!state.acknowledged) call = `${base}/${product.kind === 'subscription' ? 'subscriptions' : 'products'}/${product.id}/tokens/${token}:acknowledge`;
    if (call && !succeeded(await playCall(c, 'POST', call, {}))) throw new HttpError(502, 'google_refused');
    await c.env.LOCKNET_DB.prepare(`UPDATE purchases SET settled_at = ? WHERE platform = 'google' AND transaction_id = ? AND settled_at IS NULL`).bind(c.deps.now(), token).run();
    return true;
  } catch (e) {
    console.error('google settle failed', e instanceof HttpError ? e.code : 'error'); // never the token
    return false;
  }
}

/** Settle a purchase recorded earlier: ask Google where it stands, then do what is left. A token Google will not answer for stays unsettled. */
export async function retrySettle(c: Pick<Ctx, 'env' | 'deps'>, product: Product, token: string): Promise<boolean> {
  try {
    const lookup = await playCall(c, 'GET', product.kind === 'subscription'
      ? `${pkg(c)}/purchases/subscriptionsv2/tokens/${token}`
      : `${pkg(c)}/purchases/products/${product.id}/tokens/${token}`);
    if (!succeeded(lookup)) return false;
    if (product.kind !== 'subscription' && lookup.data.purchaseState !== 0) return false; // not (or no longer) a paid purchase
    return await settleGoogle(c, product, token, product.kind === 'subscription' ? subscriptionState(lookup.data) : productState(lookup.data));
  } catch (e) {
    console.error('google settle failed', e instanceof HttpError ? e.code : 'error');
    return false;
  }
}

/** The daily job: try again for purchases from the last 3 days that Google has not been told about. */
export async function settleBacklog(env: Env, deps: Deps): Promise<number> {
  const c = { env, deps };
  const { results } = await env.LOCKNET_DB.prepare(
    `SELECT transaction_id, product_id FROM purchases WHERE platform = 'google' AND settled_at IS NULL AND status = 'active' AND (is_test = 0 OR is_test = ?) AND created_at > ? ORDER BY id LIMIT 50`,
  ).bind(Number(env.ACCEPT_TEST_PURCHASES === 'true'), deps.now() - 3 * 86_400_000).all<{ transaction_id: string; product_id: string }>();
  let done = 0;
  for (const r of results) {
    const product = productById(r.product_id);
    if (product && (await retrySettle(c, product, r.transaction_id))) done++;
  }
  return done;
}

/** For POST /v1/purchases/verify: `token` is the Play purchaseToken. */
export async function verifyGooglePurchase(ctx: Ctx, productId: string, token: string): Promise<Verified> {
  const product = productById(productId);
  if (!product || !TOKEN_RE.test(token)) throw new HttpError(400, 'bad_transaction');
  if (product.kind === 'subscription') {
    const data = await play(ctx, 'GET', `${pkg(ctx)}/purchases/subscriptionsv2/tokens/${token}`);
    if (!data) throw new HttpError(404, 'unknown_transaction');
    const v = fromSubscription(ctx, token, data, productId);
    const state = subscriptionState(data);
    return { ...v, settle: async () => { await settleGoogle(ctx, product, token, state); } };
  }
  const data = await play(ctx, 'GET', `${pkg(ctx)}/purchases/products/${productId}/tokens/${token}`);
  if (!data) throw new HttpError(404, 'unknown_transaction');
  // Only a purchase Google says is purchased (0) is granted. 2 is pending, 1 cancelled or refunded; anything else is not trusted.
  if (data.purchaseState === 2) throw new HttpError(402, 'not_paid');
  if (data.purchaseState !== 0 && data.purchaseState !== 1) throw new HttpError(502, 'google_error');
  const v: Verified = {
    platform: 'google', transactionId: token, productId, expiresAt: null,
    owner: data.obfuscatedExternalAccountId == null ? null : String(data.obfuscatedExternalAccountId),
    revoked: data.purchaseState === 1,
    test: data.purchaseType === 0,
  };
  if (!v.revoked) { const state = productState(data); v.settle = async () => { await settleGoogle(ctx, product, token, state); }; }
  return v;
}

// ── POST /v1/google/rtdn ──────────────────────────────────────────────────

/**
 * Real-time developer notifications. In Pub/Sub, make a PUSH subscription to
 *   https://<worker>/v1/google/rtdn?key=<GOOGLE_RTDN_SECRET>
 * The secret in the URL is the authentication (compared in constant time). A notification only
 * makes us look the purchase up again; unknown purchases are ignored. Any failure answers 5xx so Pub/Sub retries.
 */
export async function googleRtdn(ctx: Ctx): Promise<Response> {
  const secret = ctx.env.GOOGLE_RTDN_SECRET;
  if (!secret) throw new HttpError(503, 'not_configured');
  if (!timingSafeEqualText(ctx.url.searchParams.get('key') ?? '', secret)) throw new HttpError(401, 'unauthorized');

  const body = await readJson(ctx.req, 64 * 1024);
  const data = isPlainObject(body.message) && typeof body.message.data === 'string' ? fromB64(body.message.data) : null;
  let n: unknown;
  try { n = data ? JSON.parse(new TextDecoder().decode(data)) : null; } catch { n = null; }
  if (!isPlainObject(n)) throw new HttpError(400, 'bad_notification');
  if (n.packageName !== undefined && n.packageName !== ctx.env.GOOGLE_PACKAGE_NAME) throw new HttpError(400, 'package_mismatch');
  if (n.testNotification !== undefined) return ok({ received: true });

  if (isPlainObject(n.subscriptionNotification)) {
    const token = n.subscriptionNotification.purchaseToken;
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) throw new HttpError(400, 'bad_notification');
    if (!(await getPurchase(ctx, 'google', token))) return ok({ received: true, known: false });
    const sub = await play(ctx, 'GET', `${pkg(ctx)}/purchases/subscriptionsv2/tokens/${token}`);
    if (!sub) return ok({ received: true, known: true, ignored: 'unknown_token' });
    const v = fromSubscription(ctx, token, sub);
    await updatePurchase(ctx, 'google', token, { expiresAt: v.expiresAt, authoritative: true });
    return ok({ received: true, known: true });
  }
  const voided = isPlainObject(n.voidedPurchaseNotification) ? n.voidedPurchaseNotification : null;
  const oneTime = isPlainObject(n.oneTimeProductNotification) && n.oneTimeProductNotification.notificationType === 2 ? n.oneTimeProductNotification : null; // 2 = cancelled
  const token = (voided ?? oneTime)?.purchaseToken;
  if (typeof token === 'string' && TOKEN_RE.test(token)) {
    const known = await revokePurchase(ctx, 'google', { transactionId: token });
    return ok({ received: true, known });
  }
  return ok({ received: true, ignored: 'unhandled' });
}
