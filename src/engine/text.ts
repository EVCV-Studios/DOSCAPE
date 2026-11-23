// Text helpers shared by the interpreter and the puzzle kinds.
//
// Messages in chapter files can contain these placeholders:
//   {obj}      what the player typed after the verb ("..." if nothing)
//   {obj2}     the second thing ("use X on Y" -> Y)
//   {dir}      same as {obj}; reads better in movement messages
//   {digits}   only the digits of what was typed: "1 2 3 4" -> 1234
//   {digits|1} the digits with one space between: 1 2 3 4
//   {digits|3} the digits with three spaces between (any number up to 20)

import type { Command } from './parser.ts';
import { LIMITS } from './limits.ts';

export const TEMPLATE = /\{(obj2|obj|dir|digits)(?:\|(\d+))?\}/g;

/** Every {...} in a message that is not one of the placeholders above. */
export function badPlaceholders(text: string): string[] {
  const bad: string[] = [];
  for (const m of text.matchAll(/\{([^}]*)\}/g)) {
    const p = /^(obj2|obj|dir|digits)(?:\|(\d+))?$/.exec(m[1]);
    // Only {digits} takes a spacing, and a sane one.
    if (!p || (p[2] !== undefined && (p[1] !== 'digits' || Number(p[2]) > LIMITS.padding))) bad.push(m[0]);
  }
  return bad;
}

export const digitsOf = (text: string) => text.replace(/\D/g, '');

export function fill(text: string, cmd: Command): string {
  return text.replace(TEMPLATE, (_m, name: string, sep?: string) => {
    if (name === 'digits') {
      const d = digitsOf(cmd.obj);
      return sep ? [...d].join(' '.repeat(Math.min(Number(sep), LIMITS.padding))) : d;
    }
    return (name === 'obj2' ? cmd.obj2 : cmd.obj) || '...';
  });
}
