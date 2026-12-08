// The weekly challenge, the game's side. LOCKNET names a chapter and a seed for the week; everybody
// plays the same layout. The game records what the player types (and which picture puzzles they
// finish), and on a win sends that "transcript" with the score. The service plays it back with the
// same engine, so the moves and hints on the leaderboard are the real ones.
//
// The weekly run is kept apart from the story: its own save slot, and winning it does not touch
// the chapter records. Hints are free in it (the service replays without a hint gate).

import { startChapter } from '../engine/chapters';
import { fmtTime, type Line, type State } from '../engine/game';
import { getItem, removeItem, setItem } from '../storage';
import { explain, LocknetError, type Challenge, type LocknetClient, type ScoreResult, type ScoreUpload } from './api';
import { loggedIn } from './session';

/** Never rename: a run in progress would be lost. */
export const WEEKLY_KEY = 'doscape.weekly.v1';
/** The quickest a person can type a command, in ms. The service refuses a time below moves x this, so a real time is lifted to it. */
const MIN_MS_PER_MOVE = 200;

export interface WeeklySave {
  week: string;
  chapter: number;
  seed: number;
  run: State;
  /** Every command typed (as typed) and "#id" for each picture puzzle finished on screen. */
  transcript: string[];
  /** The score is on LOCKNET. */
  submitted: boolean;
  /** The run went on past what LOCKNET will replay (see MAX_TRANSCRIPT): it can no longer be posted. */
  overflow?: boolean;
  result?: ScoreResult;
}

export const isWon = (w: Pick<WeeklySave, 'run'>): boolean => w.run.mode === 'won';

/** A fresh attempt at the week's challenge. */
export function newWeekly(c: Challenge, now = Date.now()): WeeklySave {
  return { week: c.week, chapter: c.chapter, seed: c.seed, run: startChapter(c.chapter, now, c.seed), transcript: [], submitted: false };
}

/** An unfinished run of this same challenge carries on; anything else (a finished run, another week) starts again. */
export function weeklyFor(c: Challenge, saved: WeeklySave | null, now = Date.now()): WeeklySave {
  const same = saved && saved.week === c.week && saved.chapter === c.chapter && saved.seed === c.seed;
  return same && !isWon(saved) ? saved : newWeekly(c, now);
}

/** The service replays at most this many commands, of at most this many characters each. Same numbers as server/src/replay.ts. */
export const MAX_TRANSCRIPT = 1500;
export const MAX_COMMAND_CHARS = 120;

/**
 * Call with every command about to be passed to the engine, and give the engine what it returns: the command cut to
 * the length LOCKNET will replay, so what is played and what is recorded are the same. A run longer than the service
 * replays is marked (overflow) and can no longer be posted.
 */
export function noteCommand(w: WeeklySave, cmd: string): string {
  const sent = cmd.slice(0, MAX_COMMAND_CHARS);
  if (w.transcript.length >= MAX_TRANSCRIPT) w.overflow = true; else w.transcript.push(sent);
  return sent;
}
/** Call when a picture puzzle is finished on screen, before solvePuzzle. */
export const notePuzzle = (w: WeeklySave, id: string): void => { w.transcript.push(`#${id}`); };

/** What to send for a finished run (null if it is not finished). */
export function scoreUpload(w: WeeklySave): ScoreUpload | null {
  if (!isWon(w) || w.overflow) return null;
  const real = Math.max(0, w.run.finishedAt - w.run.startedAt);
  return {
    week: w.week, moves: w.run.moves, hints: w.run.hints,
    timeMs: Math.max(1000, w.run.moves * MIN_MS_PER_MOVE, real),
    transcript: w.transcript,
  };
}

const sys = (text: string): Line => ({ text, kind: 'sys' });
const dim = (text: string): Line => ({ text, kind: 'dim' });

/**
 * The win screen of a chapter says "Press ENTER for the next chapter"; for the weekly challenge there
 * is none. Replace that line.
 */
export function tidyWinLines(lines: Line[]): void {
  const i = lines.findIndex((l) => /^Press ENTER for CHAPTER|^More chapters are coming/.test(l.text));
  const msg = dim('Press ENTER for the menu.');
  if (i >= 0) lines.splice(i, 1, msg); else lines.push(msg);
}

/** Send the finished run to LOCKNET. Returns the lines to show. Never throws. */
export async function submitWeekly(client: LocknetClient | null, w: WeeklySave): Promise<Line[]> {
  if (isWon(w) && w.overflow) return [sys(`THIS RUN IS TOO LONG TO POST (OVER ${MAX_TRANSCRIPT} COMMANDS).`), dim('Start it again for a shorter run.')];
  const body = scoreUpload(w);
  if (!body) return [];
  if (!client) return [sys('LOCKNET IS NOT AVAILABLE IN THIS BUILD.')];
  if (!loggedIn()) return [sys('LOG IN TO LOCKNET TO POST THIS SCORE.'), dim('MENU > Weekly challenge > Submit score (after you log in).')];
  try {
    const r = await client.postScore(body);
    w.submitted = true;
    w.result = r;
    const out = [sys(r.improved ? `POSTED TO LOCKNET. YOU ARE #${r.rank} THIS WEEK.` : `NOT YOUR BEST. YOU ARE STILL #${r.rank} THIS WEEK.`)];
    out.push(dim(`BEST: ${r.best.moves} MOVES, ${r.best.hints} HINTS, ${fmtTime(r.best.timeMs)}.`));
    return out;
  } catch (e) {
    if (e instanceof LocknetError && e.code === 'wrong_week') w.submitted = true; // too late: do not offer it again
    return [sys(explain(e)), dim('Your run is kept. MENU > Weekly challenge > Submit score to try again.')];
  }
}

// ── Saving ───────────────────────────────────────────────────────────────

let saved: WeeklySave | null = null;
/** The weekly run last saved: unfinished, or finished and perhaps not yet submitted. */
export const savedWeekly = (): WeeklySave | null => saved;

export function saveWeekly(w: WeeklySave): void {
  saved = w;
  setItem(WEEKLY_KEY, JSON.stringify(w));
}

export async function loadWeekly(): Promise<void> {
  try {
    const w = JSON.parse((await getItem(WEEKLY_KEY)) ?? 'null') as Partial<WeeklySave> | null;
    const ok = !!w && typeof w.week === 'string' && typeof w.seed === 'number' && typeof w.chapter === 'number'
      && Array.isArray(w.transcript) && w.transcript.every((t) => typeof t === 'string') && !!w.run && w.run.v === 1;
    saved = ok ? { ...(w as WeeklySave), submitted: !!w!.submitted } : null;
  } catch { saved = null; }
}

export function forgetWeekly(): void {
  saved = null;
  removeItem(WEEKLY_KEY);
}
