// Sessions: random 32-byte tokens, stored only as a SHA-256, valid for 90 days.

import type { Ctx } from './env';
import { HttpError } from './http';
import { newId, newToken, sha256Hex } from './crypto';

export const SESSION_DAYS = 90;
export const SESSION_MS = SESSION_DAYS * 86_400_000;
/** A player keeps at most this many logins (devices) at once; the oldest are logged out. */
const MAX_SESSIONS = 10;

export interface Session { accountId: string; handle: string; sessionId: string }

/** The token from "Authorization: Bearer ...", or null. */
export function bearerToken(req: Request): string | null {
  const h = req.headers.get('Authorization');
  const m = h ? /^Bearer ([A-Za-z0-9_-]{20,128})$/.exec(h) : null;
  return m ? m[1] : null;
}

/** Who is calling, or null (no token, an unknown one, or one that has expired). */
export async function sessionOf(ctx: Ctx): Promise<Session | null> {
  const token = bearerToken(ctx.req);
  if (!token) return null;
  const row = await ctx.env.LOCKNET_DB.prepare(
    `SELECT s.id AS session_id, a.id AS account_id, a.handle AS handle
       FROM sessions s JOIN accounts a ON a.id = s.account_id
      WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).bind(await sha256Hex(token), ctx.deps.now()).first<{ session_id: string; account_id: string; handle: string }>();
  return row ? { accountId: row.account_id, handle: row.handle, sessionId: row.session_id } : null;
}

/** Like sessionOf, but answers 401 when nobody is logged in. */
export async function requireSession(ctx: Ctx): Promise<Session> {
  const s = await sessionOf(ctx);
  if (!s) throw new HttpError(401, 'unauthorized');
  return s;
}

/** Start a session. Returns the token (shown once, never stored) and when it ends. */
export async function startSession(ctx: Ctx, accountId: string): Promise<{ token: string; expiresAt: number }> {
  const db = ctx.env.LOCKNET_DB;
  const now = ctx.deps.now();
  const token = newToken();
  const expiresAt = now + SESSION_MS;
  await db.batch([
    db.prepare('INSERT INTO sessions (id, account_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
      .bind(newId(), accountId, await sha256Hex(token), now, expiresAt),
    db.prepare('DELETE FROM sessions WHERE account_id = ?1 AND (expires_at <= ?2 OR id NOT IN (SELECT id FROM sessions WHERE account_id = ?1 ORDER BY created_at DESC, rowid DESC LIMIT ?3))')
      .bind(accountId, now, MAX_SESSIONS),
  ]);
  return { token, expiresAt };
}
