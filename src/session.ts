// Glue between a run and the player's profile.

import { recordWin, type Profile } from './profile';
import type { State } from './engine/game';

/**
 * Call after every turn that can end a chapter: a typed command, or a visual puzzle finished on
 * screen. `modeBefore` is the run's mode from before the turn. If the chapter just ended, the win
 * goes into the profile (best time, moves, rank). Returns true when it did, so the caller saves.
 * Both ways of winning go through here, so they behave identically.
 */
export function noteWin(profile: Profile, run: State, modeBefore: string): boolean {
  if (modeBefore === 'won' || (run.mode as string) !== 'won') return false;
  recordWin(profile, run);
  return true;
}
