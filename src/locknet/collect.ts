// Collecting hint packs an account paid for and never received.
//
// A hint pack's tokens are delivered by LOCKNET to exactly one claim (src/billing/verify.ts). Usually
// that is the game that took the payment. But a pack can be paid for and never handed over: a Stripe
// purchase the webhook recorded while the buyer closed the tab, or one made on another device. LOCKNET lists
// those for the account (`undelivered` in GET /v1/entitlements) and this collects them, one claim each:
//
//   * the claim id is made at random and kept (Ledger.claimFor) BEFORE the call, so asking again after a lost
//     reply sends the same claim and gets the same tokens;
//   * the tokens are added to the profile and the profile saved BEFORE the claim is forgotten;
//   * a claim kept from an earlier attempt is asked again even if the pack is no longer listed (the reply
//     that was lost is exactly the case in which the server has already bound it to this claim);
//   * tokens already delivered (and maybe spent) are never offered again: only `undelivered` is collected,
//     and the `tokens` total in the entitlements is never applied.

import type { ClaimBook } from '../billing/claims';
import { applyGrants } from '../entitlements';
import type { Profile } from '../profile';
import { LocknetError, type ClaimResult, type Undelivered } from './api';

export interface Collected {
  /** Hint tokens added to the profile now. */
  tokens: number;
  /** How many packs they came from. */
  packs: number;
  /** Something could not be asked yet (no connection, the service is busy): try again later. */
  later: boolean;
}

export const NOTHING: Collected = { tokens: 0, packs: 0, later: false };

export interface CollectOptions {
  /** The signed-in account: its claims are kept apart from any other account's. */
  accountId: string;
  api: { claimPurchase(purchaseId: number, claimId: string): Promise<ClaimResult> };
  ledger: ClaimBook;
  /** From GET /v1/entitlements. */
  undelivered: readonly Undelivered[] | undefined;
  /** The profile NOW (it may be replaced while we wait for the network). */
  profile: () => Profile;
  save: () => void;
  now?: number;
}

const prefix = (accountId: string) => `locknet:${accountId}:`;

/** The run in progress for each device's claim book. */
const running = new WeakMap<ClaimBook, Promise<Collected>>();

/**
 * Collect every undelivered pack of the account (and finish any claim an earlier attempt left open). Two calls at the same moment on one
 * device (its claim book) share one run, so the same tokens are never added twice.
 */
export function collectUndelivered(o: CollectOptions): Promise<Collected> {
  let p = running.get(o.ledger);
  if (!p) {
    p = run(o).finally(() => { running.delete(o.ledger); });
    running.set(o.ledger, p);
  }
  return p;
}

async function run(o: CollectOptions): Promise<Collected> {
  const wanted = new Set<number>((o.undelivered ?? []).map((u) => u.purchaseId));
  for (const key of Object.keys(await o.ledger.claims())) {
    if (key.startsWith(prefix(o.accountId))) {
      const id = Number(key.slice(prefix(o.accountId).length));
      if (Number.isSafeInteger(id) && id > 0) wanted.add(id);
    }
  }
  const out: Collected = { tokens: 0, packs: 0, later: false };
  for (const purchaseId of wanted) {
    const key = prefix(o.accountId) + purchaseId;
    const claimId = await o.ledger.claimFor(key); // kept before the server is asked
    let r: ClaimResult;
    try {
      r = await o.api.claimPurchase(purchaseId, claimId);
    } catch (e) {
      if (e instanceof LocknetError && e.status === 401) throw e;                          // logged out: the page says so
      if (e instanceof LocknetError && (e.status === 0 || e.status === 429 || e.status >= 500)) { out.later = true; break; } // keep the claim: ask again later
      await o.ledger.dropClaim(key);                                                        // refunded, not ours, not a pack: nothing to wait for
      continue;
    }
    if (r.tokens > 0) {
      applyGrants(o.profile(), { owned: [], member: null, tokens: r.tokens }, o.now);
      o.save();                                                                             // saved BEFORE the claim is forgotten
      out.tokens += r.tokens;
      out.packs++;
    }
    await o.ledger.dropClaim(key);
  }
  return out;
}
