// The code wheel from the box of BADGER'S CASTLE (C:\BADGER), and the game's copy protection.
// Pure: no screen, no clock. The wheel's picture is src/ui/eggs/codewheel.ts.
//
// The wheel: a fixed outer ring of twelve things, a turning inner disc of twelve animals, and three
// windows cut in the inner disc. Under each window is a ring of twelve numbers printed on the base,
// so turning the disc changes what every window shows. The game names an animal, a thing and a window;
// the answer is only on the wheel, and the wheel is only in the game.

import type { Line } from '../engine/types';

/** The outer ring, fixed. Position 0 is at the top, then clockwise. */
export const OUTER = ['CROWN', 'SWORD', 'KEY', 'MOON', 'STAR', 'BELL', 'BOOT', 'FISH', 'HAT', 'LAMP', 'ROSE', 'SHIP'] as const;
/** The inner disc's animals, in order round the disc. */
export const INNER = ['OWL', 'FOX', 'BAT', 'CAT', 'DOG', 'EEL', 'ELK', 'HEN', 'PIG', 'RAT', 'YAK', 'ANT'] as const;
/** Where each window is cut in the inner disc: next to this animal's slot. */
export const WINDOW_SLOTS = [1, 5, 9] as const;
/**
 * The numbers printed on the base, one ring per window, at the twelve positions (0 at the top).
 * Never change these: a player may have the wheel's answers written down.
 */
export const BASE: readonly (readonly number[])[] = [
  [417, 862, 105, 739, 284, 950, 361, 628, 573, 196, 845, 302],
  [538, 271, 904, 166, 723, 489, 812, 357, 640, 995, 128, 476],
  [649, 383, 217, 758, 932, 104, 565, 871, 296, 437, 780, 613],
];

export const SIZE = OUTER.length;
const mod = (n: number) => ((n % SIZE) + SIZE) % SIZE;

/** How far the disc is turned (0-11) when animal `inner` sits under thing `outer`. */
export function turnFor(inner: number, outer: number): number {
  return mod(outer - inner);
}

/** The number window `w` (0-2) shows with the disc turned by `turn`. */
export function windowShows(w: number, turn: number): number {
  return BASE[w][mod(WINDOW_SLOTS[w] + turn)];
}

/** The thing on the outer ring that animal `inner` sits under at this turn. */
export function underOf(inner: number, turn: number): number {
  return mod(inner + turn);
}

export interface Question {
  inner: number;
  outer: number;
  /** 0-2. */
  window: number;
}

/** A new copy protection question. `rnd` is Math.random in the game. */
export function askQuestion(rnd: () => number): Question {
  const pick = (n: number) => Math.min(n - 1, Math.floor(rnd() * n));
  return { inner: pick(SIZE), outer: pick(SIZE), window: pick(WINDOW_SLOTS.length) };
}

export const answerOf = (q: Question) => windowShows(q.window, turnFor(q.inner, q.outer));

// ── BADGER.EXE ───────────────────────────────────────────────────────────

/** Wrong answers before the game gives up and goes back to DOS. */
export const TRIES = 3;

export interface BadgerState {
  q: Question;
  tries: number;
}

const line = (text: string, kind: Line['kind'] = 'text'): Line => ({ text, kind });

export function questionLines(q: Question): Line[] {
  return [
    line('Turn your code wheel until the'),
    line(`${INNER[q.inner]} on the inner disc sits under`),
    line(`the ${OUTER[q.outer]} on the outer ring.`),
    line(`What number shows in window ${q.window + 1}?`),
    line('(Type WHEEL to get it out of the box.)', 'sys'),
  ];
}

/** BADGER.EXE starting: the title, then the question (kept until it is answered, so leaving to find the wheel is fair). */
export function badgerStart(q: Question): { state: BadgerState; lines: Line[] } {
  return {
    state: { q, tries: 0 },
    lines: [
      line('LANTERN SOFT presents', 'sys'),
      line("BADGER'S CASTLE", 'title'),
      line('(c) 1993  Version 1.1', 'sys'),
      line(''),
      line('COPY PROTECTION', 'sys'),
      ...questionLines(q),
    ],
  };
}

export const BADGER_PROMPT = 'NUMBER? ';

export interface BadgerStep {
  /** null once the game is over (back to DOS). */
  state: BadgerState | null;
  lines: Line[];
  /** Open the wheel. */
  wheel?: true;
  /** The answer was right: the game "runs", and the question is used up. */
  passed?: true;
  /** Out of tries: keep the same question for next time. */
  failed?: true;
}

/** One line typed at BADGER.EXE's NUMBER? prompt. `code` is the reward's trainer code. */
export function badgerStep(s: BadgerState, text: string, code: string): BadgerStep {
  const t = text.trim().toUpperCase();
  if (t === 'WHEEL' || t === 'CODEWHL') return { state: s, lines: [line('You take the wheel out of the box.', 'sys')], wheel: true };
  if (t === 'Q' || t === 'QUIT' || t === 'EXIT') return { state: null, lines: [line('Back to DOS. The badger waits.', 'sys')] };
  if (!/^\d+$/.test(t)) return { state: s, lines: [line('Numbers only. Or type WHEEL.', 'sys')] };
  if (Number(t) === answerOf(s.q)) {
    return {
      state: null,
      passed: true,
      lines: [
        line('THANK YOU FOR BUYING AN ORIGINAL', 'title'),
        line(''),
        line('You are a badger. Before you'),
        line('stands a castle. It is very big.'),
        line('You go in.'),
        line(''),
        line('(The rest of the game is on'),
        line('Disk 2. Please insert Disk 2.)'),
        line(''),
        line('A slip of paper falls out of the'),
        line('box. It says:'),
        line(`  REGISTERED OWNERS: TRAINER ${code}`, 'sys'),
      ],
    };
  }
  const tries = s.tries + 1;
  if (tries >= TRIES) {
    return {
      state: null,
      failed: true,
      lines: [
        line('That is not the number.'),
        line('Please consult your code wheel.', 'sys'),
        line('(Nobody is calling the police.)', 'sys'),
      ],
    };
  }
  return { state: { ...s, tries }, lines: [line(`That is not the number. ${TRIES - tries} ${TRIES - tries === 1 ? 'try' : 'tries'} left.`)] };
}
