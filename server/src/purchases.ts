// The purchase endpoints: verify a receipt, and read what an account owns.
// (Webhooks and notifications are in stripe.ts, apple.ts and google.ts; the rules are in ledger.ts.)

import { proofFor } from './proofs';
import type { Ctx } from './env';
import { HttpError, ok, readJson } from './http';
import { productById } from './catalog';
import { rateLimit, LIMITS } from './ratelimit';
import { requireSession, sessionOf } from './auth';
import { claimPurchase, entitlementsFor, PLATFORMS, recordedConsumable, recordPurchase } from './ledger';
import { verifyAppleTransaction } from './apple';
import { retrySettle, verifyGooglePurchase } from './google';
import { knownAccount, verifyStripeSession } from './stripe';

/** A claim id: made up by the game (random, 32 hex characters), 8 to 64 of these characters. */
const CLAIM_RE = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * GET /v1/entitlements: { owned, member, tokens, revoked, undelivered } for the logged-in account.
 * `revoked` lists what was refunded, so a device can take it back. `undelivered` lists the hint packs it paid for
 * that nobody has collected: [{ purchaseId, tokens }], to be collected with POST /v1/purchases/claim.
 * `tokens` is the total ever bought, for information only: a device must never add it to its own wallet.
 */
export async function getEntitlements(ctx: Ctx): Promise<Response> {
  const s = await requireSession(ctx);
  const ent = await entitlementsFor(ctx, s.accountId);
  return ok({ ...ent, ...await proofFor(ctx, null, s.accountId, ent) });
}

/**
 * POST /v1/purchases/verify { platform, productId, transaction, accountId?, claimId? }
 *   transaction: Apple signedTransaction (JWS) | Google purchaseToken | Stripe Checkout Session id
 * -> { ok: true, grants: { owned, member, tokens }, transactionId, replay, attached, delivery }  or  4xx { ok: false, error }
 *
 * A purchase is verified whether or not anyone is logged in (the game keeps it on the device).
 * It is attached to an account only for a caller who is logged in (Authorization: Bearer ...)
 * as that account; `accountId` in the body is checked against the login, never trusted by itself.
 * `claimId` (optional; the game makes it up at random, keeps it on the device and reuses it on a retry) is what a
 * consumable's tokens are delivered to, exactly once: the first claimId the server sees for the purchase gets
 * the tokens, the same claimId asking again (a lost reply) gets them again, anyone else gets `tokens: 0` and a
 * `delivery` flag that says why (see ledger.ts, Delivery). Without a claimId only the first call gets the tokens.
 */
export async function verifyPurchase(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, LIMITS.verify, ctx.ip);
  const body = await readJson(ctx.req, 32 * 1024);
  const { platform, productId, transaction, accountId, claimId } = body;
  if (typeof platform !== 'string' || !(PLATFORMS as readonly string[]).includes(platform)) throw new HttpError(400, 'bad_platform');
  if (!productById(productId)) throw new HttpError(400, 'unknown_product');
  if (typeof transaction !== 'string' || transaction.length < 1 || transaction.length > 16_000) throw new HttpError(400, 'bad_transaction');
  if (accountId !== undefined && accountId !== null && typeof accountId !== 'string') throw new HttpError(400, 'bad_account');
  if (claimId !== undefined && claimId !== null && (typeof claimId !== 'string' || !CLAIM_RE.test(claimId))) throw new HttpError(400, 'bad_claim');

  const session = await sessionOf(ctx);
  if (typeof accountId === 'string' && session && session.accountId !== accountId) throw new HttpError(403, 'account_mismatch');

  const pid = productId as string;
  const opts = { deliver: true, authoritative: platform !== 'apple', claim: typeof claimId === 'string' ? claimId : undefined };

  // A hint pack we have already recorded is answered from the ledger, BEFORE the store is asked anything: Google consumes the pack before
  // the reply goes out and may not answer for the token afterwards, and a player whose reply was lost asks again with the same claim.
  // (Apple's proof is checked without a call to Apple, and its transaction id is not the JWS the player sends, so there is nothing to look up first.)
  if (platform === 'google' || platform === 'stripe') {
    const known = await recordedConsumable(ctx, platform, transaction, pid, session?.accountId ?? null, opts);
    if (known) {
      const product = productById(pid);
      if (platform === 'google' && !known.settled && product) await retrySettle(ctx, product, transaction); // finish what the first check could not
      return ok({ ...await proofFor(ctx, known.purchaseId, session?.accountId ?? null, known.grants), grants: known.grants, transactionId: known.transactionId, replay: known.replay, attached: known.attached, delivery: known.delivery });
    }
  }

  const verified =
    platform === 'apple' ? await verifyAppleTransaction(ctx, pid, transaction)
    : platform === 'google' ? await verifyGooglePurchase(ctx, pid, transaction)
    : await verifyStripeSession(ctx, pid, transaction);

  // Only a provider-confirmed owner may redeem a bound native purchase, even on first use.
  if (platform !== 'stripe' && verified.owner != null) {
    if (!session) throw new HttpError(401, 'login_required');
    if (verified.owner !== session.accountId) throw new HttpError(409, 'receipt_claimed');
  }
  // Stripe says who bought it (the account named at checkout): a new record is filed under THAT account, whoever reports it first,
  // so a checkout return that beats the webhook files it exactly where the webhook would. A caller who is someone else is refused.
  const owner = platform === 'stripe' ? { owner: await knownAccount(ctx, verified.owner ?? null) } : {};
  const res = await recordPurchase(ctx, verified, session?.accountId ?? null, { ...opts, ...owner });
  await verified.settle?.(); // only now that the purchase is safely recorded (Google: acknowledge it)
  return ok({ ...await proofFor(ctx, res.purchaseId, session?.accountId ?? null, res.grants), grants: res.grants, transactionId: res.transactionId, replay: res.replay, attached: res.attached, delivery: res.delivery });
}

/**
 * POST /v1/purchases/claim { purchaseId, claimId }  (logged in)
 * -> { ok: true, purchaseId, productId, grants: { owned: [], member: null, tokens }, delivery }
 * Collect a hint pack the account bought and never received (an entry of `undelivered` in GET /v1/entitlements).
 * The same rule as /verify: the first claimId binds the purchase and gets the tokens, the same claimId again repeats them,
 * any other gets 0 with `delivery: 'already_delivered'`. 404 `unknown_purchase` for one that is not this account's.
 */
export async function claimTokens(ctx: Ctx): Promise<Response> {
  const s = await requireSession(ctx);
  await rateLimit(ctx, LIMITS.claim, s.accountId);
  const { purchaseId, claimId } = await readJson(ctx.req, 4096);
  if (typeof purchaseId !== 'number' || !Number.isSafeInteger(purchaseId) || purchaseId < 1) throw new HttpError(400, 'bad_purchase');
  if (typeof claimId !== 'string' || !CLAIM_RE.test(claimId)) throw new HttpError(400, 'bad_claim');
  const r = await claimPurchase(ctx, s.accountId, purchaseId, claimId);
  const grants = { owned: [], member: null, tokens: r.tokens };
  return ok({ purchaseId, productId: r.productId, grants, delivery: r.delivery, ...await proofFor(ctx, purchaseId, s.accountId, grants) });
}
