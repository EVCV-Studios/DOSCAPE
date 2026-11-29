// The daily streak: how many days in a row the player has finished the DAILY DISK.
//
// All dates are UTC calendar days written "YYYY-MM-DD", so the day changes at the same
// moment for every player, wherever they are. No clock but the one passed in is read here.
//
// Rules:
//   - Finishing the daily on the day after the last one adds a day to the streak.
//   - Missing exactly one day breaks the streak, unless a STREAK FREEZE is held: it is used
//     automatically to cover that single missed day (the missed day itself does not count).
//   - Missing two or more days always starts again at 1 (freezes are kept).
//   - A freeze is earned every 7th day of a streak. At most two are held.
//   - Playing the daily again on the same day changes nothing.

export const FREEZE_EVERY = 7;
export const MAX_FREEZES = 2;

export interface Streak {
  /** The run of days as of the last daily finished. */
  current: number;
  /** The longest run ever. */
  best: number;
  /** The UTC date ("YYYY-MM-DD") of the last daily finished, or "" for none yet. */
  last: string;
  /** Streak freezes held (0 to MAX_FREEZES). */
  freezes: number;
}

export const newStreak = (): Streak => ({ current: 0, best: 0, last: '', freezes: 0 });

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** Whole days since 1970-01-01 for a "YYYY-MM-DD" date, or NaN if it is not a real date. */
function dayCount(date: string): number {
  const m = DATE.exec(date);
  if (!m) return NaN;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const back = new Date(t);
  // Reject 2026-02-30 and friends (JavaScript would roll them over to March).
  if (back.getUTCFullYear() !== Number(m[1]) || back.getUTCMonth() !== Number(m[2]) - 1 || back.getUTCDate() !== Number(m[3])) return NaN;
  return Math.round(t / DAY_MS);
}

export const isDate = (s: unknown): s is string => typeof s === 'string' && Number.isFinite(dayCount(s));

/** The UTC calendar date of a time (milliseconds since 1970), as "YYYY-MM-DD". */
export const utcDate = (now: number): string => new Date(now).toISOString().slice(0, 10);

/** The date `days` after (or before, if negative) a date. */
export const addDays = (date: string, days: number): string => utcDate((dayCount(date) + days) * DAY_MS);

/** How many days `to` is after `from` (negative if before). */
export const daysBetween = (from: string, to: string): number => dayCount(to) - dayCount(from);

/** Make any value into a streak that is safe to use: damaged or missing fields get defaults. */
export function fixStreak(x: unknown): Streak {
  const base = newStreak();
  if (typeof x !== 'object' || x === null) return base;
  const o = x as Partial<Record<keyof Streak, unknown>>;
  const whole = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? Math.min(v, max) : 0);
  const current = whole(o.current, 1_000_000);
  return {
    current,
    best: Math.max(whole(o.best, 1_000_000), current),
    last: isDate(o.last) ? o.last : '',
    freezes: whole(o.freezes, MAX_FREEZES),
  };
}

export interface StreakChange {
  streak: Streak;
  /** False when this date was already counted (so nothing changed). */
  counted: boolean;
  /** A freeze was spent to cover one missed day. */
  usedFreeze: boolean;
  /** A freeze was earned by reaching a multiple of 7 days. */
  earnedFreeze: boolean;
}

/** The player finished the daily of `today`. Returns the new streak (the old one is not changed). */
export function recordDay(before: Streak, today: string): StreakChange {
  const st = fixStreak(before);
  const none = { streak: st, counted: false, usedFreeze: false, earnedFreeze: false };
  if (!isDate(today)) return none;
  const gap = st.last ? daysBetween(st.last, today) : Infinity;
  if (gap <= 0) return none; // the same day again, or a clock that went backwards

  let current = 1;
  let usedFreeze = false;
  let freezes = st.freezes;
  if (gap === 1) current = st.current + 1;
  else if (gap === 2 && freezes > 0 && st.current > 0) { current = st.current + 1; freezes--; usedFreeze = true; }

  const earnedFreeze = current > 1 && current > st.current && current % FREEZE_EVERY === 0 && freezes < MAX_FREEZES;
  if (earnedFreeze) freezes++;
  return {
    streak: { current, best: Math.max(st.best, current), last: today, freezes },
    counted: true, usedFreeze, earnedFreeze,
  };
}

/**
 * The streak to show on `today`, which may be a day on which the daily has not been played yet.
 * It is still alive if the last daily was today or yesterday, or the day before with a freeze to
 * cover it; otherwise it has run out and shows 0.
 */
export function streakOn(st: Streak, today: string): number {
  const s = fixStreak(st);
  if (!s.last || !isDate(today)) return 0;
  const gap = daysBetween(s.last, today);
  if (gap <= 1) return s.current; // (a clock that went backwards keeps it too)
  if (gap === 2 && s.freezes > 0) return s.current;
  return 0;
}

/** What the profile keeps of the latest daily that was scored. */
export interface DailyResult { day: number; timeMs: number; moves: number; hints: number; blocks: number }

/** A damaged or missing daily result becomes null (none yet). */
export function fixDailyResult(x: unknown): DailyResult | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  const whole = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);
  const day = whole(o.day), timeMs = whole(o.timeMs), moves = whole(o.moves), hints = whole(o.hints), blocks = whole(o.blocks);
  if (!day || timeMs === null || moves === null || hints === null || blocks === null || blocks < 1 || blocks > 4) return null;
  return { day, timeMs, moves, hints, blocks };
}
