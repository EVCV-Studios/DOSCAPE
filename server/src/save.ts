// Cloud save: GET and PUT /v1/save.
//
// One row per account: the profile, the story run and the daily run, with a revision number that
// goes up by one on every accepted upload. A PUT that names an old revision is refused with 409
// and the server's copy, so the game can ask the player which one to keep.
//
// The server never trusts what an uploaded profile says it owns. owned, member and paid hint tokens
// are cut out before anything is stored; what the account owns comes only from the purchases table.

import type { Ctx } from './env';
import { HttpError, isPlainObject, ok, readJson } from './http';
import { rateLimit, LIMITS } from './ratelimit';
import { requireSession } from './auth';

/** The most a save request may weigh. */
export const MAX_SAVE_BYTES = 64 * 1024;

/**
 * A profile that is safe to keep: entitlement fields removed. Returns null if it is not a profile
 * (an object with v: 1). Everything else in the profile is kept as it came.
 */
export function sanitizeProfile(raw: unknown): Record<string, unknown> | null {
  if (!isPlainObject(raw) || raw.v !== 1) return null;
  const { owned: _owned, member: _member, tokens, ...rest } = raw;
  void _owned; void _member;
  // Of the token wallet only the free daily tokens are kept; `paid` is an entitlement.
  const t = isPlainObject(tokens) ? tokens : {};
  const free = typeof t.free === 'number' && Number.isFinite(t.free) ? Math.min(3, Math.max(0, Math.floor(t.free))) : 3;
  const day = typeof t.day === 'string' ? t.day.slice(0, 10) : '';
  return { ...rest, tokens: { free, day } };
}

/** A game in progress: an object with v: 1, or nothing. */
function runOrNull(raw: unknown): Record<string, unknown> | null | undefined {
  if (raw === undefined || raw === null) return null;
  return isPlainObject(raw) && raw.v === 1 ? raw : undefined;
}

interface SaveRow { revision: number; profile: string; run: string | null; daily: string | null; updated_at: number }

const shape = (r: SaveRow) => ({
  revision: r.revision,
  profile: JSON.parse(r.profile) as unknown,
  run: r.run ? (JSON.parse(r.run) as unknown) : null,
  daily: r.daily ? (JSON.parse(r.daily) as unknown) : null,
  updatedAt: r.updated_at,
});

async function currentSave(ctx: Ctx, accountId: string) {
  const row = await ctx.env.LOCKNET_DB.prepare('SELECT revision, profile, run, daily, updated_at FROM saves WHERE account_id = ?')
    .bind(accountId).first<SaveRow>();
  return row ? shape(row) : null;
}

/** GET /v1/save: { save: { revision, profile, run, daily, updatedAt } | null } */
export async function getSave(ctx: Ctx): Promise<Response> {
  const s = await requireSession(ctx);
  return ok({ save: await currentSave(ctx, s.accountId) });
}

/** PUT /v1/save { revision, profile, run?, daily? }: `revision` is the one this device last saw (0 for none). */
export async function putSave(ctx: Ctx): Promise<Response> {
  const s = await requireSession(ctx);
  await rateLimit(ctx, LIMITS.save, s.accountId);
  const body = await readJson(ctx.req, MAX_SAVE_BYTES);
  const seen = body.revision;
  if (typeof seen !== 'number' || !Number.isInteger(seen) || seen < 0 || seen > 1_000_000_000) throw new HttpError(400, 'bad_revision');
  const profile = sanitizeProfile(body.profile);
  if (!profile) throw new HttpError(400, 'bad_profile');
  const run = runOrNull(body.run);
  if (run === undefined) throw new HttpError(400, 'bad_run');
  const daily = runOrNull(body.daily);
  if (daily === undefined) throw new HttpError(400, 'bad_daily');

  const db = ctx.env.LOCKNET_DB;
  const now = ctx.deps.now();
  const text = [JSON.stringify(profile), run ? JSON.stringify(run) : null, daily ? JSON.stringify(daily) : null] as const;
  // Both statements change a row only if nobody saved in between: compare-and-set on the revision.
  const result = seen === 0
    ? await db.prepare('INSERT INTO saves (account_id, revision, profile, run, daily, updated_at) VALUES (?, 1, ?, ?, ?, ?) ON CONFLICT (account_id) DO NOTHING')
      .bind(s.accountId, text[0], text[1], text[2], now).run()
    : await db.prepare('UPDATE saves SET revision = revision + 1, profile = ?, run = ?, daily = ?, updated_at = ? WHERE account_id = ? AND revision = ?')
      .bind(text[0], text[1], text[2], now, s.accountId, seen).run();
  if (result.meta.changes !== 1) throw new HttpError(409, 'conflict', { save: await currentSave(ctx, s.accountId) });
  return ok({ revision: seen + 1, updatedAt: now });
}
