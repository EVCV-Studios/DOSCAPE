// What a puzzle type (a "kind") has to provide. Chapters pick a kind with
// `type:` and fill in its settings; the code for each kind lives in this folder
// and is shared by every chapter. A chapter never contains code.

import type { Ctx } from '../types';
import { LIMITS } from '../limits.ts';

/** The checking tools a kind's `check` gets, so every error reads the same way. */
export interface Check {
  error(path: string, message: string): void;
  /** Check a list of actions. */
  actions(value: unknown, path: string): void;
  /** Check a condition string. */
  cond(value: unknown, path: string): void;
  /** Check that `value` is the id of a room in this chapter. */
  room(value: unknown, path: string): void;
  /** Check that `value` is a message (and any {placeholders} in it are real). */
  text(value: unknown, path: string): void;
}

export interface Kind {
  /** Settings this kind understands (besides `type`). Anything else is an error. */
  keys: string[];
  /** Settings that hold a list of actions. */
  actionKeys: string[];
  /** Settings that hold a condition. */
  condKeys: string[];
  check(cfg: Record<string, unknown>, path: string, c: Check): void;
  /** The rule action `puzzle: <id>`. */
  act?(ctx: Ctx, id: string, cfg: never): void;
  /** The look action `show: <id>`. */
  show?(ctx: Ctx, id: string, cfg: never): void;
  /** The action `reset: <id>`. */
  reset?(ctx: Ctx, id: string, cfg: never): void;
}

export const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
export const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
export const isList = (v: unknown): v is unknown[] => Array.isArray(v);
export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Report a list that is longer than the limit. True if it is within it. */
export function cap(c: Check, list: unknown[], max: number, path: string, what: string): boolean {
  if (list.length <= max) return true;
  c.error(path, `has ${list.length} ${what}; the limit is ${max}`);
  return false;
}

/** Check that `cfg[key]` is a non-empty list of non-empty strings (not too many, not too long). */
export function strings(
  cfg: Record<string, unknown>, key: string, path: string, c: Check,
  what = 'a list of words', max: number = LIMITS.list, maxLen: number = LIMITS.word,
): boolean {
  const v = cfg[key];
  if (!isList(v) || v.length === 0) { c.error(`${path}.${key}`, `must be ${what}`); return false; }
  if (!cap(c, v, max, `${path}.${key}`, 'entries')) return false;
  v.forEach((x, i) => {
    if (!isStr(x)) c.error(`${path}.${key}[${i}]`, 'must be text');
    else if (x.length > maxLen) c.error(`${path}.${key}[${i}]`, `is ${x.length} characters long; the limit is ${maxLen}`);
  });
  return true;
}
