// The one door to payments. The shop calls `purchase(id)` and `restore()` on a
// Billing and never knows who is behind it. Which one is chosen at runtime, by
// channel (src/billing/index.ts):
//   PreviewBilling  dev and VITE_PREVIEW_BILLING=1: "buying" always works, no money
//   NativeBilling   iOS and Android: the App Store / Google Play (src/billing/native.ts)
//   StripeBilling   web: a Stripe Checkout page (src/billing/stripe.ts)
//   NoBilling       Steam and itch.io: disks, packs and cosmetics are DLC on the store page
// Real adapters return only what a store confirmed, one product id per item (see
// store.ts), and the LOCKNET server checks it first (src/billing/verify.ts).
// This file makes no network call.

import { applyGrants, applyRestore, grantProduct, type Grants, type Restored } from './entitlements';
import type { Membership, Profile } from './profile';
import { grantedIds, productById } from './store';
import { memoryClaims, type ClaimBook } from './billing/claims';

export { CHANNEL, sellsHere, isStorefrontChannel, type Channel } from './billing/channel';

/** Proof of a purchase. A real adapter fills in the store's transaction id. */
export interface Receipt {
  id: string;
  at: number;
  txn?: string;
  /** Granted from the store's own word because the LOCKNET server could not be asked. */
  unverified?: boolean;
  /** Memberships: when the access this receipt gives ends, as last verified (the server's expiry, or Apple's own). Without it the end is worked out from `at`. */
  until?: number;
  /**
   * Memberships: the LOCKNET account the server attached this purchase to. That account's own record is then the authority on it
   * (a refund shows up there), so it is no longer evidence the device holds on its own: see storeMembership.
   */
  acct?: string;
}

export type FailReason =
  | 'cancelled'        // the player backed out
  | 'unavailable'      // no store, no server, or the item is not for sale here
  | 'unknown-product'
  | 'pending'          // waiting for approval (Ask to Buy, a slow payment): it arrives later
  | 'rejected'         // the server says the purchase is not valid
  | 'redirecting'      // Stripe: the page is leaving for the payment page
  | 'error';

export type PurchaseResult =
  | {
      ok: true;
      receipt: Receipt;
      /** The server's verified grants. Without them (preview, or unverified) the product's own grant is used. */
      grants?: Grants;
      /** Called by buy() once the profile has the goods and is saved: consume or acknowledge with the store. */
      finish?: () => Promise<void>;
    }
  | { ok: false; reason: FailReason; message?: string };

/** A purchase picked up outside a buy() (see Billing.recover). */
export interface Recovered { id: string; result: PurchaseResult }

/** Opening the card processor's page to cancel or change a membership bought there (the web build). */
export type ManageResult = { ok: true } | { ok: false; message: string };

export interface Billing {
  readonly kind: 'preview' | 'native' | 'stripe' | 'none';
  /** Ask the store to sell product `id`. Resolves when the payment sheet closes. */
  purchase(id: string): Promise<PurchaseResult>;
  /** Ask the store for what this account already bought: non-consumables and the current membership. */
  restore(now?: number): Promise<Restored>;
  /** Web only: send the member to the payment provider's page to cancel or change their membership. Resolves `ok` as the page leaves. */
  manage?(): Promise<ManageResult>;
  /** The store's own price text by product id ("£2.99", "2,99 €"). Missing ids keep the catalog price. */
  prices?(): Promise<Record<string, string>>;
  /** Purchases the store has that were never delivered (a crash, no signal, Ask to Buy approved later). */
  recover?(): Promise<Recovered[]>;
  /** Call `fn` when the store reports a purchase outside a buy(). */
  onUpdate?(fn: () => void): void;
}

/**
 * Where billing keeps its receipts, and the claim ids of hint packs it is delivering (see src/billing/claims.ts). In the app this is
 * the saved-data store. A claim id is made at random and kept BEFORE the server is first asked about a purchase.
 */
export interface Ledger extends ClaimBook {
  load(): Promise<Receipt[]>;
  save(receipts: Receipt[]): void | Promise<void>;
}

export { claimStore, newClaimId, type ClaimBook } from './billing/claims';

export const memoryLedger = (): Ledger => {
  let rs: Receipt[] = [];
  return {
    load: async () => rs.map((r) => ({ ...r })),
    save: (r) => { rs = r.map((x) => ({ ...x })); },
    ...memoryClaims(),
  };
};

/**
 * Preview billing: "buying" always works and takes no money. Only for development and
 * preview builds (see PREVIEW_GRANTS); a release build must use a real adapter.
 */
export class PreviewBilling implements Billing {
  readonly kind = 'preview' as const;
  constructor(private ledger: Ledger = memoryLedger(), private clock: () => number = Date.now) {}

