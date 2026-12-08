// The weekly challenge: one chapter and one seed for everybody each ISO week (UTC), a score
// the server checks by playing the transcript itself, and a top-50 leaderboard.
//
// Ranking: fewest moves, then fewest hints, then whoever posted that score first (the server's clock).
// Moves and hints come from the server's own replay of the transcript, so they cannot be faked. The
// time the player reports is their own clock: it is only bounds-checked (see MIN_MS_PER_MOVE) and
// shown, never used to rank, because nothing could stop a made-up one winning a tie.

import type { Ctx } from './env';
import { HttpError, ok, readJson } from './http';
import { requireSession } from './auth';
import { rateLimit, LIMITS } from './ratelimit';
import { hashText } from '../../src/engine/rng';
import { MAX_COMMAND_CHARS, MAX_TRANSCRIPT, replayTranscript } from './replay';

const DAY = 86_400_000;
const WEEK = 7 * DAY;
/** 1970-01-05 was a Monday. */
const FIRST_MONDAY = Date.UTC(1970, 0, 5);
/** The fastest a person can plausibly enter one command (milliseconds). A run claiming less is refused. */
export const MIN_MS_PER_MOVE = 200;
export const MAX_TIME_MS = 7 * DAY;
export const MAX_MOVES = 5000;
export const LEADERBOARD_SIZE = 50;
/** Weeks of scores kept (the daily cleanup deletes older ones). */
export const KEEP_WEEKS = 8;

const pad = (n: number) => String(n).padStart(2, '0');
const WEEK_RE = /^(\d{4})-W(\d{2})$/;

export interface Challenge { week: string; chapter: number; seed: number; startsAt: number; endsAt: number }

/** The Monday 00:00 UTC that starts the ISO week containing `ms`. */
const mondayOf = (ms: number): number => {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
};

/** ISO week label of a time: "2026-W48". The week belongs to the year of its Thursday. */
export function weekOf(ms: number): string {
  const thursday = mondayOf(ms) + 3 * DAY;
  const year = new Date(thursday).getUTCFullYear();
  return `${year}-W${pad(Math.floor((thursday - Date.UTC(year, 0, 1)) / WEEK) + 1)}`;
}

/** The Monday that starts a week label, or null if the label is not a real ISO week. */
export function weekStart(week: string): number | null {
  const m = WEEK_RE.exec(week);
  if (!m) return null;
  const jan4 = Date.UTC(Number(m[1]), 0, 4);
  const monday = mondayOf(jan4) + (Number(m[2]) - 1) * WEEK;
  return weekOf(monday) === week ? monday : null; // rejects W00, W54 and a W53 that does not exist
}

/** The challenge of a week: chapter 1 and 2 take turns, and the seed comes from the week label. */
export function challengeFor(week: string): Challenge | null {
  const start = weekStart(week);
  if (start === null) return null;
  const index = Math.round((start - FIRST_MONDAY) / WEEK);
  return {
    week,
    chapter: index % 2 === 0 ? 1 : 2,
    seed: 1 + (hashText(`doscape-weekly-${week}`) % 2_000_000_000),
    startsAt: start,
    endsAt: start + WEEK,
  };
}

export const currentChallenge = (now: number): Challenge => challengeFor(weekOf(now))!;

/** The oldest week label that is still kept. */
export const oldestKeptWeek = (now: number): string => weekOf(now - KEEP_WEEKS * WEEK);

/** GET /v1/challenge/current */
export async function getCurrent(ctx: Ctx): Promise<Response> {
  return ok({ ...currentChallenge(ctx.deps.now()) }, 200, { 'Cache-Control': 'public, max-age=60' });
}

