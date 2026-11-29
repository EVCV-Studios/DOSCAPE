// The purchase ledger: the one place that records what was bought, whoever says so (a verified
// receipt, a Stripe webhook, an App Store or Google notification). Entitlements are computed from
// this table and nothing else.
//
// Rules:
//   * (platform, transaction_id) is unique, so a replayed receipt grants nothing new.
//   * A consumable's tokens are handed to a client once (delivered_at); after that a replay says 0.
//     A client may send its own `claim` id with the check: if the reply was lost, asking again with the
//     same claim id repeats the hand-over. For accounts, GET /v1/entitlements reports the total bought.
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
}

export interface Grants {
  owned: string[];
  member: { plan: Plan; until: number } | null;
  tokens: number;
}

/** What GET /v1/entitlements says: the grants, and what the account bought but no longer has (refunded). */
export interface Entitlements extends Grants { revoked: string[] }

export interface Row {
  id: number; platform: string; transaction_id: string; product_id: string; kind: string;
  account_id: string | null; granted: string; tokens: number; plan: string | null;
  expires_at: number | null; status: string; delivered_at: number | null; delivered_claim: string | null;
}

const COLUMNS = 'id, platform, transaction_id, product_id, kind, account_id, granted, tokens, plan, expires_at, status, delivered_at, delivered_claim';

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
}

export interface Recorded {
  transactionId: string;
  grants: Grants;
  /** The transaction was already known. */
  replay: boolean;
  /** It belongs to the caller's account now. */
  attached: boolean;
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
    await insertRow(ctx, v, product, accountId, now);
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

  // Attach to the account.
  if (accountId && row.account_id === null) {
    await db.prepare('UPDATE purchases SET account_id = ?, updated_at = ? WHERE id = ? AND account_id IS NULL').bind(accountId, now, row.id).run();
    row = (await getPurchase(ctx, v.platform, v.transactionId)) ?? row;
  }
  if (accountId && row.account_id !== accountId) throw new HttpError(409, 'receipt_claimed');
  if (row.status !== 'active') throw new HttpError(403, 'purchase_revoked');

  // Consumables: the tokens go to a client once (or again, to the same claim if the reply was lost).
  let tokens = 0;
  if (opts.deliver && row.tokens > 0) {
    if (row.delivered_at === null) {
      const r = await db.prepare('UPDATE purchases SET delivered_at = ?, delivered_claim = ? WHERE id = ? AND delivered_at IS NULL')
        .bind(now, opts.claim ?? null, row.id).run();
      if (r.meta.changes === 1) tokens = row.tokens;
    } else if (opts.claim && row.delivered_claim === opts.claim) {
      tokens = row.tokens;
    }
  }
  const member = row.kind === 'subscription' && row.expires_at !== null && row.expires_at > now
    ? { plan: (row.plan === 'yearly' ? 'yearly' : 'monthly') as Plan, until: row.expires_at }
    : null;
  return {
    transactionId: row.transaction_id,
    grants: { owned: JSON.parse(row.granted) as string[], member, tokens },
    replay,
    attached: accountId !== null && row.account_id === accountId,
  };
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

/** What an account owns: from its purchases only. `tokens` is the total bought (the server does not see them being spent). */
export async function entitlementsFor(ctx: Ctx, accountId: string): Promise<Entitlements> {
  const now = ctx.deps.now();
  const { results } = await ctx.env.LOCKNET_DB.prepare(
    `SELECT kind, granted, tokens, plan, expires_at, status FROM purchases WHERE account_id = ?`,
  ).bind(accountId).all<{ kind: string; granted: string; tokens: number; plan: string | null; expires_at: number | null; status: string }>();
  const owned = new Set<string>();
  const gone = new Set<string>();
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
    } else if (r.kind === 'consumable') tokens += r.tokens;
    else for (const id of JSON.parse(r.granted) as string[]) owned.add(id);
  }
  // Refunded, and not owned through another purchase (the Box Set refunded but the disk bought on its own stays).
  return { owned: [...owned].sort(), member, tokens, revoked: [...gone].filter((id) => !owned.has(id)).sort() };
}
