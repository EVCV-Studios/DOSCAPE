// The one door to payments. The shop calls `purchase(id)` and `restore()` on a
// Billing and never knows who is behind it.
//
// PREVIEW: PreviewBilling takes no money. It keeps a ledger of "receipts" so that
// purchases can be restored, the way a real store account remembers them.
// LATER: an AppleBilling / GoogleBilling (in-app purchase) and a StripeBilling (web)
// implement the same interface. They must return only what the store itself
// confirmed (a verified receipt), one product id per item (see store.ts).
// Nothing in this file makes a network call.

import { applyRestore, grantProduct, type Restored } from './entitlements';
import type { Profile } from './profile';
import { grantedIds, productById } from './store';

/** Proof of a purchase. A real adapter fills in the store's transaction id. */
export interface Receipt { id: string; at: number; txn?: string }

export type PurchaseResult =
  | { ok: true; receipt: Receipt }
  | { ok: false; reason: 'cancelled' | 'unavailable' | 'unknown-product' | 'error' };

export interface Billing {
  /** Ask the store to sell product `id`. Resolves when the payment sheet closes. */
  purchase(id: string): Promise<PurchaseResult>;
  /** Ask the store for what this account already bought: non-consumables and the current membership. */
  restore(now?: number): Promise<Restored>;
}

/** Where PreviewBilling keeps its receipts. In the app this is the saved-data store. */
export interface Ledger {
  load(): Promise<Receipt[]>;
  save(receipts: Receipt[]): void | Promise<void>;
}

export const memoryLedger = (): Ledger => {
  let rs: Receipt[] = [];
  return { load: async () => rs.map((r) => ({ ...r })), save: (r) => { rs = r.map((x) => ({ ...x })); } };
};

/**
 * Preview billing: "buying" always works and takes no money. Only for development and
 * preview builds (see PREVIEW_GRANTS); a release build must use a real adapter.
 */
export class PreviewBilling implements Billing {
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

/** True in development and in builds made with VITE_PREVIEW_BILLING=1: the shop may hand things out free. */
export const PREVIEW_GRANTS = import.meta.env.DEV || import.meta.env.VITE_PREVIEW_BILLING === '1';

/** Which build this is: 'web', 'ios', 'android', or 'steam' / 'itch' (set VITE_CHANNEL when building those). */
export const CHANNEL: string = import.meta.env.VITE_CHANNEL ?? 'web';

/** Hint packs are sold on phones and the web only. */
export const sellsHere = (p: { mobileWebOnly?: boolean }) => !p.mobileWebOnly || ['web', 'ios', 'android'].includes(CHANNEL);

/** Buy something and, if the store says yes, record it in the profile. */
export async function buy(billing: Billing, profile: Profile, id: string, now = Date.now()): Promise<PurchaseResult> {
  const res = await billing.purchase(id);
  const product = productById(id);
  if (res.ok && product) grantProduct(profile, product, now);
  return res;
}

/** RESTORE PURCHASES: put back everything the store says this account owns. Returns product ids that were missing. */
export async function restorePurchases(billing: Billing, profile: Profile, now = Date.now()): Promise<string[]> {
  return applyRestore(profile, await billing.restore(now), now);
}
