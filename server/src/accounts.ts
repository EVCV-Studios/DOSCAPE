// Accounts and sessions: sign up, log in, log out, delete everything.

import type { Ctx } from './env';
import { HttpError, ok, readJson } from './http';
import { dummyHash, hashPassword, newId, verifyPassword } from './crypto';
import { isBlockedHandle, normaliseHandle, validPassword, PASSWORD_MAX } from './validate';
import { rateLimit, LIMITS } from './ratelimit';
import { requireSession, startSession } from './auth';
import { activeStripeSubscriptions } from './ledger';

/** A subscription whose recorded end is older than this is taken as ended even if Stripe's "deleted" event never reached us. */
const STALE_SUBSCRIPTION_MS = 40 * 86_400_000;

/** POST /v1/accounts { handle, password } */
export async function createAccount(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, LIMITS.signupIp, ctx.ip);
  const body = await readJson(ctx.req);
  const handle = normaliseHandle(body.handle);
  if (!handle) throw new HttpError(400, 'bad_handle');
  if (!validPassword(body.password)) throw new HttpError(400, 'bad_password');
  if (isBlockedHandle(handle)) throw new HttpError(400, 'handle_not_allowed');

  const db = ctx.env.LOCKNET_DB;
  if (await db.prepare('SELECT 1 AS x FROM accounts WHERE handle = ?').bind(handle).first()) throw new HttpError(409, 'handle_taken');

  const id = newId();
  try {
    await db.prepare('INSERT INTO accounts (id, handle, pw_hash, created_at) VALUES (?, ?, ?, ?)')
      .bind(id, handle, await hashPassword(body.password), ctx.deps.now()).run();
  } catch (e) {
    // Two sign-ups for the same handle at the same moment: the database lets only one through.
    if (/UNIQUE/i.test(String((e as Error).message))) throw new HttpError(409, 'handle_taken');
    throw e;
  }
  const { token, expiresAt } = await startSession(ctx, id);
  return ok({ accountId: id, handle, token, expiresAt }, 201);
}

/** POST /v1/sessions { handle, password }: log in. */
export async function login(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, LIMITS.loginIp, ctx.ip);
  const body = await readJson(ctx.req);
  const handle = normaliseHandle(body.handle);
  const password = typeof body.password === 'string' && body.password.length <= PASSWORD_MAX ? body.password : null;
  if (!handle || password === null) throw new HttpError(401, 'bad_credentials');

  // Only this handle, from this address: a wrong guess counts, a right one forgives the count.
  const forgive = await rateLimit(ctx, LIMITS.loginIpHandle, `${ctx.ip}|${handle}`);
  const db = ctx.env.LOCKNET_DB;
  const row = await db.prepare('SELECT id, pw_hash FROM accounts WHERE handle = ?').bind(handle).first<{ id: string; pw_hash: string }>();
  // An unknown handle is checked against a dummy hash, so it takes as long as a wrong password.
  const good = await verifyPassword(password, row ? row.pw_hash : await dummyHash());
  if (!row || !good) throw new HttpError(401, 'bad_credentials');
  await forgive();
  const { token, expiresAt } = await startSession(ctx, row.id);
  return ok({ accountId: row.id, handle, token, expiresAt });
}

/** DELETE /v1/sessions: log out this device. */
export async function logout(ctx: Ctx): Promise<Response> {
  const s = await requireSession(ctx);
  await ctx.env.LOCKNET_DB.prepare('DELETE FROM sessions WHERE id = ?').bind(s.sessionId).run();
  return ok();
}

/**
 * DELETE /v1/accounts/me: erase the account and everything it owns (UK GDPR). Purchase records keep
 * only their transaction ids (no personal data) and lose the link to the account.
 * Refused with 409 `active_subscription` while the account holds a web membership Stripe may still be billing: deleting would cut
 * the account off from it (no way to open the customer portal) and the card would go on being charged. Cancel it first (Manage membership).
 */
export async function deleteAccount(ctx: Ctx): Promise<Response> {
  const s = await requireSession(ctx);
  const db = ctx.env.LOCKNET_DB;
  if ((await activeStripeSubscriptions(ctx, s.accountId, { endedBefore: ctx.deps.now() - STALE_SUBSCRIPTION_MS })).length) {
    throw new HttpError(409, 'active_subscription');
  }
  await db.batch([
    db.prepare('DELETE FROM challenge_scores WHERE account_id = ?').bind(s.accountId),
    db.prepare('DELETE FROM saves WHERE account_id = ?').bind(s.accountId),
    db.prepare('DELETE FROM sessions WHERE account_id = ?').bind(s.accountId),
    db.prepare('UPDATE purchases SET account_id = NULL, updated_at = ? WHERE account_id = ?').bind(ctx.deps.now(), s.accountId),
    db.prepare('DELETE FROM accounts WHERE id = ?').bind(s.accountId),
  ]);
  return ok({ deleted: true });
}

/** GET /v1/accounts/me: who am I (a quick way for the client to check a stored token). */
export async function whoAmI(ctx: Ctx): Promise<Response> {
  const s = await requireSession(ctx);
  return ok({ accountId: s.accountId, handle: s.handle });
}
