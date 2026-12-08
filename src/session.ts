// Glue between a run and the player's profile.

import { recordWin, type Profile } from './profile';
import { rankFor, type State } from './engine/game';
import { checkChallenges } from './engine/mailstate';
import { BOOK } from './engine/mailbook';

/**
 * Call after every turn that can end a chapter: a typed command, or a visual puzzle finished on
 * screen. `modeBefore` is the run's mode from before the turn. If the chapter just ended, the win
 * goes into the profile (best time, moves, rank). Returns true when it did, so the caller saves.
 * Both ways of winning go through here, so they behave identically.
 *
 * A win can also meet a mail challenge (an opened message that asked for this chapter with a goal).
 * Pass an array as `met` to learn the mail keys (s5, d42) it solved, to tell the player.
 */
export function noteWin(profile: Profile, run: State, modeBefore: string, now = Date.now(), met?: string[]): boolean {
  if (modeBefore === 'won' || (run.mode as string) !== 'won') return false;
  recordWin(profile, run);
  const at = run.finishedAt || now;
  const days = checkChallenges(profile.mail, BOOK, {
    chapter: run.chapter ?? 1, moves: run.moves, hints: run.hints, ms: Math.max(0, at - run.startedAt), rank: rankFor(run), at,
  });
  met?.push(...days);
  return true;
}
