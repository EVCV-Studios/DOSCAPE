// Glue between a run and the player's profile.

import { isUnlocked, recordWin, type Profile } from './profile';
import { rankFor, type Line, type State } from './engine/game';
import { DAILY_CHAPTER, DISK0_SECRETS, LAST_CHAPTER, isDisk0Chapter, isSideChapter } from './engine/chapters';
import { dailyLines, recordDaily } from './daily';
import { checkChallenges } from './engine/mailstate';
import { BOOK } from './engine/mailbook';
import { glyphMissedLines, noteGlyph } from './engine/glyphs';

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
  if (isSideChapter(run.chapter)) return false; // the daily disk and Disk 0 are scored by finishTurn
  if (run.helped) return false; // a helper cheat was on: nothing is recorded
  recordWin(profile, run);
  const at = run.finishedAt || now;
  const days = checkChallenges(profile.mail, BOOK, {
    chapter: run.chapter ?? 1, moves: run.moves, hints: run.hints, ms: Math.max(0, at - run.startedAt), rank: rankFor(run), at,
  });
  met?.push(...days);
  return true;
}

/**
 * Glyphs: call after EVERY turn (a typed command, or a visual puzzle finished on screen), not only a win.
 * If the run has found its chapter's glyph it goes into the profile for good. When the chapter has just been won
 * and the player has never found its glyph, a dim line is added to `lines`. A weekly run neither keeps
 * a glyph nor gets the line. Returns true when the profile changed, so the caller saves it.
 */
export function glyphTurn(profile: Profile, run: State, modeBefore: string, lines: Line[], weekly = false): boolean {
  // The weekly challenge is kept apart from the story (src/locknet/weekly.ts): it may be a chapter the player
  // has not reached or bought, so a glyph found there is not kept, and its win gets no line.
  if (weekly) return false;
  if (run.helped) return false; // a helper cheat was on: its glyph is not kept either
  const changed = noteGlyph(profile, run);
  lines.push(...glyphMissedLines(profile, run, modeBefore));
  return changed;
}

/**
 * After a chapter won with a helper, the next chapter only opens if real progress had already opened
 * it: a helped win is never recorded, so it cannot unlock anything (docs/CHEATS-PLAN.md). True when
 * ENTER must not go on to the next chapter.
 */
export function lockedAfterHelp(profile: Profile, run: State): boolean {
  const n = run.chapter ?? 1;
  return !!run.helped && run.mode === 'won' && n !== DAILY_CHAPTER && n < LAST_CHAPTER && !isUnlocked(profile, n + 1);
}

/** What to say when ENTER stops after a helped win. */
export const lockedLine = (run: State) =>
  `Chapter ${(run.chapter ?? 1) + 1} stays locked until you escape this one without help. Type MENU.`;

/**
 * noteWin, and for the daily disk its score and streak too, plus the result card, which it adds to the
 * lines the turn printed. `met` collects the mail challenges a story win met (see noteWin).
 * Returns true when the profile changed, so the caller saves it.
 */
export function finishTurn(profile: Profile, run: State, modeBefore: string, lines: Line[], met?: string[]): boolean {
  if (modeBefore === 'won' || (run.mode as string) !== 'won') return false;
  if (run.helped) {
    lines.push({ text: '', kind: 'text' }, { text: 'TRAINED RUN: you got out, but it does not count.', kind: 'sys' });
    if (lockedAfterHelp(profile, run)) lines.push({ text: lockedLine(run), kind: 'dim' });
    return false;
  }
  if (isDisk0Chapter(run.chapter)) {
    // Disk 0 keeps no record: escaping each level is a secret of its own, with its achievement (src/disk0.ts).
    const secret = DISK0_SECRETS[run.chapter!];
    if (profile.secrets.includes(secret)) return false;
    profile.secrets.push(secret);
    return true;
  }
  if (run.chapter !== DAILY_CHAPTER) return noteWin(profile, run, modeBefore, Date.now(), met);
  const change = recordDaily(profile, run);
  lines.push(...dailyLines(profile, run, change));
  return change !== null;
}
