import { applyGrants, type Grants } from '../entitlements';
import type { Profile } from '../profile';
import { getItem, removeItem, setItem } from '../storage';

const KEY = 'doscape.proofs.v1';
export interface Proof { data: string; signature: string }
interface Entry { proof: Proof; id: number | null; account: string | null; grants: Grants }

export class PurchaseCache {
  private entries: Entry[] = [];
  private spent = 0;
  constructor(private publicKey: string, private persist: (value: string) => void) {}

  private async check(raw: unknown): Promise<Entry | null> {
    if (!raw || !this.publicKey) return null;
    try {
      const proof = raw as Proof;
      const key = await crypto.subtle.importKey('jwk', JSON.parse(this.publicKey),
        { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      const sig = Uint8Array.from(atob(proof.signature), c => c.charCodeAt(0));
      if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, new TextEncoder().encode(proof.data))) return null;
      return { ...JSON.parse(proof.data), proof };
    } catch { return null; }
  }

  private put(entry: Entry) {
    const { id, account, grants } = entry;
    if (id !== null && !grants.tokens && !grants.owned.length && !grants.member) return;
    // Account snapshots supersede that account's durable grants, never its delivered packs.
    this.entries = this.entries.filter(e => id === null ? e.account !== account || e.grants.tokens > 0 : e.id !== id);
    this.entries.push(entry);
  }

  private save() {
    this.persist(JSON.stringify({ proofs: this.entries.map(e => e.proof), spent: this.spent }));
  }

  async remember(raw: unknown) {
    const entry = await this.check(raw);
    if (!entry) return false;
    this.put(entry);
    this.save();
    return true;
  }

  async load(value: string | null) {
    this.clear();
    try {
      const { proofs, spent } = JSON.parse(value ?? '{}');
      if (!Array.isArray(proofs) || !Number.isSafeInteger(spent) || spent < 0) return;
      this.spent = spent;
      for (const proof of proofs) {
        const entry = await this.check(proof);
        if (entry) this.put(entry);
      }
    } catch { /* a damaged cache cannot grant anything */ }
  }

  clear() { this.entries = []; this.spent = 0; }

  restore(p: Profile, now: number) {
    p.owned = [];
    p.member = null;
    p.tokens.paid = 0;
    for (const e of this.entries) applyGrants(p, e.grants, now);
    p.tokens.paid = Math.max(0, p.tokens.paid - this.spent);
  }

  // Spending is local for offline play. The signed pack total is always the upper bound.
  saveBalance(paid: number) {
    const total = this.entries.reduce((n, e) => n + e.grants.tokens, 0);
    if (total - paid > this.spent) { this.spent = total - paid; this.save(); }
  }

  held(account?: string) {
    return this.entries.reduce<Grants['member']>((best, e) => {
      const m = e.grants.member;
      return e.account !== account && m && m.until > (best?.until ?? 0) ? m : best;
    }, null);
  }

  async refresh(request: (proof: Proof) => Promise<unknown>, profile: () => Profile, changed: () => void) {
    for (const old of [...this.entries]) {
      if (old.account !== null || old.grants.tokens) continue;
      try {
        const response = await request(old.proof);
        const next = await this.check(response);
        if (response !== null && (!next || next.id !== old.id || next.account !== null)) continue;
        if (!this.entries.includes(old)) continue; // superseded or erased while offline
        this.entries = this.entries.filter(e => e !== old);
        if (next) this.put(next);
        this.save();
        const p = profile();
        const supported = new Set(this.entries.flatMap(e => e.grants.owned));
        p.owned = p.owned.filter(id => !old.grants.owned.includes(id) || supported.has(id));
        if (old.grants.member && p.member && p.member.until <= old.grants.member.until) p.member = this.held();
        if (next) applyGrants(p, next.grants, Date.now());
        changed();
      } catch { /* offline or unavailable: retain the last authentic purchase */ }
    }
  }
}

export const purchases = new PurchaseCache(import.meta.env.VITE_ENTITLEMENT_PUBLIC_JWK, v => setItem(KEY, v));
export const loadPurchases = async () => purchases.load(await getItem(KEY));
export function erasePurchases() { purchases.clear(); removeItem(KEY); }
