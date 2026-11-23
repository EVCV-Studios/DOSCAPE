// Conditions: the tiny "if" language chapter files use. Never evaluated as
// code: a condition is split into plain tests and each test is looked up.
//
//   unlocked       the flag `unlocked` is set       !unlocked   it is not
//   has:lamp       you carry the item `lamp`        !has:lamp   you do not
//   room:hall      you are in that room             room:cave*  you are in any room whose id starts with `cave`
//   mode:quiz      the game mode (play, quiz, won)
//   maze:0         the maze counter equals 0
//
// Join tests with  &  (and) or  |  (or). `&` binds tighter than `|`.
//   "room:cave* & !unlocked & has:lamp"

import type { Atom, Cond, State } from './types';
import { LIMITS, RESERVED_NAMES } from './limits.ts';

const MODES = ['play', 'quiz', 'won'];
const NAME = new RegExp(`^[A-Za-z_][A-Za-z0-9_-]{0,${LIMITS.id - 1}}$`);
/** True for a name that is safe to use as an id: well formed and not one the language reserves. */
export const isSafeName = (name: string) => NAME.test(name) && !RESERVED_NAMES.has(name);

/** Parse one condition. Returns the parsed form, or a message saying what is wrong. */
export function parseCond(text: string): Cond | string {
  if (typeof text !== 'string' || !text.trim()) return 'a condition cannot be empty';
  if (text.length > LIMITS.cond) return `a condition can be at most ${LIMITS.cond} characters long`;
  const alternatives: Cond = [];
  for (const part of text.split('|')) {
    const all: Atom[] = [];
    for (const raw of part.split('&')) {
      const atom = parseAtom(raw.trim());
      if (typeof atom === 'string') return atom;
      all.push(atom);
    }
    alternatives.push(all);
  }
  return alternatives;
}

function parseAtom(raw: string): Atom | string {
  if (!raw) return 'there is an empty test next to a & or |';
  const not = raw.startsWith('!');
  const body = (not ? raw.slice(1) : raw).trim();
  const colon = body.indexOf(':');
  if (colon < 0) {
    if (!isSafeName(body)) return `"${body}" is not a valid flag name (letters, digits, _ and -; and not a reserved word like "constructor")`;
    return { not, kind: 'flag', value: body };
  }
  const kind = body.slice(0, colon).trim();
  const value = body.slice(colon + 1).trim();
  if (!value) return `"${raw}" has nothing after the colon`;
  switch (kind) {
    case 'has':
      if (!isSafeName(value)) return `"${value}" is not a valid item id`;
      return { not, kind: 'has', value };
    case 'room':
      if (!/^[A-Za-z_][A-Za-z0-9_-]*\*?$/.test(value) || value.length > LIMITS.id + 1 || RESERVED_NAMES.has(value.replace(/\*$/, ''))) return `"${value}" is not a valid room id (end with * to match a whole area)`;
      return { not, kind: 'room', value };
    case 'mode':
      if (!MODES.includes(value)) return `mode must be one of ${MODES.join(', ')}, not "${value}"`;
      return { not, kind: 'mode', value };
    case 'maze':
      if (!/^\d+$/.test(value)) return `maze:${value} needs a whole number`;
      return { not, kind: 'maze', value: Number(value) };
    default:
      return `unknown test "${kind}:" (use has:, room:, mode: or maze:)`;
  }
}

function test(a: Atom, s: State): boolean {
  switch (a.kind) {
    case 'flag': return Object.hasOwn(s.flags, a.value as string) && !!s.flags[a.value as string];
    case 'has': return s.inv.includes(a.value as string);
    case 'room': {
      const v = a.value as string;
      return v.endsWith('*') ? s.room.startsWith(v.slice(0, -1)) : s.room === v;
    }
    case 'mode': return s.mode === a.value;
    case 'maze': return s.mazeStep === a.value;
  }
}

/** True when the condition holds for this state (no condition = always true). */
export function holds(c: Cond | undefined, s: State): boolean {
  if (!c) return true;
  return c.some((all) => all.every((a) => test(a, s) !== a.not));
}
