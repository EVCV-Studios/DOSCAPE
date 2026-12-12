// Turns a chapter file that passed validateChapter into the exact shapes the
// interpreter runs (see Chapter in types.ts): conditions parsed once, word
// lists expanded, shorthand written out in full.
//
// Only call this on data that validateChapter accepted.

import { parseCond } from './conditions';
import { KINDS } from './kinds';
import type { Action, Chapter, Cond, Exit, Hint, Item, Puzzle, Room, Rule, RuleEntry, Ruleset } from './types';

// The file has already been checked, so its shape can be trusted here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = Record<string, any>;

const SAY_OPS = ['say', 'dim', 'sys', 'alert', 'title', 'big'];
const LIST_OPS = [...SAY_OPS, 'set', 'clear', 'give', 'drop'];

/** A keyed table with no prototype, so a lookup of "constructor" or "toString" finds nothing instead of something inherited. */
const dict = <T>(): Record<string, T> => Object.create(null) as Record<string, T>;

const cond = (text: string | undefined): Cond | undefined => (text === undefined ? undefined : (parseCond(text) as Cond));
const many = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : [v as string]);

export function prepareChapter(d: Data, variant: Chapter['variant'] = { index: 0, name: 'A', count: 1 }): Chapter {
  const words: Data = d.words ?? {};
  /** Put each `$name` list in place. */
  const expand = (list: string[]): string[] => list.flatMap((w) => (w.startsWith('$') && Object.hasOwn(words, w.slice(1)) ? (words[w.slice(1)] as string[]) : [w]));

  const action = (e: Data): Action => {
    const op = Object.keys(e).find((k) => k !== 'if' && k !== 'stop');
    if (op === undefined) return { op: 'stop', arg: null, cond: cond(e.if), stop: true };
    let arg: unknown = e[op];
    if (LIST_OPS.includes(op)) arg = many(arg);
    if (op === 'gap') arg = arg === true ? 1 : arg;
    return { op, arg, cond: cond(e.if), stop: e.stop === true ? true : undefined };
  };
  const actions = (list: Data[] | undefined): Action[] => (list ?? []).map(action);

  const rule = (e: Data): Rule => {
    const r: Rule = { actions: [] };
    if (e.verbs) r.verbs = many(e.verbs);
    if (e.nouns) r.nouns = expand(e.nouns);
    if (e.with) r.with = expand(e.with);
    if (e.either) r.either = Array.isArray(e.either[0]) ? e.either.map(expand) : [expand(e.either)];
    if (e.answers) r.answers = expand(e.answers);
    if (e.dir) r.dir = many(e.dir);
    if (e.code !== undefined) r.code = e.code;
    if (e.digits !== undefined) r.digits = e.digits;
    if (e.noObj) r.noObj = true;
    r.cond = cond(e.if);
    if (e.do) r.actions = actions(e.do);
    else {
      const op = Object.keys(e).find((k) => k !== 'if' && !['verbs', 'nouns', 'with', 'either', 'answers', 'dir', 'code', 'digits', 'noObj'].includes(k))!;
      r.actions = [action({ [op]: e[op] })];
    }
    return r;
  };
  const entries = (list: Data[] | undefined): RuleEntry[] => (list ?? []).map((e) => ('include' in e ? { include: e.include as string } : rule(e)));

  const items = dict<Item>();
  for (const [id, it] of Object.entries<Data>(d.items ?? {})) {
    items[id] = { name: it.name, aliases: expand(it.aliases), desc: Array.isArray(it.desc) ? it.desc.join('\n') : it.desc };
  }

  const snippets = dict<Action[]>();
  for (const [id, list] of Object.entries<Data[]>(d.snippets ?? {})) snippets[id] = actions(list);

  const rulesets = dict<Ruleset>();
  for (const [id, rs] of Object.entries<Data>(d.rulesets ?? {})) rulesets[id] = { cond: cond(rs.if), rules: entries(rs.rules) };

  const puzzles = dict<Puzzle>();
  for (const [id, p] of Object.entries<Data>(d.puzzles ?? {})) {
    const kind = KINDS[p.type];
    const out: Data = { ...p };
    for (const k of kind.actionKeys) if (k in p) out[k] = actions(p[k]);
    for (const k of kind.condKeys) if (k in p) out[k] = cond(p[k]);
    puzzles[id] = out as Puzzle;
  }

  const rooms = dict<Room>();
  for (const [id, r] of Object.entries<Data>(d.rooms)) {
    const exits = dict<Exit>();
    for (const [dir, to] of Object.entries<string | Data>(r.exits ?? {})) {
      exits[dir] = typeof to === 'string' ? { to } : { to: to.to, cond: cond(to.if), otherwise: to.else };
    }
    rooms[id] = {
      area: r.area, look: actions(r.look), onEnter: actions(r.onEnter), include: r.include ?? [],
      rules: entries(r.rules), exits, blocked: r.blocked,
    };
  }

  const hints: Hint[] = (d.hints as Data[]).map((h) => ({ id: h.id, cond: cond(h.if), lines: h.lines }));

  const win = d.win ?? {};
  // The glyph the player can find. Its `steps` and `after` are for the tests only and are not part of the running chapter.
  const glyph = d.glyph ? { mark: d.glyph.mark as string, letter: d.glyph.letter as string, found: many(d.glyph.found) } : undefined;
  return {
    n: d.chapter, title: d.title, blurb: d.blurb, par: d.par,
    start: { room: d.start.room, flags: d.start.flags ?? [], inv: d.start.inv ?? [] },
    intro: many(d.intro),
    items, snippets, rulesets, rooms, hints, puzzles,
    win: { title: win.title, lines: win.lines === undefined ? [] : many(win.lines), area: win.area },
    solution: d.solution ?? [],
    ...(glyph ? { glyph } : {}),
    variant,
  };
}