const wholeNumber = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** POST /v1/challenge/score { week, timeMs, moves, hints, transcript } */
export async function postScore(ctx: Ctx): Promise<Response> {
  const s = await requireSession(ctx);
  await rateLimit(ctx, LIMITS.score, s.accountId);
  const body = await readJson(ctx.req, 200 * 1024); // 1500 commands of up to 120 characters
  const now = ctx.deps.now();
  const current = currentChallenge(now);

  if (body.week !== current.week) throw new HttpError(409, 'wrong_week', { week: current.week });
  const { timeMs, moves, hints, transcript } = body;
  if (!wholeNumber(moves, 1, MAX_MOVES) || !wholeNumber(hints, 0, MAX_MOVES) || hints > moves) throw new HttpError(400, 'bad_score');
  if (!wholeNumber(timeMs, 1000, MAX_TIME_MS) || timeMs < moves * MIN_MS_PER_MOVE) throw new HttpError(422, 'implausible_time');
  if (!Array.isArray(transcript) || transcript.length === 0 || transcript.length > MAX_TRANSCRIPT
    || !transcript.every((t) => typeof t === 'string' && t.length <= MAX_COMMAND_CHARS)) throw new HttpError(400, 'bad_transcript');

  // The check that matters: play it.
  const played = replayTranscript(current.chapter, current.seed, transcript as string[]);
  if (!played) throw new HttpError(400, 'bad_transcript');
  if (!played.won) throw new HttpError(422, 'not_a_win');
  if (played.moves !== moves || played.hints !== hints) throw new HttpError(422, 'transcript_mismatch');

  const db = ctx.env.LOCKNET_DB;
  // One best score per account: a new run only replaces the old one if it has fewer moves, or the same moves and fewer hints.
  const r = await db.prepare(
    `INSERT INTO challenge_scores (week, account_id, moves, hints, time_ms, submitted_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT (week, account_id) DO UPDATE SET
       moves = excluded.moves, hints = excluded.hints, time_ms = excluded.time_ms, submitted_at = excluded.submitted_at
     WHERE (excluded.moves, excluded.hints) < (challenge_scores.moves, challenge_scores.hints)`,
  ).bind(current.week, s.accountId, played.moves, played.hints, timeMs, now).run();
  const best = await db.prepare('SELECT moves, hints, time_ms, submitted_at FROM challenge_scores WHERE week = ? AND account_id = ?')
    .bind(current.week, s.accountId).first<{ moves: number; hints: number; time_ms: number; submitted_at: number }>();
  if (!best) throw new HttpError(500, 'internal');
  const ahead = await db.prepare(
    'SELECT COUNT(*) AS n FROM challenge_scores WHERE week = ?1 AND (moves, hints, submitted_at) < (?2, ?3, ?4)',
  ).bind(current.week, best.moves, best.hints, best.submitted_at).first<{ n: number }>();
  return ok({
    week: current.week,
    improved: r.meta.changes === 1,
    rank: (ahead?.n ?? 0) + 1,
    best: { moves: best.moves, hints: best.hints, timeMs: best.time_ms },
  });
}

/** GET /v1/challenge/leaderboard?week= (default: this week): the top 50. */
export async function getLeaderboard(ctx: Ctx): Promise<Response> {
  const now = ctx.deps.now();
  const asked = ctx.url.searchParams.get('week');
  const challenge = asked === null ? currentChallenge(now) : challengeFor(asked);
  if (!challenge) throw new HttpError(400, 'bad_week');
  const { results } = await ctx.env.LOCKNET_DB.prepare(
    `SELECT a.handle AS handle, s.moves AS moves, s.hints AS hints, s.time_ms AS time_ms
       FROM challenge_scores s JOIN accounts a ON a.id = s.account_id
      WHERE s.week = ? ORDER BY s.moves, s.hints, s.submitted_at LIMIT ?`,
  ).bind(challenge.week, LEADERBOARD_SIZE).all<{ handle: string; moves: number; hints: number; time_ms: number }>();
  return ok({
    week: challenge.week, chapter: challenge.chapter,
    entries: results.map((r, i) => ({ rank: i + 1, handle: r.handle, moves: r.moves, hints: r.hints, timeMs: r.time_ms })),
  }, 200, { 'Cache-Control': 'public, max-age=30' });
}
