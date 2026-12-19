// The client half of the LOCKNET purchase-verification contract. The server is
// built separately (server/); this file only talks to it. Base URL: VITE_LOCKNET_URL.
//
//   POST /v1/purchases/verify  { platform, productId, transaction, accountId?, claimId? }
//        -> 200 { ok: true, grants: { owned, member, tokens }, transactionId, attached, delivery }
//        -> 4xx { ok: false, error }
//   POST /v1/stripe/checkout   { productId, accountId?, returnUrl } -> { url }
//   GET  /v1/entitlements      (Authorization: Bearer <session token>) -> { owned, member, tokens, revoked, undelivered }
//   POST /v1/purchases/claim   { purchaseId, claimId }  (src/locknet/api.ts) -> { grants: { tokens }, delivery }
//
// Hint packs are delivered to exactly ONE claim. For a hint pack the game makes a random `claimId`, keeps it
// on the device BEFORE asking (Ledger.claimFor, src/billing.ts) and sends the same one on every retry. The first
// claimId the server sees for a purchase gets the tokens, the same claimId again gets them again (a lost reply),
// any other gets tokens: 0 and `delivery: 'already_delivered'`. A claimId is never made from the receipt:
// anyone holding the receipt could make the same one. `delivery` is one of 'delivered', 'repeated',
// 'already_delivered', 'account_only' (the purchase belongs to an account you are not logged in as) or 'none'.
// What an account paid for and never received comes back as `undelivered` and is collected with /claim.
//
// A secret key never lives here: Stripe keys, Apple and Google credentials are the server's.

import type { Grants } from '../entitlements';
import { productById } from '../store';
import { purchases, type Proof } from './proofs';

export type Platform = 'apple' | 'google' | 'stripe';

/** A signed-in LOCKNET account, if there is one. Another module owns sign-in; it registers itself here. */
export interface Session { accountId: string; token: string }

/** The server said no (a 4xx): the purchase is not valid. Grant nothing. */
export class VerifyRejected extends Error {
  constructor(message: string) { super(message); this.name = 'VerifyRejected'; }
}
/** No answer (not configured, offline, 5xx, or a reply that makes no sense). */
export class VerifyUnreachable extends Error {
  constructor(message: string) { super(message); this.name = 'VerifyUnreachable'; }
}

/** What the server did with a hint pack's tokens (see the contract at the top of this file). */
export type Delivery = 'none' | 'delivered' | 'repeated' | 'already_delivered' | 'account_only';
const DELIVERIES: readonly string[] = ['none', 'delivered', 'repeated', 'already_delivered', 'account_only'];

export interface Verified {
  grants: Grants;
  transactionId: string;
  /** The server attached the purchase to the signed-in account (it is in the account's record now). */
  attached: boolean;
  delivery: Delivery;
}

export interface VerifierOptions {
  /** VITE_LOCKNET_URL. Unset means no server: `configured` is false and every call is unreachable. */
  baseUrl?: string;
  fetch?: typeof fetch;
  session?: () => Session | null;
  timeoutMs?: number;
  requireProof?: boolean;
}

let sessionProvider: () => Session | null = () => null;
/** Called once by the account code when LOCKNET sign-in exists. */
export const setSessionProvider = (fn: () => Session | null) => { sessionProvider = fn; };

/** Headers for a JSON call, with the LOCKNET login when there is one (the server attaches the purchase to it). */
const jsonHeaders = (s: Session | null): Record<string, string> =>
  s ? { 'content-type': 'application/json', authorization: `Bearer ${s.token}` } : { 'content-type': 'application/json' };

/** Take a server's grants and keep only what the game understands. Returns null if it is not grants at all. */
export function sanitizeGrants(g: unknown): Grants | null {
  if (!g || typeof g !== 'object') return null;
  const o = g as Record<string, unknown>;
  if (!Array.isArray(o.owned)) return null;
  const owned = o.owned.filter((x): x is string => typeof x === 'string' && !!productById(x));
  let member: Grants['member'] = null;
  if (o.member != null) {
    const m = o.member as Record<string, unknown>;
    if (typeof m !== 'object' || (m.plan !== 'monthly' && m.plan !== 'yearly') || typeof m.until !== 'number' || !Number.isFinite(m.until)) return null;
    member = { plan: m.plan, until: m.until };
  }
  const tokens = typeof o.tokens === 'number' && Number.isFinite(o.tokens) && o.tokens > 0 ? Math.floor(o.tokens) : 0;
  return { owned, member, tokens };
}

export class Verifier {
  readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly sessionFn: () => Session | null;
  private readonly requireProof: boolean;
  private readonly timeoutMs: number;

  constructor(o: VerifierOptions = {}) {
    this.baseUrl = (o.baseUrl ?? '').trim().replace(/\/+$/, '');
    this.fetchFn = o.fetch ?? ((...a) => fetch(...a));
    this.sessionFn = o.session ?? (() => sessionProvider());
    this.requireProof = !!o.requireProof;
    this.timeoutMs = o.timeoutMs ?? 15_000;
  }

