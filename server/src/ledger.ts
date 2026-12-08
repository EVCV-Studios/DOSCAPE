// The purchase ledger: the one place that records what was bought, whoever says so (a verified
// receipt, a Stripe webhook, an App Store or Google notification). Entitlements are computed from
// this table and nothing else.
//
// Rules:
//   * (platform, transaction_id) is unique, so a replayed receipt grants nothing new.
//   * A consumable's tokens are delivered to exactly ONE claim. The first claim id the server sees for a
//     purchase (from /verify, or from /claim for a signed-in account) is bound to it (delivered_at,
//     delivered_claim) and gets the tokens. Asking again with that same claim id repeats the hand-over,
//     so a lost reply costs nothing; any other claim id (or none) gets 0 and is told so (`delivery`).
//     The claim id is made up by the game, at random, and kept on the device, so holding the receipt is
//     not enough to take the tokens again. A purchase that belongs to an account is handed over only to
//     that account's login. What was bought but never delivered (a Stripe purchase the webhook recorded
//     while the buyer was away) is listed for the account by GET /v1/entitlements (`undelivered`) and
//     collected with POST /v1/purchases/claim. Tokens already delivered are never offered again.
//   * A subscription is one row whose expiry moves on. A receipt can only ever extend it; a
//     notification or the store's own API (renewal, refund, expiry) is what changes it.
//   * A refund or revocation is permanent for that transaction. Updates are written as SQL that cannot
//     un-revoke or shorten by accident (MAX, never a blind overwrite of the status), so two requests at
//     once cannot undo each other.
//   * A purchase can be attached to an account by the buyer's login. Deleting the account detaches it
//     (it holds no personal data); whoever holds the receipt can then claim it again.

import type { Ctx } from './env';
import { HttpError } from './http';
import { grantedIds, productById, releasedIds, type Plan, type Product } from './catalog';

export type Platform = 'apple' | 'google' | 'stripe';
export const PLATFORMS: readonly Platform[] = ['apple', 'google', 'stripe'];

/** What a platform says about one purchase, once its proof has been checked. */
export interface Verified {
  platform: Platform;
  /** The id that makes a purchase unique: see migrations/0001_init.sql. */
  transactionId: string;
  productId: string;
  /** Subscriptions: when access ends (ms). */
  expiresAt: number | null;
  /** Refunded or revoked. */
  revoked: boolean;
  /** A sandbox / test-mode purchase. */
  test: boolean;
  /** A second id to find it by later (Stripe: the payment intent). */
  ref?: string | null;
  /** Work to do once the purchase is safely recorded (Google: acknowledge or consume it). */
  settle?: () => Promise<void>;
  /** The account the store says it was bought for (Stripe: the Checkout Session's metadata), not yet checked to exist. */
  owner?: string | null;
}

export interface Grants {
  owned: string[];
  member: { plan: Plan; until: number } | null;
  tokens: number;
}

/** A hint pack the account bought and has not been given yet: collect it with POST /v1/purchases/claim. */
export interface Undelivered { purchaseId: number; tokens: number }

/**
 * What GET /v1/entitlements says: the grants, what the account bought but no longer has (refunded), and the hint packs it
 * paid for that no device has collected. `tokens` is the total bought, for information: only `undelivered` can be collected.
 */
export interface Entitlements extends Grants { revoked: string[]; undelivered: Undelivered[] }

/**
 * What became of a consumable's tokens in this reply:
 *   delivered          these tokens went to your claim just now
 *   repeated           your claim had them already (a repeat of a lost reply): the same tokens again
 *   already_delivered  they went to another claim (or to a call with none): you get 0
 *   account_only       the purchase belongs to an account and you are not logged in as it: you get 0
 *   none               nothing to hand over (not a hint pack, or a call that does not deliver)
 */
export type Delivery = 'none' | 'delivered' | 'repeated' | 'already_delivered' | 'account_only';

