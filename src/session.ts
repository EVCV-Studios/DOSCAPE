// Glue between a run and the player's profile.

import { recordWin, type Profile } from './profile';
import type { Line, State } from './engine/game';
import { DAILY_CHAPTER } from './engine/chapters';
import { dailyLines, recordDaily } from './daily';

/**
 * Call after every turn that can end a chapter: a typed command, or a visual puzzle finished on
 * screen. `modeBefore` is the run's mode from before the turn. If the chapter just ended, the win
 * goes into the profile (best time, moves, rank). Returns true when it did, so the caller saves.
 * Both ways of winning go through here, so they behave identically.
 */
export function noteWin(profile: Profile, run: State, modeBefore: string): boolean {
  if (modeBefore === 'won' || (run.mode as string) !== 'won') return false;
  if (run.chapter === DAILY_CHAPTER) return false; // the daily disk is scored by finishTurn
  recordWin(profile, run);
  return true;
}

/**
 * noteWin, and for the daily disk its score and streak too, plus the result card, which it adds to the
 * lines the turn printed. Returns true when the profile changed, so the caller saves it.
 */
export function finishTurn(profile: Profile, run: State, modeBefore: string, lines: Line[]): boolean {
  if (modeBefore === 'won' || (run.mode as string) !== 'won') return false;
  if (run.chapter !== DAILY_CHAPTER) return noteWin(profile, run, modeBefore);
  const change = recordDaily(profile, run);
  lines.push(...dailyLines(profile, run, change));
  return change !== null;
}
