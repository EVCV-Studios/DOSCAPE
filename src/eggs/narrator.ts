// The rude narrator (a trainer toy): a remark after some turns of a story chapter.
// Remarks are only ever about the player, never about the room, so none can be taken for a clue.

import type { Line } from '../engine/types';

export const REMARKS = {
  /** After a refused or failed command. */
  bad: [
    'I am writing this down. Not to help. To show people.',
    'Bold. Wrong, but bold.',
    'The keyboard would like a word with you.',
    'Somewhere, a locksmith just shuddered.',
    'I have seen furniture make better decisions.',
    'We can pretend that did not happen. I will not, but you can.',
  ],
  /** After asking for a hint. */
  hint: [
    'A hint. Of course. Shall I chew your food as well?',
    'Here is your hint. Please leave your dignity at the desk.',
    'I will tell you, but I am going to sigh first.',
    'You lasted longer than I said you would. Not much.',
  ],
  /** Now and then, for no reason. */
  idle: [
    'Take your time. I am only made of electricity.',
    'You type like someone wearing mittens.',
    'I used to narrate for professionals.',
    'Fascinating. No, really. Do go on.',
    'I have started a pool on when you give up. I have Tuesday.',
    'Is this your first escape? It shows.',
    'I told the other chapters about you. They laughed.',
    'You are doing fine. That was sarcasm. I will label it next time.',
  ],
} as const;

export const IDLE_EVERY = 5;

/** The narrator's memory for this session: how many turns went by, and which remark of each list comes next. */
export interface NarratorState { turns: number; next: Record<keyof typeof REMARKS, number> }
export const newNarrator = (): NarratorState => ({ turns: 0, next: { bad: 0, hint: 0, idle: 0 } });

/** The remark for one turn, or null when the narrator lets it pass. No list repeats until it has been used up. */
export function remark(n: NarratorState, turn: { hint: boolean; bad: boolean }): Line | null {
  n.turns++;
  const kind = turn.hint ? 'hint' : turn.bad ? 'bad' : n.turns % IDLE_EVERY === 0 ? 'idle' : null;
  if (!kind) return null;
  const pool = REMARKS[kind];
  return { text: `(${pool[n.next[kind]++ % pool.length]})`, kind: 'dim' };
}
