// What the player's profile remembers about the mail: which messages were opened,
// what was solved, and the log-on streak. Pure functions over a plain object, so a
// save code carries it and tests can drive it with any dates.
//
// Two streams, one inbox:
//   story  s1 .. sN   arrives relative to the player: story day k on the k-th calendar
//                     day since their first log-on (firstDay). Missed days wait.
//   daily  d<global>  one per calendar day, from firstDay on. No backlog before it.
// Days are numbers (dayNumber in mail.ts), so this is "day 8", never "Dec 8".

import {
  goalMet, isAnswer, keyOf, parseKey, dosDate, dosTime, storyLength, storyMail, dailyMail, dailyPick,
  type Book, type Mail, type MailRef, type MailType, type WinInfo,
} from './mail.ts';
import type { ExtraFile } from './dos.ts';

/** One message's record. Written only once the player opens it. */
export interface MailDay {
  /** When it was opened (ms since 1970). 0 = never. */
  opened: number;
  solved: boolean;
  /** Wrong replies so far. */
  tries: number;
  /** When it was solved (ms since 1970). 0 = not yet. */
  solvedAt: number;
  /**
   * Daily messages only: the pool entry id this day was given, and its sender as written.
   * Written the first time the day is shown or opened, and every later read of the day
   * resolves from them, so changing the pools never rewrites a day the player has seen.
   */
  pick?: string;
  from?: string;
}

export interface MailStreak {
  /** Days running: days on which the player opened one of that day's new messages. */
  current: number;
  best: number;
  /** The last global day the player logged on that way. 0 = never. */
  lastDay: number;
  /** The missed day that the free catch-up covered last. 0 = never used. */
  lastBridge: number;
}

export interface MailState {
  /** The global day number of the player's first log-on. The story and the inbox start here. 0 until the mail is first looked at. */
  firstDay: number;
  /**
   * The highest day the clock has been trusted to read. The inbox uses max(today, seenDay), so
   * mail never disappears when the clock goes back. A reading far ahead of it is provisional
   * (see noteDay) and moves this by at most one day.
   */
  seenDay: number;
  /** A far-ahead clock reading waiting for a second, consistent one to confirm it. 0 = none. */
  pendingDay: number;
  /** Only the messages that have been opened, by key: s5, d42. */
  msgs: Record<string, MailDay>;
  streak: MailStreak;
}

export const newMail = (): MailState => ({
  firstDay: 0, seenDay: 0, pendingDay: 0, msgs: {}, streak: { current: 0, best: 0, lastDay: 0, lastBridge: 0 },
});

const num = (x: unknown, min = 0) => (typeof x === 'number' && Number.isFinite(x) && x >= min ? Math.floor(x) : min);
/** No real day number is past this (year 2570); a hand-edited save can hold anything. */
export const MAX_DAY = 200_000;
const dayNum = (x: unknown) => Math.min(MAX_DAY, num(x));
const ID = /^[a-z0-9-]{1,24}$/;

/**
 * Make whatever an old, hand-edited or imported profile holds into a valid MailState.
 * The first mail format (one list of days, before the two streams) is dropped: it was
 * never released. The streak and the first day carry over.
 */
