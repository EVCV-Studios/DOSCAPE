// The purchase endpoints: verify a receipt, and read what an account owns.
// (Webhooks and notifications are in stripe.ts, apple.ts and google.ts; the rules are in ledger.ts.)

import type { Ctx } from './env';
import { HttpError, ok, readJson } from './http';
import { productById } from './catalog';
import { rateLimit, LIMITS } from './ratelimit';
import { requireSession, sessionOf } from './auth';
import { entitlementsFor, PLATFORMS, recordPurchase } from './ledger';
import { verifyAppleTransaction } from './apple';
import { verifyGooglePurchase } from './google';
import { verifyStripeSession } from './stripe';

/** GET /v1/entitlements: { owned, member, tokens, revoked } for the logged-in account. `revoked` lists what was refunded, so a device can take it back. */
export async function getEntitlements(ctx: Ctx): Promise<Response> {
  const s = await requireSession(ctx);
  return ok({ ...(await entitlementsFor(ctx, s.accountId)) });
}

/**
 * POST /v1/purchases/verify { platform, productId, transaction, accountId?, claimId? }
 *   transaction: Apple signedTransaction (JWS) | Google purchaseToken | Stripe Checkout Session id
 * -> { ok: true, grants: { owned, member, tokens }, transactionId }  or  4xx { ok: false, error }
 *
 * A purchase is verified whether or not anyone is logged in (the game keeps it on the device).
 * It is attached to an account only for a caller who is logged in (Authorization: Bearer ...)
 * as that account; `accountId` in the body is checked against the login, never trusted by itself.
 * `claimId` (optional, made up by the game) makes the hand-over of a consumable's tokens repeatable: if the reply
 * is lost, asking again with the same claimId returns the same tokens. Without it, only the first call gets them.
 */
export async function verifyPurchase(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, LIMITS.verify, ctx.ip);
  const body = await readJson(ctx.req, 32 * 1024);
  const { platform, productId, transaction, accountId, claimId } = body;
  if (typeof platform !== 'string' || !(PLATFORMS as readonly string[]).includes(platform)) throw new HttpError(400, 'bad_platform');
  if (!productById(productId)) throw new HttpError(400, 'unknown_product');
  if (typeof transaction !== 'string' || transaction.length < 1 || transaction.length > 16_000) throw new HttpError(400, 'bad_transaction');
  if (accountId !== undefined && accountId !== null && typeof accountId !== 'string') throw new HttpError(400, 'bad_account');
  if (claimId !== undefined && claimId !== null && (typeof claimId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(claimId))) throw new HttpError(400, 'bad_claim');

  const session = await sessionOf(ctx);
  if (typeof accountId === 'string' && session && session.accountId !== accountId) throw new HttpError(403, 'account_mismatch');

  const pid = productId as string;
  const verified =
    platform === 'apple' ? await verifyAppleTransaction(ctx, pid, transaction)
    : platform === 'google' ? await verifyGooglePurchase(ctx, pid, transaction)
    : await verifyStripeSession(ctx, pid, transaction);

  const res = await recordPurchase(ctx, verified, session?.accountId ?? null, { deliver: true, authoritative: platform !== 'apple', claim: typeof claimId === 'string' ? claimId : undefined });
  await verified.settle?.(); // only now that the purchase is safely recorded (Google: acknowledge it)
  return ok({ grants: res.grants, transactionId: res.transactionId, replay: res.replay, attached: res.attached });
}
