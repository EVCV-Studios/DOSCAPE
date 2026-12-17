// NativeBilling: the App Store (iOS) and Google Play (Android).
//
// Flow of a purchase:
//   1. the store's payment sheet (plugin.buy)
//   2. the LOCKNET server checks the store's proof (Apple JWS / Google purchaseToken)
//      and says what it grants (verify.ts)
//   3. buy() in billing.ts applies the grants, saves the profile, then calls `finish`
//   4. only now is the purchase finished with the store: a hint pack is consumed, the rest
//      are acknowledged. One that dies before this comes back from recover().
// With no server (VITE_LOCKNET_URL unset, or no signal) the store's own transaction is
// trusted: the grant is made locally and the receipt is marked `unverified`.

import type { Billing, Ledger, PurchaseResult, Receipt, Recovered } from '../billing';
import type { Grants, Restored } from '../entitlements';
import { ALL_PRODUCTS, grantedIds, productById, type Product } from '../store';
import { sellsHere } from './channel';
import type { NativePurchase, StorePlugin } from './nativePlugin';
import { VerifyRejected, type Platform, type Verifier } from './verify';

const DAY_MS = 86_400_000;

export interface NativeBillingOptions {
  /** null when the plugin is not built in (a browser): every purchase is "unavailable". */
  plugin: StorePlugin | null;
  platform: Extract<Platform, 'apple' | 'google'>;
  verifier: Verifier;
  ledger: Ledger;
  clock?: () => number;
}

const typeOf = (p: Product): 'inapp' | 'subs' => (p.kind === 'member' ? 'subs' : 'inapp');

