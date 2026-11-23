// Every puzzle type the engine knows. To add a type: write its file in this
// folder and list it here. Chapters then use it with `type: <name>`.

import type { Chapter } from '../types';
import type { Kind } from './kind.ts';
import { maze } from './maze.ts';
import { quiz, type QuizCfg } from './quiz.ts';
import { lamps } from './lamps.ts';
import { patrol, type PatrolCfg } from './patrol.ts';
import { slide, type SlideCfg } from './slide.ts';
import { wires, type WiresCfg } from './wires.ts';

// No prototype, so a chapter's `type: constructor` finds nothing instead of something inherited.
export const KINDS: Record<string, Kind> = Object.assign(Object.create(null) as Record<string, Kind>, { maze, 'terminal-quiz': quiz, lamps, patrol, slide, wires });

/** The chapter's quiz settings, if it has one (at most one is allowed per chapter). */
export function quizOf(ch: Chapter): QuizCfg | undefined {
  return Object.values(ch.puzzles).find((p) => p.type === 'terminal-quiz') as unknown as QuizCfg | undefined;
}

/** All patrols in a chapter. */
export function patrolsOf(ch: Chapter): PatrolCfg[] {
  return Object.values(ch.puzzles).filter((p) => p.type === 'patrol') as unknown as PatrolCfg[];
}

/** The visual puzzles the screen can open (slide and wires), by their ids. */
export type VisualPuzzle = ({ type: 'slide' } & SlideCfg) | ({ type: 'wires' } & WiresCfg);
