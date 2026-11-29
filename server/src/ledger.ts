// The purchase ledger: the one place that records what was bought, whoever says so (a verified
// receipt, a Stripe webhook, an App Store or Google notification). Entitlements are computed from
// this table and nothing else.
//
// Rules:
//   * (platform, transaction_id) is unique, so a replayed receipt grants nothing new.
//   * A consumable's tokens are handed to a client once (delivered_at); after that a replay says 0.
//     For accounts, GET /v1/entitlements reports the total bought.
//   * A subscription is one row whose expiry moves on. A receipt can only ever extend it; a
//     notification (renewal, refund, expiry) is what changes it.
//   * A refund or revocation is permanent for that transaction.

import type { Ctx } from './env';
import { HttpError } from './http';
import { grantedIds, productById, releasedIds, type Plan } from './catalog';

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
}

export interface Grants {
  owned: string[];
  member: { plan: Plan; until: number } | null;
  tokens: number;
}

interface Row {
  id: number; platform: string; transaction_id: string; product_id: string; kind: string;
  account_id: string | null; granted: string; tokens: number; plan: string | null;
  expires_at: number | null; status: string; delivered_at: number | null;
}

const COLUMNS = 'id, platform, transaction_id, product_id, kind, account_id, granted, tokens, plan, expires_at, status, delivered_at';

export const getPurchase = (ctx: Ctx, platform: Platform, transactionId: string) =>
  ctx.env.LOCKNET_DB.prepare(`SELECT ${COLUMNS} FROM purchases WHERE platform = ? AND transaction_id = ?`)
    .bind(platform, transactionId).first<Row>();

export interface RecordOptions {
  /** Hand the consumable's tokens to the caller (true for /verify, false for webhooks and notifications). */
  deliver: boolean;
  /** The platform's word is final, even if it shortens a subscription (Google's API, Stripe subscription data). */
  authoritative?: boolean;
}

export interface Recorded {
  transactionId: string;
  grants: Grants;
  /** The transaction was already known. */
  replay: boolean;
  /** It belongs to the caller's account now. */
  attached: boolean;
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
    const granted = JSON.stringify(grantedIds(product, releasedIds(ctx.env)));
    await db.prepare(
      `INSERT INTO purchases (platform, transaction_id, product_id, kind, account_id, granted, tokens, plan, expires_at, status, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11) ON CONFLICT (platform, transaction_id) DO NOTHING`,
    ).bind(
      v.platform, v.transactionId, product.id, product.kind, accountId, granted, product.tokens ?? 0, product.plan ?? null,
      product.kind === 'subscription' ? v.expiresAt : null, v.revoked ? 'revoked' : 'active', now,
    ).run();
    // Read it back: if two requests raced, this is whichever one won.
    row = await getPurchase(ctx, v.platform, v.transactionId);
    if (!row) throw new HttpError(500, 'internal');
  }
  if (row.product_id !== product.id) throw new HttpError(409, 'product_mismatch');

  // Bring an existing purchase up to date.
  if (replay) {
    let expires = row.expires_at;
    if (row.kind === 'subscription' && v.expiresAt !== null) {
      expires = opts.authoritative ? v.expiresAt : Math.max(row.expires_at ?? 0, v.expiresAt);
    }
    const status = v.revoked ? 'revoked' : row.status; // a refund cannot be undone by an old receipt
    if (expires !== row.expires_at || status !== row.status) {
      await db.prepare('UPDATE purchases SET expires_at = ?, status = ?, updated_at = ? WHERE id = ?').bind(expires, status, now, row.id).run();
      row = { ...row, expires_at: expires, status };
    }
  }

  // Attach to the account. A purchase belongs to one account for good.
  if (accountId && row.account_id === null) {
    await db.prepare('UPDATE purchases SET account_id = ?, updated_at = ? WHERE id = ? AND account_id IS NULL').bind(accountId, now, row.id).run();
    row = (await getPurchase(ctx, v.platform, v.transactionId)) ?? row;
  }
  if (accountId && row.account_id !== accountId) throw new HttpError(409, 'receipt_claimed');
  if (row.status !== 'active') throw new HttpError(403, 'purchase_revoked');

  // Consumables: the tokens go to a client once.
  let tokens = 0;
  if (opts.deliver && row.tokens > 0 && row.delivered_at === null) {
    const r = await db.prepare('UPDATE purchases SET delivered_at = ? WHERE id = ? AND delivered_at IS NULL').bind(now, row.id).run();
    if (r.meta.changes === 1) tokens = row.tokens;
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
 * A notification about a purchase we already know (renewal, refund, expiry, ...). Unknown
 * transactions are ignored: the player's own /verify call will create them. Returns whether it was known.
 */
export async function updatePurchase(
  ctx: Ctx, platform: Platform, transactionId: string,
  change: { expiresAt?: number | null; revoked?: boolean; authoritative?: boolean },
): Promise<boolean> {
  const row = await getPurchase(ctx, platform, transactionId);
  if (!row) return false;
  const now = ctx.deps.now();
  let expires = row.expires_at;
  if (row.kind === 'subscription' && change.expiresAt !== undefined && change.expiresAt !== null) {
    expires = change.authoritative ? change.expiresAt : Math.max(row.expires_at ?? 0, change.expiresAt);
  }
  const status = change.revoked ? 'revoked' : row.status;
  if (change.revoked && row.kind === 'subscription') expires = Math.min(expires ?? now, now);
  if (expires !== row.expires_at || status !== row.status) {
    await ctx.env.LOCKNET_DB.prepare('UPDATE purchases SET expires_at = ?, status = ?, updated_at = ? WHERE id = ?').bind(expires, status, now, row.id).run();
  }
  return true;
}

/** What an account owns: from its purchases only. `tokens` is the total bought (the server does not see them being spent). */
export async function entitlementsFor(ctx: Ctx, accountId: string): Promise<Grants> {
  const now = ctx.deps.now();
  const { results } = await ctx.env.LOCKNET_DB.prepare(
    `SELECT kind, granted, tokens, plan, expires_at FROM purchases WHERE account_id = ? AND status = 'active'`,
  ).bind(accountId).all<{ kind: string; granted: string; tokens: number; plan: string | null; expires_at: number | null }>();
  const owned = new Set<string>();
  let tokens = 0;
  let member: Grants['member'] = null;
  for (const r of results) {
    if (r.kind === 'subscription') {
      if (r.expires_at !== null && r.expires_at > now && (!member || r.expires_at > member.until)) {
        member = { plan: r.plan === 'yearly' ? 'yearly' : 'monthly', until: r.expires_at };
      }
    } else if (r.kind === 'consumable') tokens += r.tokens;
    else for (const id of JSON.parse(r.granted) as string[]) owned.add(id);
  }
  return { owned: [...owned].sort(), member, tokens };
}