export interface Row {
  id: number; platform: string; transaction_id: string; product_id: string; kind: string;
  account_id: string | null; granted: string; tokens: number; plan: string | null;
  expires_at: number | null; status: string; delivered_at: number | null; delivered_claim: string | null; settled_at: number | null;
}

const COLUMNS = 'id, platform, transaction_id, product_id, kind, account_id, granted, tokens, plan, expires_at, status, delivered_at, delivered_claim, settled_at';

const rowById = (ctx: Pick<Ctx, 'env'>, id: number) =>
  ctx.env.LOCKNET_DB.prepare(`SELECT ${COLUMNS} FROM purchases WHERE id = ?`).bind(id).first<Row>();

export const getPurchase = (ctx: Pick<Ctx, 'env'>, platform: Platform, transactionId: string) =>
  ctx.env.LOCKNET_DB.prepare(`SELECT ${COLUMNS} FROM purchases WHERE platform = ? AND transaction_id = ?`)
    .bind(platform, transactionId).first<Row>();

export type Key = { transactionId: string } | { ref: string };

const find = (ctx: Pick<Ctx, 'env'>, platform: Platform, key: Key) =>
  'transactionId' in key
    ? getPurchase(ctx, platform, key.transactionId)
    : ctx.env.LOCKNET_DB.prepare(`SELECT ${COLUMNS} FROM purchases WHERE platform = ? AND ref = ? ORDER BY id LIMIT 1`).bind(platform, key.ref).first<Row>();

export interface RecordOptions {
  /** Hand the consumable's tokens to the caller (true for /verify, false for webhooks and notifications). */
  deliver: boolean;
  /** The platform's word is final, even if it shortens a subscription (Google's API, Stripe subscription data). */
  authoritative?: boolean;
  /** The caller's own id for this hand-over: asking again with it repeats the tokens (the reply may have been lost). */
  claim?: string;
  /**
   * The account a NEW purchase is filed under, when the store itself says who bought it (Stripe: the Checkout Session's account).
   * Left out, a new purchase is filed under the caller. Either way the answer is for the caller: someone else's is `receipt_claimed`.
   */
  owner?: string | null;
}

export interface Recorded {
  transactionId: string;
  grants: Grants;
  /** The transaction was already known. */
  replay: boolean;
  /** It belongs to the caller's account now. */
  attached: boolean;
  delivery: Delivery;
}

async function insertRow(ctx: Pick<Ctx, 'env'>, v: Verified, product: Product, accountId: string | null, now: number): Promise<void> {
  await ctx.env.LOCKNET_DB.prepare(
    `INSERT INTO purchases (platform, transaction_id, product_id, kind, account_id, granted, tokens, plan, expires_at, status, ref, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12) ON CONFLICT (platform, transaction_id) DO NOTHING`,
  ).bind(
    v.platform, v.transactionId, product.id, product.kind, accountId,
    JSON.stringify(grantedIds(product, releasedIds(ctx.env))), product.tokens ?? 0, product.plan ?? null,
    product.kind === 'subscription' ? v.expiresAt : null, v.revoked ? 'revoked' : 'active', v.ref ?? null, now,
  ).run();
}

/**
 * Change an existing row in ways that cannot be undone by a request running at the same moment:
 * a revocation sets 'revoked' (nothing ever sets 'active' again), and a verified expiry only ever moves
 * forward unless the platform's word is final.
 */
