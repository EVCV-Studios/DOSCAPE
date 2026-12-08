// The launch date: day #1 of everything that is numbered by day, the DAILY DISK (src/daily.ts)
// and the daily mail (src/engine/mail.ts). One setting, so DAILY #n and MAIL #n are the same day.
//
// Set VITE_DAILY_EPOCH=YYYY-MM-DD at build time to start the numbering on launch day; otherwise it
// is the built-in date below.
//
// NEVER CHANGE IT AFTER RELEASE: every stored daily result and daily mail record (d<day>) is a day
// number counted from it.
//
// No imports: the build config (vite.config.ts) loads the mail code, and with it this file, in Node.

/** The built-in day #1, used when VITE_DAILY_EPOCH is not set or not a real date. */
export const DEFAULT_EPOCH = '2026-07-01';

/** A build-time epoch ("YYYY-MM-DD", a real date), or the fallback when it is missing or not valid. */
export function resolveEpoch(raw: unknown, fallback = DEFAULT_EPOCH): string {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return fallback;
  const d = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw ? fallback : raw; // rejects 2026-02-30 and the like
}

// import.meta.env exists in Vite and Vitest, not when Node loads this for the build config.
const env = (import.meta as { env?: Record<string, unknown> }).env;

/** Day #1 for the daily disk and the daily mail. */
export const LAUNCH_EPOCH = resolveEpoch(env?.VITE_DAILY_EPOCH);
