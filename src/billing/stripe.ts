// StripeBilling: the web build. Stripe Checkout, run by the LOCKNET server.
//
//   1. purchase(id): the server creates a Checkout Session (POST /v1/stripe/checkout);
//      the page redirects to Stripe. No secret key is ever in the client.
//   2. Stripe sends the player back to  <returnUrl>?checkout=success&session_id=...
//   3. handleCheckoutReturn(): asks the server to verify the session and grant
//      (POST /v1/purchases/verify, platform 'stripe', transaction = the session id).
// With no server, online orders are unavailable ("ONLINE ORDERS ARE DOWN").

import type { Billing, Ledger, ManageResult, PurchaseResult } from '../billing';
import type { Grants, Restored } from '../entitlements';
import { productById } from '../store';
import { VerifyRejected, type Delivery, type Verifier } from './verify';

export const ORDERS_DOWN = 'ONLINE ORDERS ARE DOWN';
/** What the shop says when the server refuses a second membership on top of a running one. */
export const ALREADY_MEMBER = 'YOU ARE ALREADY A MEMBER. USE MANAGE MEMBERSHIP TO CHANGE OR CANCEL IT.';
/** What the shop says when the player has no membership bought on the web (it may be an App Store or Google Play one). */
export const NOT_A_WEB_MEMBER = 'THIS MEMBERSHIP WAS NOT BOUGHT ON THE WEB. MANAGE IT IN THE APP STORE OR GOOGLE PLAY, WHERE YOU BOUGHT IT.';

/** Small async key/value store (the saved-data store in the app, a map in tests). */
export interface KeyValue {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): void | Promise<void>;
  remove(key: string): void | Promise<void>;
}

const PENDING_KEY = 'doscape.stripe.pending.v1';

export interface StripeBillingOptions {
  verifier: Verifier;
  ledger: Ledger;
  kv: KeyValue;
  /** Where Stripe sends the player back to: this page without a query. */
  returnUrl: () => string;
  /** Leave for the payment page. */
  redirect: (url: string) => void;
  clock?: () => number;
}

/** Only ever send the player to Stripe over https (http only for local testing). */
const safeUrl = (u: string) => /^https:\/\//i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u);

export type CheckoutReturn =
  | { status: 'delivered'; productId: string; grants: Grants; commit: () => Promise<void>; /** What the server did with a hint pack's tokens (none, for a reload that was already delivered). */ delivery?: Delivery }
  | { status: 'cancelled' }
  | { status: 'error'; message: string; retry: boolean };

export class StripeBilling implements Billing {
  readonly kind = 'stripe' as const;
  constructor(private o: StripeBillingOptions) {}

  async purchase(id: string): Promise<PurchaseResult> {
    const p = productById(id);
    if (!p) return { ok: false, reason: 'unknown-product' };
    if (p.status === 'soon' || p.status === 'free') return { ok: false, reason: 'unavailable' };
    if (!this.o.verifier.configured) return { ok: false, reason: 'unavailable', message: ORDERS_DOWN };
    try {
      const url = await this.o.verifier.createCheckout(id, this.o.returnUrl());
      if (!safeUrl(url)) return { ok: false, reason: 'error', message: 'THE PAYMENT PAGE ADDRESS WAS NOT SAFE' };
      await this.o.kv.set(PENDING_KEY, JSON.stringify({ productId: id, at: (this.o.clock ?? Date.now)() }));
      this.o.redirect(url);
      return { ok: false, reason: 'redirecting' };
    } catch (e) {
      if (e instanceof VerifyRejected) return { ok: false, reason: 'error', message: e.message === 'already_member' ? ALREADY_MEMBER : e.message.toUpperCase() };
      return { ok: false, reason: 'unavailable', message: ORDERS_DOWN };
    }
  }

  /**
   * A member changes or cancels a web membership at Stripe's customer portal, so "buy again" never starts a second subscription.
   * The server finds the membership by the player's LOCKNET login; for one bought signed out, by the Checkout Session id of its receipt.
   */
  async manage(): Promise<ManageResult> {
    if (!this.o.verifier.configured) return { ok: false, message: ORDERS_DOWN };
    const receipts = (await this.o.ledger.load()).filter((r) => productById(r.id)?.kind === 'member' && r.txn?.startsWith('cs_'));
    const sessionId = receipts.sort((a, b) => b.at - a.at)[0]?.txn;
    try {
      const url = await this.o.verifier.createPortal(this.o.returnUrl(), sessionId);
      if (!safeUrl(url)) return { ok: false, message: 'THE MEMBERSHIP PAGE ADDRESS WAS NOT SAFE' };
      this.o.redirect(url);
      return { ok: true };
    } catch (e) {
      if (e instanceof VerifyRejected) return { ok: false, message: e.message === 'no_subscription' ? NOT_A_WEB_MEMBER : e.message.toUpperCase() };
      return { ok: false, message: ORDERS_DOWN };
    }
  }

