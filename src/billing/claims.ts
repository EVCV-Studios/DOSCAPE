// Claim ids for hint packs, and where they are kept. No imports: the LOCKNET tests load this file on its own.
//
// A hint pack's tokens are delivered by the LOCKNET server to exactly ONE claim id (see src/billing/verify.ts).
// The id is made at random and kept under a key for the purchase BEFORE the server is first asked: a retry after a lost
// reply then sends the same claim, and gets the same tokens again, while nobody who merely holds the receipt can compute it.

export interface ClaimBook {
  /** The claim id for this purchase key: the one stored earlier, or a new random one, stored before it is returned. */
  claimFor(key: string): Promise<string>;
  /** Forget a claim: the purchase is delivered for good (its receipt is written). */
  dropClaim(key: string): Promise<void>;
  /** Every claim still held, by key: deliveries that may need asking for again. */
  claims(): Promise<Record<string, string>>;
}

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
    claims: () => exclusive(async () => ({ ...(await load()) })),
    claimFor: (key) => exclusive(async () => {
      const all = await load();
      const held = all[key];
      if (typeof held === 'string' && held) return held;
      const id = newClaimId();
      await save({ ...all, [key]: id });
      return id;
    }),
    dropClaim: (key) => exclusive(async () => {
      const all = await load();
      if (key in all) { delete all[key]; await save(all); }
    }),
  };
}

/** A ClaimBook that lives in memory (tests, and a ledger with nowhere to keep one). */
export function memoryClaims(): ClaimBook {
  let held: Record<string, string> = {};
  return claimStore(async () => ({ ...held }), (c) => { held = { ...c }; });
}