export function fixMail(x: unknown): MailState {
  const base = newMail();
  if (!x || typeof x !== 'object' || Array.isArray(x)) return base;
  const m = x as Partial<MailState>;
  const msgs: Record<string, MailDay> = {};
  // An array (or anything that is not a plain map) holds no records.
  if (m.msgs && typeof m.msgs === 'object' && !Array.isArray(m.msgs)) {
    for (const [k, v] of Object.entries(m.msgs)) {
      if (!parseKey(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const r = v as Partial<MailDay>;
      const rec: MailDay = { opened: num(r.opened), solved: r.solved === true, tries: num(r.tries), solvedAt: num(r.solvedAt) };
      if (typeof r.pick === 'string' && ID.test(r.pick)) {
        rec.pick = r.pick;
        if (typeof r.from === 'string' && r.from.length <= 60) rec.from = r.from;
      }
      msgs[k] = rec;
    }
  }
  const s: Partial<MailStreak> = m.streak && typeof m.streak === 'object' && !Array.isArray(m.streak) ? m.streak : {};
  const current = Math.min(MAX_DAY, num(s.current));
  let firstDay = dayNum(m.firstDay);
  const seenDay = dayNum(m.seenDay);
  let lastDay = dayNum(s.lastDay);
  // The clock has never been trusted past seenDay, so neither the first day nor the last log-on can be.
  if (seenDay > 0) {
    lastDay = Math.min(lastDay, seenDay);
    firstDay = Math.min(firstDay, seenDay);
  }
  return {
    firstDay, seenDay, pendingDay: dayNum(m.pendingDay), msgs,
    streak: { current, best: Math.max(Math.min(MAX_DAY, num(s.best)), current), lastDay, lastBridge: Math.min(dayNum(s.lastBridge), lastDay) },
  };
}

/** The player's first day is the first day the mail is looked at. */
export function ensureFirstDay(m: MailState, today: number): void {
  if (!m.firstDay || m.firstDay > today) m.firstDay = today;
}

// ── The clock ────────────────────────────────────────────────────────────
/**
 * Readings up to this many days past seenDay are believed outright: one missed day (which the
 * streak can forgive) is an honest gap. Anything further ahead is provisional.
 */
export const TRUST_DAYS = 2;

/**
 * The clock reads `today`. Returns the day the inbox should use, and keeps seenDay, the highest
 * day believed so far, so that mail never disappears when the clock goes back (the inbox is
 * max(today, seenDay)).
 *
 * A reading far past seenDay (a clock set years ahead, or an honest return after a long
 * absence) is provisional. The inbox shows it, but seenDay moves by at most 1 day, no streak
 * is counted and nothing is stored for it, until a second reading a day or two later agrees
 * (it is then confirmed). So one bogus reading cannot leave the mail or the streak stuck in
 * the future when the clock comes back. A reading of the same provisional day again changes nothing.
 */
export function noteDay(m: MailState, today: number): number {
  const seen = m.seenDay;
  if (!seen || today <= seen + TRUST_DAYS) {
    m.pendingDay = 0;
    if (today > seen) m.seenDay = today;
    return m.seenDay;
  }
  if (today === m.pendingDay) return today;
  if (m.pendingDay && today > m.pendingDay && today <= m.pendingDay + TRUST_DAYS) {
    m.seenDay = today;
    m.pendingDay = 0;
    return today;
  }
  m.pendingDay = today;
  m.seenDay = seen + 1;
  return today;
}

/** The day the inbox is on right now, without changing anything (for the screensaver and other read-only uses). */
export const peekDay = (m: MailState, realToday: number) => (dayTrusted(m) ? Math.max(realToday, m.seenDay) : m.seenDay);

/** Is the latest clock reading believed? (False while a far-ahead reading waits for confirmation.) */
export const dayTrusted = (m: MailState) => m.pendingDay === 0;

/**
 * Everything the mail needs from the clock, in one call: the day to use as today (see noteDay), the
 * first day set, and every daily message in the inbox given its pool entry (so it never changes
 * afterwards). Call it whenever the inbox, the new-mail count or a message is about to be read.
 */
export function syncMail(m: MailState, book: Book, realToday: number): number {
  const day = noteDay(m, realToday);
  if (!dayTrusted(m)) return day;
  ensureFirstDay(m, day);
  if (m.streak.lastDay > m.seenDay) m.streak.lastDay = m.seenDay;
  if (m.firstDay > m.seenDay) m.firstDay = m.seenDay;
  stampInbox(m, book, day);
  return day;
}

// ── Daily messages are fixed once seen ───────────────────────────────────
/** Give a daily message its record, with the pool entry and sender the seed picks, if it has none yet. */
export function stampDaily(m: MailState, book: Book, day: number): void {
  const rec = dayOf(m, keyOf('daily', day));
  if (rec.pick) return;
  const p = dailyPick(book, day);
  if (p.pick) { rec.pick = p.pick; rec.from = p.sender; }
}

/** Stamp every daily message in the inbox on `today`. */
export function stampInbox(m: MailState, book: Book, today: number): void {
  const first = Math.min(m.firstDay || today, today);
  for (let d = first; d <= today; d++) stampDaily(m, book, d);
}

/** A message by its profile key, resolved the way this player was given it (see MailDay.pick). */
export function msgOf(m: MailState, book: Book, key: string): Mail | undefined {
  const ref = parseKey(key);
  if (!ref) return undefined;
  if (ref.stream === 'story') return storyMail(book, ref.n);
  const rec = m.msgs[key];
  return dailyMail(book, ref.n, rec?.pick ? { pick: rec.pick, sender: rec.from } : undefined);
}

// ── What has arrived ─────────────────────────────────────────────────────
/** The global day a message arrives (or arrived) for this player. */
export function arrivalDay(m: MailState, ref: MailRef, today: number): number {
  const first = Math.min(m.firstDay || today, today);
  return ref.stream === 'daily' ? ref.n : first + ref.n - 1;
}

/**
 * Everything in the inbox on `today`, newest first: the daily messages from the player's
 * first day to today, and the story days that have arrived so far. On a day when both arrive,
 * the story comes first. Nothing is ever taken away.
 */
export function inboxRefs(m: MailState, book: Book, today: number): MailRef[] {
  const first = Math.min(m.firstDay || today, today);
  const arrived = Math.min(storyLength(book), today - first + 1);
  const out: MailRef[] = [];
  for (let d = today; d >= first; d--) {
    const k = d - first + 1;
    if (k <= arrived) out.push({ stream: 'story', n: k });
    out.push({ stream: 'daily', n: d });
  }
  return out;
}

export const isOpened = (m: MailState, key: string) => !!m.msgs[key]?.opened;

export function unreadCount(m: MailState, book: Book, today: number): number {
  return inboxRefs(m, book, today).filter((r) => !isOpened(m, keyOf(r.stream, r.n))).length;
}

/** "3", or "9+" so a pile of old mail never looks like a debt. */
export const newLabel = (n: number) => (n > 9 ? '9+' : String(n));

export function newMailText(n: number): string {
  return n <= 0 ? 'No new mail.' : `${newLabel(n)} new message${n === 1 ? '' : 's'}.`;
}

/** Only puzzles count as solved: a riddle answered, a hunt found, a challenge met. A lore message is only read. */
const PUZZLES: readonly MailType[] = ['riddle', 'hunt', 'challenge'];
export const isPuzzle = (type: MailType | undefined) => !!type && PUZZLES.includes(type);

export function solvedCount(m: MailState, book: Book): number {
  return Object.entries(m.msgs).filter(([k, r]) => r.solved && isPuzzle(msgOf(m, book, k)?.type)).length;
}

// ── The log-on streak ────────────────────────────────────────────────────
/**
 * One missed day inside any 7 days is covered for free. `missed` is the day that
 * was skipped; it can be covered if no earlier skip was covered within the last 6 days.
 */
const canBridge = (s: MailStreak, missed: number) => s.lastBridge === 0 || missed - s.lastBridge >= 7;

/**
 * The player logged on today by opening one of today's new messages. Extends the run:
 * the next day carries on; one skipped day is covered (once per 7 days);
 * a second skip starts again at 1. Logging on again the same day changes nothing.
 */
export function bumpStreak(s: MailStreak, today: number): void {
  if (today <= s.lastDay) return; // same day, or the clock went back: leave it
  const gap = s.lastDay === 0 ? 0 : today - s.lastDay;
  if (gap === 1) s.current++;
  else if (gap === 2 && canBridge(s, today - 1)) { s.current++; s.lastBridge = today - 1; }
  else s.current = 1;
  s.best = Math.max(s.best, s.current);
  s.lastDay = today;
}

/** The run to show today: still alive if the last day was yesterday, or the day before with a free catch-up left. */
export function streakNow(s: MailStreak, today: number): number {
  if (s.lastDay === 0) return 0;
  const gap = today - s.lastDay;
  if (gap <= 1) return s.current;
  if (gap === 2 && canBridge(s, today - 1)) return s.current;
  return 0;
}

// ── Opening, replying, challenges ────────────────────────────────────────
export function dayOf(m: MailState, key: string): MailDay {
  return (m.msgs[key] ??= { opened: 0, solved: false, tries: 0, solvedAt: 0 });
}

/**
 * The player opens a message. Marks it read (a story message counts as solved by being
 * read) and, if it arrived today, counts as logging on today. Opening an older message to
 * catch up does not. Returns true the first time.
 */
export function openMessage(m: MailState, msg: Mail, today: number, now: number): boolean {
  ensureFirstDay(m, today);
  const d = dayOf(m, msg.key);
  if (msg.stream === 'daily' && msg.pick && !d.pick) { d.pick = msg.pick; d.from = msg.sender; }
  const first = d.opened === 0;
  if (first) d.opened = now;
  if (msg.type === 'lore' && !d.solved) { d.solved = true; d.solvedAt = now; }
  // A far-ahead clock reading that nothing has confirmed yet never counts as logging on.
  if (arrivalDay(m, msg, today) === today && dayTrusted(m)) bumpStreak(m.streak, today);
  return first;
}

export type ReplyResult = 'solved' | 'wrong' | 'already' | 'closed';

/** A reply to a riddle or hunt. A wrong one counts a try; tries are unlimited. */
export function sendReply(m: MailState, msg: Mail, text: string, now: number): ReplyResult {
  if (!msg.answers.length) return 'closed';
  const d = m.msgs[msg.key];
  if (!d?.opened) return 'closed';
  if (d.solved) return 'already';
  if (!isAnswer(msg, text)) { d.tries++; return 'wrong'; }
  d.solved = true;
  d.solvedAt = now;
  return 'solved';
}

/**
 * A chapter was just won. Every opened, still-open challenge (either stream) for that chapter
 * whose goal this win meets is marked solved. This runs at the moment of the win, so the message
 * was opened before it: the clock is not compared (a clock that stepped back, or changed time zone,
 * must not reject a real win). Nothing expires, so an old challenge still counts. Returns the keys it solved.
 */
export function checkChallenges(m: MailState, book: Book, win: WinInfo): string[] {
  const met: string[] = [];
  for (const [key, d] of Object.entries(m.msgs)) {
    if (!d.opened || d.solved) continue;
    const msg = msgOf(m, book, key);
    if (!msg || msg.type !== 'challenge' || msg.chapter !== win.chapter || !msg.goal || !goalMet(msg.goal, win)) continue;
    d.solved = true;
    d.solvedAt = win.at;
    met.push(key);
  }
  return met;
}

// ── Hunts: files that show up on the drive ───────────────────────────────
/**
 * The files from every hunt message the player has opened, from either stream. They appear
 * on drive C: only once the message is open, and stay (nothing expires).
 */
export function huntFiles(book: Book, m: MailState): ExtraFile[] {
  const out: ExtraFile[] = [];
  const keys = Object.keys(m.msgs).filter((k) => m.msgs[k].opened);
  // Story first, then daily, each in order: the same order every time.
  keys.sort((a, b) => (a[0] === b[0] ? Number(a.slice(1)) - Number(b.slice(1)) : a[0] < b[0] ? 1 : -1));
  for (const key of keys) {
    const msg = msgOf(m, book, key);
    if (msg?.type !== 'hunt' || !msg.file) continue;
    // Dated the day it arrived (the first day is set once anything is opened).
    const arrived = arrivalDay(m, msg, Math.max(m.firstDay, 1));
    out.push({
      dir: msg.file.dir, name: msg.file.name, text: msg.file.text, run: msg.file.run, fall: msg.file.fall,
      date: dosDate(msg.stream === 'daily' ? msg.n : arrived), time: dosTime(msg.n),
    });
  }
  return out;
}