  async purchase(id: string): Promise<PurchaseResult> {
    const p = productById(id);
    if (!p) return { ok: false, reason: 'unknown-product' };
    if (p.status === 'soon') return { ok: false, reason: 'unavailable' };
    const receipt: Receipt = { id, at: this.clock() };
    const all = await this.ledger.load();
    all.push(receipt);
    await this.ledger.save(all);
    return { ok: true, receipt };
  }

  async restore(now = this.clock()): Promise<Restored> {
    const owned = new Set<string>();
    let until = 0;
    let plan: 'monthly' | 'yearly' = 'monthly';
    for (const r of (await this.ledger.load()).sort((a, b) => a.at - b.at)) {
      const p = productById(r.id);
      if (!p || p.kind === 'tokens') continue;           // consumables are never restored
      if (p.days) {                                      // memberships chain end to end
        until = Math.max(until, r.at) + p.days * 86_400_000;
        plan = p.days >= 365 ? 'yearly' : 'monthly';
      } else {
        for (const x of grantedIds(p)) owned.add(x);    // the Box Set and Retro Pack cover several ids
      }
    }
    return { owned: [...owned], member: until > now ? { plan, until } : null };
  }
}

/**
 * The membership the device can show from its OWN receipts, whatever LOCKNET says: a store subscription bought while signed out, or one the
 * account has never heard of. Receipts the server attached to `accountId` are left out, because that account's record is the authority on them.
 * A receipt's end is the verified `until`, else worked out from when it was made (memberships chain end to end, as in PreviewBilling).
 * Used by "Sync purchases": it may take a membership away only when this cannot vouch for it.
 */
export function storeMembership(receipts: readonly Receipt[], now = Date.now(), accountId?: string): Membership | null {
  let end = 0;
  let plan: Membership['plan'] = 'monthly';
  for (const r of [...receipts].sort((a, b) => a.at - b.at)) {
    const p = productById(r.id);
    if (p?.kind !== 'member' || !p.days) continue;
    if (r.acct !== undefined && r.acct === accountId) continue;
    const e = typeof r.until === 'number' && Number.isFinite(r.until) ? r.until : Math.max(end, r.at) + p.days * 86_400_000;
    if (e > end) { end = e; plan = p.days >= 365 ? 'yearly' : 'monthly'; }
  }
  return end > now ? { plan, until: end } : null;
}

/** True in development and in builds made with VITE_PREVIEW_BILLING=1: the shop may hand things out free. */
export const PREVIEW_GRANTS = import.meta.env.DEV || import.meta.env.VITE_PREVIEW_BILLING === '1';

// ── Prices the store shows ───────────────────────────────────────────────
let livePrices: Record<string, string> = {};
export const setLivePrices = (p: Record<string, string>) => { livePrices = { ...p }; };

/** What to print as a product's price: the store's own text in the buyer's currency once loaded, else the catalog's. */
export const displayPrice = (p: { id: string; price: string }): string => livePrices[p.id] ?? p.price;

/** Ask billing for the store's prices and remember them. A failure leaves the catalog prices in place. */
export async function loadPrices(billing: Billing): Promise<void> {
  try { if (billing.prices) setLivePrices(await billing.prices()); } catch { /* keep the catalog prices */ }
}

// ── Doing it ─────────────────────────────────────────────────────────────
/** Put a successful purchase into the profile, save, then let the store finish it. */
async function deliver(profile: Profile, id: string, res: Extract<PurchaseResult, { ok: true }>, now: number, save?: () => void): Promise<void> {
  const product = productById(id);
  if (res.grants) applyGrants(profile, res.grants, now);
  else if (product) grantProduct(profile, product, now);
  save?.();
  // Finishing (consuming a hint pack) comes last: if the app dies before this, the store hands the purchase back.
  try { await res.finish?.(); } catch (e) { console.warn('[billing] could not finish the purchase with the store', e); }
}

/** Buy something and, if the store says yes, record it in the profile. `save` runs before the store is told it was delivered. */
export async function buy(billing: Billing, profile: Profile, id: string, now = Date.now(), save?: () => void): Promise<PurchaseResult> {
  const res = await billing.purchase(id);
  if (res.ok) await deliver(profile, id, res, now, save);
  return res;
}

/** Deliver purchases the store was holding. Returns the product ids that were delivered. */
export async function recoverPurchases(billing: Billing, profile: Profile, now = Date.now(), save?: () => void): Promise<string[]> {
  const got: string[] = [];
  for (const r of (await billing.recover?.()) ?? []) {
    if (!r.result.ok) continue;
    await deliver(profile, r.id, r.result, now, save);
    got.push(r.id);
  }
  return got;
}

/** RESTORE PURCHASES: put back everything the store says this account owns. Returns product ids that were missing. */
export async function restorePurchases(billing: Billing, profile: Profile, now = Date.now()): Promise<string[]> {
  return applyRestore(profile, await billing.restore(now), now);
}