/** The expiry inside an Apple signed transaction, read WITHOUT checking the signature. Only for the no-server fallback. */
export function appleExpiry(jws: string): number | null {
  try {
    const part = jws.split('.')[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const t = JSON.parse(json) as { expiresDate?: unknown };
    return typeof t.expiresDate === 'number' && Number.isFinite(t.expiresDate) ? t.expiresDate : null;
  } catch { return null; }
}

export class NativeBilling implements Billing {
  readonly kind = 'native' as const;
  private readonly plugin: StorePlugin | null;
  private readonly clock: () => number;
  private priceCache: Promise<Record<string, string>> | null = null;
  /** Store transaction ids being delivered right now, so a purchase and recover() never both grant one. */
  private readonly active = new Set<string>();
  private buying = false;

  constructor(private o: NativeBillingOptions) {
    this.plugin = o.plugin;
    this.clock = o.clock ?? Date.now;
  }

  private get account(): string | undefined { return this.o.verifier.session?.accountId; }

  // ── prices ─────────────────────────────────────────────────────────────
  /** The store's own price text, by product id (the buyer's currency and tax). */
  prices(): Promise<Record<string, string>> {
    const plugin = this.plugin;
    if (!plugin) return Promise.resolve({});
    this.priceCache ??= (async () => {
      const sold = ALL_PRODUCTS.filter((p) => p.status !== 'free' && p.status !== 'soon' && sellsHere(p));
      const { products } = await plugin.products({
        inapp: sold.filter((p) => typeOf(p) === 'inapp').map((p) => p.id),
        subs: sold.filter((p) => typeOf(p) === 'subs').map((p) => p.id),
      });
      const out: Record<string, string> = {};
      for (const x of products) if (productById(x.id) && x.price) out[x.id] = x.price;
      return out;
    })().catch((e: unknown) => { this.priceCache = null; throw e; }); // try again next time
    return this.priceCache;
  }

  // ── buying ─────────────────────────────────────────────────────────────
  async purchase(id: string): Promise<PurchaseResult> {
    const p = productById(id);
    if (!p) return { ok: false, reason: 'unknown-product' };
    if (p.status === 'soon' || p.status === 'free') return { ok: false, reason: 'unavailable' };
    const plugin = this.plugin;
    if (!plugin) return { ok: false, reason: 'unavailable', message: 'THE STORE IS NOT AVAILABLE ON THIS DEVICE' };
    if (this.buying) return { ok: false, reason: 'error', message: 'AN ORDER IS ALREADY OPEN' };
    this.buying = true;
    try {
      try { await this.prices(); } catch { /* Google needs the product's details first; buy() will say if it cannot */ }
      // StoreKit requires a UUID string. Play uses the original LOCKNET id.
      const account = this.o.platform === 'apple'
        ? this.account?.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
        : this.account;
      const r = await plugin.buy({ id, type: typeOf(p), ...(account ? { account } : {}) });
      if (r.status === 'cancelled') return { ok: false, reason: 'cancelled' };
      if (r.status === 'pending') return { ok: false, reason: 'pending' };
      if (r.status === 'owned') {
        // Google: an earlier purchase of this product was never finished. Deliver that one.
        const held = (await plugin.unfinished()).purchases.find((x) => x.id === id && !x.pending);
        if (!held) return { ok: false, reason: 'error', message: 'THE STORE SAYS YOU ALREADY OWN THIS. TRY RESTORE PURCHASES.' };
        return await this.settle(held);
      }
      if (!r.token || !r.transactionId) return { ok: false, reason: 'error', message: 'THE STORE SENT NO RECEIPT' };
      return await this.settle({ id, token: r.token, transactionId: r.transactionId });
    } catch (e) {
      return { ok: false, reason: 'error', message: e instanceof Error ? e.message : 'THE STORE COULD NOT TAKE THE ORDER' };
    } finally {
      this.buying = false;
    }
  }

  /**
   * Verify one store purchase with the server and turn it into a result for buy() to deliver.
   * `fromBook`: a hint pack the store no longer holds (the server's check consumed it, then the app closed before delivering), asked
   * for again from what was kept with its claim. It is only delivered on the server's word, and the store is not asked to finish it.
   */
  private async settle(n: NativePurchase, fromBook = false): Promise<PurchaseResult> {
    const p = productById(n.id);
    const plugin = this.plugin;
    if (!p || !plugin) return { ok: false, reason: 'unknown-product' };
    const txn = n.transactionId;
    const isPack = p.kind === 'tokens';
    const claimKey = `${this.o.platform}:${txn}`;
    this.active.add(txn);
    const release = () => { this.active.delete(txn); };
    try {
      const seen = (await this.o.ledger.load()).some((r) => r.txn === txn);
      let grants: Grants | undefined;
      let attached = false;
      let unverified = false;
      const account = this.account; // who the server will attach it to
      if (seen) {
        // Delivered before (the app died between saving and finishing): finish it, grant no tokens again.
        grants = { owned: grantedIds(p), member: null, tokens: 0 };
      } else if (this.o.verifier.configured) {
        try {
          // A hint pack's tokens go to one claim id: made at random and kept BEFORE the server is asked, so a retry sends the same one.
          // With it, enough to ask again on a later run: Google consumes the pack during that check, and then no longer hands it back.
          const claimId = isPack ? await this.o.ledger.claimFor(claimKey, JSON.stringify({ id: n.id, token: n.token, transactionId: txn })) : undefined;
          const v = await this.o.verifier.verifyPurchase({ platform: this.o.platform, productId: n.id, transaction: n.token, ...(claimId ? { claimId } : {}) });
          grants = v.grants;
          attached = v.attached;
        } catch (e) {
          if (e instanceof VerifyRejected) {
            if (fromBook) await this.o.ledger.dropClaim(claimKey); // refunded, or not ours: nothing more to ask for
            release(); return { ok: false, reason: 'rejected', message: e.message };
          }
          if (fromBook) { release(); return { ok: false, reason: 'error', message: 'LOCKNET IS NOT REACHABLE. TRY AGAIN LATER.' }; } // kept: asked again next time
          console.warn('[billing] LOCKNET server unreachable; granting from the store\'s own transaction (unverified)', e);
          unverified = true;
        }
      } else {
        console.warn('[billing] VITE_LOCKNET_URL is not set; granting from the store\'s own transaction (unverified)');
        unverified = true;
      }
      // A membership receipt says how long it is good for, and which account (if any) holds it: "Sync purchases" needs both (see storeMembership).
      const until = p.kind === 'member' ? (grants?.member?.until ?? (unverified && this.o.platform === 'apple' ? appleExpiry(n.token) : null)) : null;
      const receipt: Receipt = {
        id: n.id, at: this.clock(), txn,
        ...(unverified ? { unverified: true } : {}),
        ...(until ? { until } : {}),
        ...(p.kind === 'member' && attached && account ? { acct: account } : {}),
      };
      const finish = async () => {
        try {
          if (!seen) await this.record(receipt);
          if (isPack) await this.o.ledger.dropClaim(claimKey); // delivered for good: the receipt now says so
          if (!fromBook) await plugin.finish({ id: n.id, token: n.token, transactionId: txn, consume: p.kind === 'tokens' });
        } finally { release(); }
      };
      return { ok: true, receipt, ...(grants ? { grants } : {}), finish };
    } catch (e) {
      release();
      throw e;
    }
  }

  private async record(r: Receipt) {
    const all = await this.o.ledger.load();
    if (!all.some((x) => x.txn === r.txn)) { all.push(r); await this.o.ledger.save(all); }
  }

  /**
   * A subscription the store holds, seen by Restore: keep what was learned (its latest verified end, the account it now belongs to) in the
   * ledger, making a receipt if this device never had one (it was bought elsewhere): it is this device's own evidence of the membership.
   */
  private async noteMembership(n: NativePurchase, until: number | null, attached: boolean): Promise<void> {
    const all = await this.o.ledger.load();
    let r = all.find((x) => x.txn === n.transactionId);
    const before = JSON.stringify(r);
    if (!r) { r = { id: n.id, at: this.clock(), txn: n.transactionId }; all.push(r); }
    if (until) r.until = until;
    if (attached && this.account) r.acct = this.account;
    if (JSON.stringify(r) !== before) await this.o.ledger.save(all);
  }

  // ── pending and interrupted purchases ──────────────────────────────────
  /** Deliver anything the store still holds: a crash, no signal, Ask to Buy approved later, a pending payment that went through. */
  async recover(): Promise<Recovered[]> {
    const plugin = this.plugin;
    if (!plugin || this.buying) return [];
    let held: NativePurchase[];
    try { held = (await plugin.unfinished()).purchases; } catch { return []; }
    const out: Recovered[] = [];
    for (const n of held) {
      if (n.pending || !productById(n.id) || this.active.has(n.transactionId)) continue;
      try {
        const result = await this.settle(n);
        // A purchase the server refuses is not delivered; it is left with the store (it may be a refund or a fake).
        if (result.ok) out.push({ id: n.id, result });
        else console.warn(`[billing] ${n.id} not delivered: ${result.ok ? '' : result.reason}`);
      } catch (e) { console.warn('[billing] recover failed', e); }
    }
    // Hint packs the store no longer holds but this device never delivered: the server's check consumed them, then the app closed.
    // The server answers them from its own record, to the same claim, so the tokens come back exactly once.
    const prefix = `${this.o.platform}:`;
    const stillHeld = new Set(held.map((n) => n.transactionId));
    let kept: Record<string, string> = {};
    try { kept = await this.o.ledger.kept(); } catch { /* nothing kept */ }
    for (const [key, text] of Object.entries(kept)) {
      if (!key.startsWith(prefix)) continue;
      let n: NativePurchase;
      try {
        const k = JSON.parse(text) as Partial<NativePurchase>;
        if (typeof k.id !== 'string' || typeof k.token !== 'string' || typeof k.transactionId !== 'string') throw new Error('bad');
        n = { id: k.id, token: k.token, transactionId: k.transactionId };
      } catch { continue; }
      if (key !== prefix + n.transactionId || stillHeld.has(n.transactionId) || this.active.has(n.transactionId) || productById(n.id)?.kind !== 'tokens') continue;
      try {
        const result = await this.settle(n, true);
        if (result.ok) out.push({ id: n.id, result });
        else console.warn(`[billing] ${n.id} not delivered yet: ${result.reason}`);
      } catch (e) { console.warn('[billing] recover failed', e); }
    }
    return out;
  }

  onUpdate(fn: () => void): void {
    if (this.plugin) void this.plugin.addListener('purchasesUpdated', fn).catch(() => {});
  }

  // ── restore ────────────────────────────────────────────────────────────
  async restore(now = this.clock()): Promise<Restored> {
    const owned = new Set<string>();
    let member: Restored['member'] = null;
    const take = (g: { owned: string[]; member: Restored['member'] }) => {
      for (const x of g.owned) owned.add(x);
      if (g.member && (!member || g.member.until > member.until)) member = { ...g.member };
    };

    if (this.plugin) {
      let held: NativePurchase[];
      try { held = (await this.plugin.owned({ sync: true })).purchases; } catch (e) {
        throw new Error(e instanceof Error ? e.message : 'THE STORE COULD NOT RESTORE YOUR PURCHASES');
      }
      let offline = !this.o.verifier.configured;
      for (const n of held) {
        const p = productById(n.id);
        if (!p || p.kind === 'tokens' || n.pending) continue; // consumables are never restored
        if (!offline) {
          try {
            const v = await this.o.verifier.verifyPurchase({ platform: this.o.platform, productId: n.id, transaction: n.token });
            take(v.grants);
            if (p.kind === 'member' && v.grants.member) await this.noteMembership(n, v.grants.member.until, v.attached);
            continue;
          } catch (e) {
            if (e instanceof VerifyRejected) continue;      // the server says it is not valid: skip it
            offline = true;                                  // unreachable: use the store's own word from here on
          }
        }
        await this.restoreLocal(p, n, now, take);
      }
    }

    // Signed in to LOCKNET: the account's own record (covers other stores and Stripe) too.
    if (this.o.verifier.session) {
      try { const g = await this.o.verifier.entitlements(); if (g) take(g); } catch { /* the store's answer stands */ }
    }
    return { owned: [...owned], member };
  }

  /** No server to ask: trust the store's transaction. A subscription needs its expiry, which only Apple's JWS shows. */
  private async restoreLocal(p: Product, n: NativePurchase, now: number, take: (g: { owned: string[]; member: Restored['member'] }) => void): Promise<void> {
    console.warn(`[billing] restoring ${p.id} without the LOCKNET server (unverified)`);
    if (p.kind !== 'member') { take({ owned: grantedIds(p), member: null }); return; }
    const until = this.o.platform === 'apple' ? appleExpiry(n.token) : null;
    if (until && until > now && until <= now + 400 * DAY_MS) {
      take({ owned: [], member: { plan: (p.days ?? 30) >= 365 ? 'yearly' : 'monthly', until } });
      await this.noteMembership(n, until, false); // the store's own word is this device's own evidence
    }
  }
}