async function patchRow(
  ctx: Pick<Ctx, 'env' | 'deps'>, id: number, change: { expiresAt?: number | null; revoked?: boolean; authoritative?: boolean; productId?: string },
): Promise<void> {
  const db = ctx.env.LOCKNET_DB;
  const now = ctx.deps.now();
  const steps: D1PreparedStatement[] = [];
  if (change.expiresAt !== undefined && change.expiresAt !== null) {
    steps.push(change.authoritative
      ? db.prepare(`UPDATE purchases SET expires_at = ?1, updated_at = ?2 WHERE id = ?3 AND kind = 'subscription'`).bind(change.expiresAt, now, id)
      : db.prepare(`UPDATE purchases SET expires_at = MAX(COALESCE(expires_at, 0), ?1), updated_at = ?2 WHERE id = ?3 AND kind = 'subscription'`).bind(change.expiresAt, now, id));
  }
  const product = productById(change.productId);
  if (product?.kind === 'subscription') {
    steps.push(db.prepare(`UPDATE purchases SET product_id = ?1, plan = ?2, updated_at = ?3 WHERE id = ?4 AND kind = 'subscription'`).bind(product.id, product.plan ?? null, now, id));
  }
  if (change.revoked) {
    steps.push(db.prepare(
      `UPDATE purchases SET status = 'revoked', updated_at = ?1,
         expires_at = CASE WHEN kind = 'subscription' THEN MIN(COALESCE(expires_at, ?1), ?1) ELSE expires_at END WHERE id = ?2`,
    ).bind(now, id));
  }
  if (steps.length) await db.batch(steps);
}

/** Record a verified purchase (or bring an existing one up to date) and say what it grants. */
export async function recordPurchase(ctx: Ctx, v: Verified, accountId: string | null, opts: RecordOptions): Promise<Recorded> {
  const product = productById(v.productId);
  if (!product) throw new HttpError(400, 'unknown_product');
  if (v.test && ctx.env.ACCEPT_TEST_PURCHASES !== 'true') throw new HttpError(400, 'test_purchase_not_accepted');
  const db = ctx.env.LOCKNET_DB;
  const now = ctx.deps.now();

  let row = await getPurchase(ctx, v.platform, v.transactionId);
  const replay = !!row;
  if (!row) {
    await insertRow(ctx, v, product, opts.owner !== undefined ? opts.owner : accountId, now);
    // Read it back: if two requests raced, this is whichever one won.
    row = await getPurchase(ctx, v.platform, v.transactionId);
    if (!row) throw new HttpError(500, 'internal');
  }
  // One transaction, one product. (A subscription may change plan: then both are subscriptions.)
  if (row.product_id !== product.id && !(row.kind === 'subscription' && product.kind === 'subscription')) throw new HttpError(409, 'product_mismatch');

  // Bring an existing purchase up to date.
  if (replay) {
    await patchRow(ctx, row.id, { expiresAt: v.expiresAt, revoked: v.revoked, authoritative: opts.authoritative });
    row = (await getPurchase(ctx, v.platform, v.transactionId)) ?? row;
  }

  // A refund that came before this purchase was recorded (see revokeByRef): born revoked.
  if (v.ref && row.status === 'active' && (await refundedBefore(ctx, v.platform, v.ref))) {
    await patchRow(ctx, row.id, { revoked: true });
    row = (await getPurchase(ctx, v.platform, v.transactionId)) ?? row;
  }

  return await answerFor(ctx, row, accountId, opts, replay);
}

/**
 * What a recorded purchase is worth to this caller: attach it to their account, refuse it if it is revoked or someone
 * else's, and hand over a consumable's tokens (see handOver).
 */
async function answerFor(ctx: Ctx, start: Row, accountId: string | null, opts: RecordOptions, replay: boolean): Promise<Recorded> {
  let row = start;
  if (accountId && row.account_id === null) {
    await ctx.env.LOCKNET_DB.prepare('UPDATE purchases SET account_id = ?, updated_at = ? WHERE id = ? AND account_id IS NULL').bind(accountId, ctx.deps.now(), row.id).run();
    row = (await rowById(ctx, row.id)) ?? row;
  }
  if (accountId && row.account_id !== accountId) throw new HttpError(409, 'receipt_claimed');
  if (row.status !== 'active') throw new HttpError(403, 'purchase_revoked');

  const hand = opts.deliver ? await handOver(ctx, row, accountId, opts.claim) : { tokens: 0, delivery: 'none' as Delivery };
  const now = ctx.deps.now();
  const member = row.kind === 'subscription' && row.expires_at !== null && row.expires_at > now
    ? { plan: (row.plan === 'yearly' ? 'yearly' : 'monthly') as Plan, until: row.expires_at }
    : null;
  return {
    transactionId: row.transaction_id,
    grants: { owned: JSON.parse(row.granted) as string[], member, tokens: hand.tokens },
    replay,
    attached: accountId !== null && row.account_id === accountId,
    delivery: hand.delivery,
  };
}