  /** Is there a LOCKNET server to ask? */
  get configured(): boolean { return this.baseUrl !== ''; }

  /** The signed-in account, if any. */
  get session(): Session | null { return this.sessionFn(); }

  private async call(path: string, init: RequestInit): Promise<{ status: number; body: Record<string, unknown> | null }> {
    if (!this.configured) throw new VerifyUnreachable('LOCKNET server is not set up');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(this.baseUrl + path, { ...init, signal: ctl.signal });
      let body: Record<string, unknown> | null = null;
      try {
        const j: unknown = await res.json();
        body = j && typeof j === 'object' ? (j as Record<string, unknown>) : null;
      } catch { /* not JSON */ }
      return { status: res.status, body };
    } catch (e) {
      throw new VerifyUnreachable(e instanceof Error ? e.message : 'network error');
    } finally {
      clearTimeout(timer);
    }
  }

  private static rejected(status: number, body: Record<string, unknown> | null): never {
    throw new VerifyRejected(typeof body?.error === 'string' && body.error ? body.error : `refused (${status})`);
  }

  /**
   * Ask the server to check one transaction with Apple, Google or Stripe and say what it is worth.
   * For a hint pack pass the `claimId` from Ledger.claimFor, made and kept before this call: it is what the tokens are delivered to.
   */
  async verifyPurchase(a: { platform: Platform; productId: string; transaction: string; claimId?: string }): Promise<Verified> {
    const s = this.session;
    const accountId = s?.accountId;
    const { status, body } = await this.call('/v1/purchases/verify', {
      method: 'POST',
      headers: jsonHeaders(s),
      body: JSON.stringify({ platform: a.platform, productId: a.productId, transaction: a.transaction, ...(a.claimId ? { claimId: a.claimId } : {}), ...(accountId ? { accountId } : {}) }),
    });
    if (status >= 400 && status < 500) Verifier.rejected(status, body);
    if (status !== 200 || !body || body.ok !== true) throw new VerifyUnreachable(`server error (${status})`);
    const grants = sanitizeGrants(body.grants);
    if (!grants || typeof body.transactionId !== 'string' || !body.transactionId) throw new VerifyUnreachable('unreadable reply from server');
    const delivery = typeof body.delivery === 'string' && DELIVERIES.includes(body.delivery) ? (body.delivery as Delivery) : 'none';
    const cached = await purchases.remember(body.proof);
    if (this.requireProof && !cached) throw new VerifyUnreachable('offline purchase proof unavailable');
    return { grants, transactionId: body.transactionId, attached: body.attached === true, delivery };
  }

  async refreshGuest(proof: Proof): Promise<unknown> {
    const { status, body } = await this.call('/v1/purchases/refresh', {
      method: 'POST', headers: jsonHeaders(null), body: JSON.stringify(proof),
    });
    if (status !== 200 || body?.ok !== true) throw new VerifyUnreachable('refresh unavailable');
    return body.proof;
  }

  /** Ask the server for a Stripe Checkout Session; returns the page to send the player to. */
  async createCheckout(productId: string, returnUrl: string): Promise<string> {
    if (this.requireProof && !import.meta.env.VITE_ENTITLEMENT_PUBLIC_JWK) throw new VerifyUnreachable('offline purchases unavailable');
    const s = this.session;
    const accountId = s?.accountId;
    const { status, body } = await this.call('/v1/stripe/checkout', {
      method: 'POST',
      headers: jsonHeaders(s),
      body: JSON.stringify({ productId, returnUrl, ...(accountId ? { accountId } : {}) }),
    });
    if (status >= 400 && status < 500) Verifier.rejected(status, body);
    if (status !== 200 || !body || typeof body.url !== 'string' || !body.url) throw new VerifyUnreachable(`server error (${status})`);
    return body.url;
  }

  /** What this signed-in account owns (Restore). Null when nobody is signed in. */
  async entitlements(): Promise<Grants | null> {
    const s = this.session;
    if (!s) return null;
    const { status, body } = await this.call(`/v1/entitlements?accountId=${encodeURIComponent(s.accountId)}`, {
      method: 'GET',
      headers: { authorization: `Bearer ${s.token}` },
    });
    if (status >= 400 && status < 500) Verifier.rejected(status, body);
    const grants = status === 200 && body ? sanitizeGrants(body.grants ?? body) : null;
    if (!grants) throw new VerifyUnreachable(`server error (${status})`);
    await purchases.remember(body?.proof);
    return grants;
  }
}

/** The verifier for this build: VITE_LOCKNET_URL, or none. */
export const verifierFromEnv = (requireProof = false) => new Verifier({ baseUrl: import.meta.env.VITE_LOCKNET_URL, requireProof });