  /** The web has no store account to ask. A signed-in LOCKNET account's own record restores everything bought on any channel. */
  async restore(): Promise<Restored> {
    if (!this.o.verifier.configured || !this.o.verifier.session) return { owned: [], member: null };
    const g = await this.o.verifier.entitlements();
    return g ? { owned: g.owned, member: g.member } : { owned: [], member: null };
  }

  /**
   * The player has come back from Stripe. `search` is location.search. Returns null when this page load
   * is not a checkout return. On 'delivered' the caller applies `grants`, saves, then awaits `commit()`
   * (which writes the receipt, so a reload cannot grant it twice) and removes the query from the address bar.
   */
  async handleReturn(search: string): Promise<CheckoutReturn | null> {
    const q = new URLSearchParams(search);
    const state = q.get('checkout');
    if (state === 'cancel' || state === 'cancelled') {
      await this.o.kv.remove(PENDING_KEY);
      return { status: 'cancelled' };
    }
    if (state !== 'success') return null;
    const session = q.get('session_id');
    if (!session) return { status: 'error', message: 'THE PAYMENT PAGE SENT NO ORDER NUMBER', retry: false };

    const done = async () => { await this.o.kv.remove(PENDING_KEY); };
    // The same order number twice (a reload after delivery): already delivered, do not grant it again.
    const before = (await this.o.ledger.load()).find((r) => r.txn === session);
    if (before) {
      await done();
      return { status: 'delivered', productId: before.id, grants: { owned: [], member: null, tokens: 0 }, commit: async () => {} };
    }

    let productId = q.get('product');
    if (!productId) {
      try { productId = (JSON.parse((await this.o.kv.get(PENDING_KEY)) ?? 'null') as { productId?: string } | null)?.productId ?? null; } catch { /* nothing pending */ }
    }
    const product = productId ? productById(productId) : undefined;
    if (!product) return { status: 'error', message: 'COULD NOT FIND WHAT YOU ORDERED. IF YOU WERE CHARGED, CONTACT SUPPORT WITH YOUR RECEIPT.', retry: false };

    if (!this.o.verifier.configured) return { status: 'error', message: ORDERS_DOWN, retry: true };
    try {
      // A hint pack's tokens go to one claim id: made at random and kept BEFORE the server is asked, so a reload sends the same one.
      const claimKey = `stripe:${session}`;
      const claimId = product.kind === 'tokens' ? await this.o.ledger.claimFor(claimKey) : undefined;
      const account = this.o.verifier.session?.accountId;
      const v = await this.o.verifier.verifyPurchase({ platform: 'stripe', productId: product.id, transaction: session, ...(claimId ? { claimId } : {}) });
      const commit = async () => {
        const all = await this.o.ledger.load();
        if (!all.some((r) => r.txn === session)) {
          // A membership receipt says how long it is good for and which account holds it: "Sync purchases" needs both (see storeMembership).
          const until = product.kind === 'member' ? v.grants.member?.until : undefined;
          all.push({ id: product.id, at: (this.o.clock ?? Date.now)(), txn: session, ...(until ? { until } : {}), ...(product.kind === 'member' && v.attached && account ? { acct: account } : {}) });
          await this.o.ledger.save(all);
        }
        if (claimId) await this.o.ledger.dropClaim(claimKey); // delivered for good: the receipt now says so
        await done();
      };
      return { status: 'delivered', productId: product.id, grants: v.grants, commit, delivery: v.delivery };
    } catch (e) {
      if (e instanceof VerifyRejected) { await done(); return { status: 'error', message: e.message.toUpperCase(), retry: false }; }
      return { status: 'error', message: `${ORDERS_DOWN}. YOUR PAYMENT IS SAFE. RELOAD THIS PAGE TO TRY AGAIN.`, retry: true };
    }
  }
}