/**
 * A hint pack we already have on record, answered from the ledger alone (null if the purchase is not one we recorded, or not a hint pack).
 * Google CONSUMES a hint pack before the reply goes out, after which it may no longer answer for the token: a player whose reply was lost
 * and who asks again with the same claim must still reach the claim recorded here, so the ledger is read before the store is asked anything.
 * The same rules as any other answer apply: a revoked purchase is refused, someone else's is `receipt_claimed`, the wrong product is `product_mismatch`.
 * (Subscriptions and one-off products are not served this way: a fresh look at the store also refreshes their expiry and refund state.)
 */
export async function recordedConsumable(
  ctx: Ctx, platform: Platform, transactionId: string, productId: string, accountId: string | null, opts: RecordOptions,
): Promise<(Recorded & { settled: boolean }) | null> {
  const row = await getPurchase(ctx, platform, transactionId);
  if (!row || row.kind !== 'consumable') return null;
  if (row.product_id !== productId) throw new HttpError(409, 'product_mismatch');
  return { ...(await answerFor(ctx, row, accountId, opts, true)), settled: row.settled_at !== null };
}

/**
 * Deliver a consumable's tokens to exactly one claim: the first to ask binds the purchase to its claim id
 * (one UPDATE that only the first caller can win, so two requests at the same moment cannot both be paid).
 * The same claim asking again gets the same tokens (its reply may have been lost); anyone else gets 0.
 * A purchase that belongs to an account is handed over only to that account's login.
 */
async function handOver(ctx: Ctx, row: Row, accountId: string | null, claim: string | undefined): Promise<{ tokens: number; delivery: Delivery }> {
  if (row.kind !== 'consumable' || row.tokens <= 0) return { tokens: 0, delivery: 'none' };
  if (row.account_id !== null && row.account_id !== accountId) return { tokens: 0, delivery: 'account_only' };
  let now = row;
  if (now.delivered_at === null) {
    const r = await ctx.env.LOCKNET_DB.prepare(
      'UPDATE purchases SET delivered_at = ?1, delivered_claim = ?2 WHERE id = ?3 AND delivered_at IS NULL AND (account_id IS NULL OR account_id = ?4)',
    ).bind(ctx.deps.now(), claim ?? null, row.id, accountId).run();
    if (r.meta.changes === 1) return { tokens: row.tokens, delivery: 'delivered' };
    now = (await rowById(ctx, row.id)) ?? row; // someone was first (or it was attached to another account meanwhile)
    if (now.delivered_at === null) return { tokens: 0, delivery: 'account_only' };
  }
  return claim !== undefined && now.delivered_claim === claim
    ? { tokens: now.tokens, delivery: 'repeated' }
    : { tokens: 0, delivery: 'already_delivered' };
}

/**
 * POST /v1/purchases/claim: a signed-in account collects a hint pack it bought and never received (the same rule as
 * /verify: the first claim id binds it, the same claim id again repeats it, any other gets 0).
 * A purchase that is not the account's is "unknown", the same answer as one that does not exist.
 */
export async function claimPurchase(ctx: Ctx, accountId: string, purchaseId: number, claim: string): Promise<{ productId: string; tokens: number; delivery: Delivery }> {
  const row = await rowById(ctx, purchaseId);
  if (!row || row.account_id !== accountId) throw new HttpError(404, 'unknown_purchase');
  if (row.kind !== 'consumable') throw new HttpError(400, 'not_consumable');
  if (row.status !== 'active') throw new HttpError(403, 'purchase_revoked');
  return { productId: row.product_id, ...(await handOver(ctx, row, accountId, claim)) };
}

/**
 * A notification about a purchase we know (renewal, refund, expiry, ...), found by its transaction id or
 * by `ref`. Returns whether it was known. A revocation for a purchase we have not seen is the caller's to
 * keep (see `tombstone`).
 */
