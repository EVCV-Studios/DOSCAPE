// Re-playing a weekly-challenge run with the game's own engine, inside the Worker.
//
// The engine (../../src/engine) is plain TypeScript with no browser code, and it is deterministic:
// the same chapter, seed and commands always give the same game. So instead of believing a score,
// the server plays the player's transcript from the start and sees for itself whether the chapter
// was won, in how many moves, and with how many hints. (How the engine gets into the Worker: see
// build-plugins.ts.)

import { startChapter } from '../../src/engine/chapters';
import { puzzleConfig, solvePuzzle, step } from '../../src/engine/game';

export const MAX_TRANSCRIPT = 1500;
export const MAX_COMMAND_CHARS = 120;

export interface Replayed { won: boolean; moves: number; hints: number }

/**
 * Play `transcript` in chapter `chapter` with `seed`. An entry is a command exactly as typed, or
 * "#<id>" for a picture puzzle (slide, wires) finished on screen. Returns null if the transcript is
 * not well formed (so the caller can say so). Entries after the winning one are ignored.
 * No hint gate: hints are free, and counted.
 */
export function replayTranscript(chapter: number, seed: number, transcript: readonly string[]): Replayed | null {
  if (transcript.length === 0 || transcript.length > MAX_TRANSCRIPT) return null;
  const s = startChapter(chapter, 0, seed);
  for (let i = 0; i < transcript.length; i++) {
    const entry = transcript[i];
    if (typeof entry !== 'string' || entry.length > MAX_COMMAND_CHARS) return null;
    if (s.mode === 'won') break;
    if (entry.startsWith('#')) {
      // Only a picture puzzle that is really on screen can be "solved" this way; the quiz helper of the
      // engine (which answers every question) is not available to a transcript.
      const id = entry.slice(1);
      if (!/^[a-z0-9_-]{1,40}$/.test(id) || !puzzleConfig(s, id)) return null;
      solvePuzzle(s, id, 1000 + i);
    } else {
      step(s, entry, 1000 + i);
    }
  }
  return { won: s.mode === 'won', moves: s.moves, hints: s.hints };
}
