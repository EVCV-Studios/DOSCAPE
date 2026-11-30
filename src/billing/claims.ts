// Claim ids for hint packs, and where they are kept. No imports: the LOCKNET tests load this file on its own.
//
// A hint pack's tokens are delivered by the LOCKNET server to exactly ONE claim id (see src/billing/verify.ts).
// The id is made at random and kept under a key for the purchase BEFORE the server is first asked: a retry after a lost
// reply then sends the same claim, and gets the same tokens again, while nobody who merely holds the receipt can compute it.

export interface ClaimBook {
  /**
   * The claim id for this purchase key: the one stored earlier, or a new random one, stored before it is returned.
   * `keep` (optional) is stored with it, in the same write: what is needed to ask for the purchase again on a later run
   * (a Google hint pack is consumed by the server's check, after which the store no longer hands it back).
   */
  claimFor(key: string, keep?: string): Promise<string>;
  /** Forget a claim (and what was kept with it): the purchase is delivered for good (its receipt is written). */
  dropClaim(key: string): Promise<void>;
  /** Every claim still held, by key: deliveries that may need asking for again. */
  claims(): Promise<Record<string, string>>;
  /** What was kept with each claim still held, by key (only the claims that kept something). */
  kept(): Promise<Record<string, string>>;
}

/** Where a claim's kept text is stored, beside the claim itself. Never a claim key of its own. */
const KEEP = 'keep:';

/** A claim id: 128 random bits as 32 hex characters (the server takes 8 to 64 of A-Z a-z 0-9 _ -). */
export function newClaimId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A ClaimBook over a stored map of key to claim id. Calls are queued one after another, so two at the same moment
 * cannot overwrite each other's change; a claim is written (awaited) before it is handed out.
 */
export function claimStore(
  load: () => Promise<Record<string, string>>, save: (claims: Record<string, string>) => void | Promise<void>,
): ClaimBook {
  let queue: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work, work);
    queue = run.catch(() => {});
    return run;
  };
  return {
    claims: () => exclusive(async () => Object.fromEntries(Object.entries(await load()).filter(([k]) => !k.startsWith(KEEP)))),
    kept: () => exclusive(async () => {
      const all = await load();
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(all)) if (k.startsWith(KEEP) && typeof all[k.slice(KEEP.length)] === 'string') out[k.slice(KEEP.length)] = v;
      return out;
    }),
    claimFor: (key, keep) => exclusive(async () => {
      const all = await load();
      const held = all[key];
      const id = typeof held === 'string' && held ? held : newClaimId();
      if (id !== held || (keep !== undefined && all[KEEP + key] !== keep)) {
        await save({ ...all, [key]: id, ...(keep !== undefined ? { [KEEP + key]: keep } : {}) });
      }
      return id;
    }),
    dropClaim: (key) => exclusive(async () => {
      const all = await load();
      if (key in all || KEEP + key in all) { delete all[key]; delete all[KEEP + key]; await save(all); }
    }),
  };
}

/** A ClaimBook that lives in memory (tests, and a ledger with nowhere to keep one). */
export function memoryClaims(): ClaimBook {
  let held: Record<string, string> = {};
  return claimStore(async () => ({ ...held }), (c) => { held = { ...c }; });
}