export async function updatePurchase(
  ctx: Pick<Ctx, 'env' | 'deps'>, platform: Platform, key: string | Key,
  change: { expiresAt?: number | null; revoked?: boolean; authoritative?: boolean; productId?: string },
): Promise<boolean> {
  const row = await find(ctx, platform, typeof key === 'string' ? { transactionId: key } : key);
  if (!row) return false;
  await patchRow(ctx, row.id, change);
  return true;
}

const refundedBefore = async (ctx: Pick<Ctx, 'env'>, platform: Platform, ref: string): Promise<boolean> =>
  !!(await ctx.env.LOCKNET_DB.prepare('SELECT 1 AS x FROM refund_tombstones WHERE platform = ? AND ref = ?').bind(platform, ref).first());

/**
 * A refund or dispute, found by the payment reference (Stripe: the payment intent). The purchase is revoked if we
 * know it; and the refund is ALWAYS remembered, because the purchase may be recorded afterwards (Stripe sends
 * charge.refunded and checkout.session.completed independently, in either order): recordPurchase finds the
 * reference here and records that purchase as revoked, so a refund that came first is not forgotten.
 * The order matters for two requests at the same moment: the refund is written down BEFORE the purchase is
 * looked for, and recordPurchase writes the purchase BEFORE it looks here, so at least one of them sees the other.
 */
export async function revokeByRef(ctx: Pick<Ctx, 'env' | 'deps'>, platform: Platform, ref: string): Promise<boolean> {
  await ctx.env.LOCKNET_DB.prepare('INSERT INTO refund_tombstones (platform, ref, created_at) VALUES (?, ?, ?) ON CONFLICT (platform, ref) DO NOTHING')
    .bind(platform, ref, ctx.deps.now()).run();
  return updatePurchase(ctx, platform, { ref }, { revoked: true });
}

/**
 * Remember a refund for a purchase we never saw (its notification came before the player's own check),
 * so the receipt cannot be used afterwards.
 */
export async function tombstone(ctx: Ctx, v: Verified): Promise<void> {
  const product = productById(v.productId);
  if (product) await insertRow(ctx, { ...v, revoked: true }, product, null, ctx.deps.now());
}

/** What an account owns: from its purchases only. `tokens` is the total bought (the server does not see them being spent); `undelivered` is what can still be collected. */
export async function entitlementsFor(ctx: Ctx, accountId: string): Promise<Entitlements> {
  const now = ctx.deps.now();
  const { results } = await ctx.env.LOCKNET_DB.prepare(
    `SELECT id, kind, granted, tokens, plan, expires_at, status, delivered_at FROM purchases WHERE account_id = ? ORDER BY id`,
  ).bind(accountId).all<{ id: number; kind: string; granted: string; tokens: number; plan: string | null; expires_at: number | null; status: string; delivered_at: number | null }>();
  const owned = new Set<string>();
  const gone = new Set<string>();
  const undelivered: Undelivered[] = [];
  let tokens = 0;
  let member: Grants['member'] = null;
  for (const r of results) {
    if (r.status !== 'active') {
      if (r.kind === 'non_consumable') for (const id of JSON.parse(r.granted) as string[]) gone.add(id);
      continue;
    }
    if (r.kind === 'subscription') {
      if (r.expires_at !== null && r.expires_at > now && (!member || r.expires_at > member.until)) {
        member = { plan: r.plan === 'yearly' ? 'yearly' : 'monthly', until: r.expires_at };
      }
    } else if (r.kind === 'consumable') {
      tokens += r.tokens;
      if (r.delivered_at === null && r.tokens > 0) undelivered.push({ purchaseId: r.id, tokens: r.tokens });
    } else for (const id of JSON.parse(r.granted) as string[]) owned.add(id);
  }
  // Refunded, and not owned through another purchase (the Box Set refunded but the disk bought on its own stays).
  return { owned: [...owned].sort(), member, tokens, revoked: [...gone].filter((id) => !owned.has(id)).sort(), undelivered };
}
