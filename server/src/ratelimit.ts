// Rate limits kept in D1: one counter row per key, in a fixed time window. One statement does the
// whole job (count, and start a new window when the old one is over), so it is safe when requests
// arrive together. Only the sensitive endpoints use it (account creation, login, uploads, scores,
// purchase checks), so it costs a few writes, not one per request. For floods in general, put a
// Cloudflare rate-limiting rule in front of the Worker (see docs/LOCKNET.md).

import type { Ctx } from './env';
import { HttpError } from './http';
import { sha256Hex } from './crypto';

export interface Limit { /** What is being limited, e.g. "login". */ name: string; max: number; windowMs: number }

/**
 * Count one use of `limit` by `who` (an IP address, an account id, ...). Throws 429 once the
 * window's allowance is spent. Returns a function that forgets the count (a good login does that).
 */
export async function rateLimit(ctx: Ctx, limit: Limit, who: string): Promise<() => Promise<void>> {
  const key = (await sha256Hex(`${limit.name}|${who}`)).slice(0, 32);
  const now = ctx.deps.now();
  const row = await ctx.env.LOCKNET_DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN window_start + ?3 <= ?2 THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN window_start + ?3 <= ?2 THEN ?2 ELSE window_start END
     RETURNING count, window_start`,
  ).bind(key, now, limit.windowMs).first<{ count: number; window_start: number }>();
  if (!row || row.count > limit.max) {
    const wait = Math.max(1, Math.ceil(((row?.window_start ?? now) + limit.windowMs - now) / 1000));
    throw new HttpError(429, 'rate_limited', { retryAfter: wait });
  }
  return async () => { await ctx.env.LOCKNET_DB.prepare('DELETE FROM rate_limits WHERE key = ?').bind(key).run(); };
}

export const LIMITS = {
  signupIp: { name: 'signup', max: 10, windowMs: 3_600_000 },
  loginIpHandle: { name: 'login', max: 8, windowMs: 15 * 60_000 },
  loginIp: { name: 'login-ip', max: 40, windowMs: 15 * 60_000 },
  save: { name: 'save', max: 60, windowMs: 3_600_000 },
  score: { name: 'score', max: 30, windowMs: 3_600_000 },
  verify: { name: 'verify', max: 60, windowMs: 3_600_000 },
  claim: { name: 'claim', max: 60, windowMs: 3_600_000 },
  checkout: { name: 'checkout', max: 30, windowMs: 3_600_000 },
  portal: { name: 'portal', max: 20, windowMs: 3_600_000 },
} satisfies Record<string, Limit>;
