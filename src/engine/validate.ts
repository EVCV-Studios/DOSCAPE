// Checks a chapter file before the game will touch it. Every problem is
// reported with where it is (a path like rooms.hall.rules[2].nouns[1])
// and what is wrong, so an author can fix it without reading any code.
//
// It checks the shape of the file, every reference (rooms, items, flags,
// puzzles, snippets, rulesets, word lists), every condition, every message
// placeholder, and every puzzle's settings. It also refuses oversized chapters
// (see limits.ts) and ids that are reserved words of the language, because a
// chapter may come from outside the app. Used by the build (vite.config.ts),
// by the game when it loads a chapter, and by the tests.
//
// This file must stay free of browser and Node code: it runs in both.

import { parseCond, isSafeName } from './conditions.ts';
import { DIRECTIONS, KNOWN_VERBS, GLOBAL_VERBS, verbSynonym } from './parser.ts';
import { badPlaceholders } from './text.ts';
import { KINDS } from './kinds/index.ts';
import { isInt, isList, isObj, isStr, type Check } from './kinds/kind.ts';
import { LIMITS, RESERVED_NAMES, RESERVED_HINT_IDS } from './limits.ts';
import { variantProblems, resolveVariant, variantFlags, variantLetter, variantCount } from './variants.ts';

export interface ChapterIssue { file: string; path: string; message: string }

export class ChapterError extends Error {
  constructor(public issues: ChapterIssue[]) {
    super(formatIssues(issues));
    this.name = 'ChapterError';
  }
}

export const formatIssues = (issues: ChapterIssue[]) =>
  issues.map((i) => `${i.file}: ${i.path || '(top level)'}: ${i.message}`).join('\n');

const WORD = /^[a-z0-9]+( [a-z0-9]+)*$/;
const HINT_ID = /^[a-z0-9-]+$/;
const EXTRA_VERB = /^[a-z]+$/;
export const TOP_KEYS = ['chapter', 'title', 'blurb', 'par', 'start', 'intro', 'items', 'words', 'extra_verbs', 'snippets', 'rulesets', 'puzzles', 'rooms', 'hints', 'win', 'glyph', 'solution', 'variants'];
export const MATCH_KEYS = ['verbs', 'nouns', 'with', 'either', 'answers', 'dir', 'code', 'digits', 'noObj', 'if'];
const SAY_OPS = ['say', 'dim', 'sys', 'alert', 'title', 'big'];
export const ALL_OPS = [...SAY_OPS, 'gap', 'set', 'clear', 'give', 'drop', 'go', 'move', 'mode', 'puzzle', 'reset', 'show', 'look', 'run', 'glyph'];
/** What a `look` list may do: describe, and nothing that changes the game or moves the player. */
const LOOK_OPS = [...SAY_OPS, 'gap', 'run', 'show'];
/** What `onEnter` may not do: anything that moves the player or could send them round in circles. */
const ON_ENTER_BANNED = ['go', 'move', 'look', 'puzzle', 'mode'];
const MODES = ['play', 'quiz', 'won'];
const GLYPH_LETTER = /^[A-Z]$/;

/** The closest of `options` to `word`, if it is near enough to be a typo. */
function suggest(word: string, options: Iterable<string>): string {
  let best = '', score = 3;
  for (const o of options) {
    const d = distance(word.toLowerCase(), o.toLowerCase());
    if (d < score) { score = d; best = o; }
  }
  return best ? ` Did you mean "${best}"?` : '';
}

/** How many typing slips (a letter added, dropped, changed, or two swapped) separate two words. */
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

type Data = Record<string, unknown>;

/** Own property only: "constructor", "toString" ... never come back as inherited values. */
const has = (o: object, key: string) => Object.hasOwn(o, key);

/** The own entries of a keyed section, as a Map (so no inherited name can ever be "found"). */
const entries = (v: unknown): Map<string, unknown> => new Map(isObj(v) ? Object.entries(v) : []);

class Validator implements Check {
  issues: ChapterIssue[] = [];
  rooms = new Set<string>();
  items = new Set<string>();
  snippets = new Map<string, unknown>();
  rulesets = new Set<string>();
  puzzles = new Map<string, unknown>();
  words = new Map<string, unknown>();
  /** Verbs a rule may use: the parser's own, plus the chapter's `extra_verbs`. */
  verbs = new Set<string>(KNOWN_VERBS.filter((v) => !GLOBAL_VERBS.includes(v)));
  flagsSet = new Set<string>();
  flagsUsed = new Map<string, string>(); // flag -> first place it was used
  /** snippets run from a look list or from onEnter, with where */
  fromLook: [string, string][] = [];
  fromEnter: [string, string][] = [];
  rulesCount = 0;
  /** Snippets some action runs (a `glyph: true` inside a snippet nobody runs can never happen). */
  runSnippets = new Set<string>();
  /** Every `glyph: true` action: where it is, and the snippet it sits in (if any). */
  glyphActions: { path: string; snippet?: string }[] = [];

  constructor(public file: string, public d: Data, extraFlags: Iterable<string> = []) {
    // Flags that some layout switches on count as set (a rule may test a flag that only another layout starts with).
    for (const f of extraFlags) this.flagsSet.add(f);
  }

  error(path: string, message: string) { this.issues.push({ file: this.file, path, message }); }

  unknownKeys(obj: Data, allowed: string[], path: string) {
    for (const k of Object.keys(obj)) {
      if (!allowed.includes(k)) this.error(path ? `${path}.${k}` : k, `unknown key.${suggest(k, allowed)} (allowed here: ${allowed.join(', ')})`);
    }
  }

  /** Report a list that is longer than the limit. True if it is within it. */
  cap(list: unknown[], max: number, path: string, what: string): boolean {
    if (list.length <= max) return true;
    this.error(path, `has ${list.length} ${what}; the limit is ${max}`);
    return false;
  }

  /** An id: well formed, not too long, and not a reserved word. */
  id(id: string, what: string, path: string) {
    if (!isSafeName(id)) {
      const why = RESERVED_NAMES.has(id)
        ? 'is a reserved word of the language and cannot be used'
        : `must use only letters, digits, _ and -, start with a letter or _, and be at most ${LIMITS.id} characters`;
      this.error(path, `${what} id "${id.length > 80 ? id.slice(0, 80) + '...' : id}" ${why}`);
    }
  }

  // ── building blocks ───────────────────────────────────────────────────

  text(value: unknown, path: string) {
    if (!isStr(value)) { this.error(path, 'must be text'); return; }
    if (value.length > LIMITS.text) { this.error(path, `is ${value.length} characters long; the limit is ${LIMITS.text}`); return; }
    for (const p of badPlaceholders(value)) this.error(path, `${p} is not a placeholder (use {obj}, {obj2}, {dir}, {digits}, or {digits|N} with N up to ${LIMITS.padding})`);
  }

  /** Text, or a list of lines. */
  lines(value: unknown, path: string) {
    if (isList(value)) {
      if (value.length === 0) this.error(path, 'must not be an empty list');
      if (!this.cap(value, LIMITS.lines, path, 'lines')) return;
      value.forEach((t, i) => this.text(t, `${path}[${i}]`));
    } else this.text(value, path);
  }

  cond(value: unknown, path: string) {
    if (!isStr(value)) { this.error(path, 'a condition must be text, like "unlocked & !has:lamp"'); return; }
    const c = parseCond(value);
    if (typeof c === 'string') { this.error(path, c); return; }
    for (const all of c) {
      for (const a of all) {
        if (a.kind === 'flag' && !this.flagsUsed.has(a.value as string)) this.flagsUsed.set(a.value as string, path);
        if (a.kind === 'has' && !this.items.has(a.value as string)) this.error(path, `unknown item "${a.value}".${suggest(a.value as string, this.items)}`);
        if (a.kind === 'room') {
          const v = a.value as string;
          if (v.endsWith('*')) {
            if (![...this.rooms].some((r) => r.startsWith(v.slice(0, -1)))) this.error(path, `no room id starts with "${v.slice(0, -1)}"`);
          } else if (!this.rooms.has(v)) this.error(path, `unknown room "${v}".${suggest(v, this.rooms)}`);
        }
      }
    }
  }

  room(value: unknown, path: string) {
    if (!isStr(value)) { this.error(path, 'must be a room id'); return; }
    if (!this.rooms.has(value)) this.error(path, `unknown room "${value}".${suggest(value, this.rooms)}`);
  }

  item(value: unknown, path: string) {
    if (!isStr(value)) { this.error(path, 'must be an item id'); return; }
    if (!this.items.has(value)) this.error(path, `unknown item "${value}".${suggest(value, this.items)}`);
  }

  flag(value: unknown, path: string, setting: boolean) {
    if (!isStr(value) || !isSafeName(value)) {
      this.error(path, RESERVED_NAMES.has(String(value)) ? `"${String(value)}" is a reserved word of the language and cannot be a flag name` : `must be a flag name (letters, digits, _ and -; at most ${LIMITS.id} characters)`);
      return;
    }
    if (setting) this.flagsSet.add(value);
    else if (!this.flagsUsed.has(value)) this.flagsUsed.set(value, path);
  }

  /** One or many strings. */
  oneOrMany(value: unknown, path: string, each: (v: unknown, p: string) => void, max: number = LIMITS.list) {
    if (isList(value)) {
      if (value.length === 0) this.error(path, 'must not be an empty list');
      if (!this.cap(value, max, path, 'entries')) return;
      value.forEach((v, i) => each(v, `${path}[${i}]`));
    } else each(value, path);
  }

  /** A list of words the player might type. `$name` pulls in a list from `words`. */
  wordList(value: unknown, path: string, max: number = LIMITS.list) {
    if (!isList(value) || value.length === 0) { this.error(path, 'must be a list of words, like [door, "steel door"]'); return; }
    if (!this.cap(value, max, path, 'words')) return;
    value.forEach((w, i) => {
      const p = `${path}[${i}]`;
      if (typeof w !== 'string') { this.error(p, 'must be text (put numbers in quotes)'); return; }
      if (w.startsWith('$')) {
        if (!this.words.has(w.slice(1))) this.error(p, `no word list called "${w.slice(1).slice(0, 80)}".${suggest(w.slice(1).slice(0, 80), this.words.keys())}`);
      } else if (w.length > LIMITS.word) {
        this.error(p, `is ${w.length} characters long; the limit is ${LIMITS.word}`);
      } else if (!WORD.test(w)) {
        this.error(p, `"${w}" can never match what a player types: use lower case letters, digits and single spaces only`);
      }
    });
  }

  // ── actions ───────────────────────────────────────────────────────────

  actions(value: unknown, path: string, where: 'normal' | 'look' | 'enter' = 'normal') {
    if (!isList(value)) { this.error(path, 'must be a list of actions'); return; }
    if (!this.cap(value, LIMITS.actions, path, 'actions')) return;
    value.forEach((e, i) => this.action(e, `${path}[${i}]`, where));
  }

  action(entry: unknown, path: string, where: 'normal' | 'look' | 'enter' = 'normal') {
    if (!isObj(entry)) { this.error(path, 'an action must be a key and a value, like "say: Hello" or "set: unlocked"'); return; }
    const ops = Object.keys(entry).filter((k) => k !== 'if' && k !== 'stop');
    if (has(entry, 'if')) this.cond(entry.if, `${path}.if`);
    if (has(entry, 'stop') && entry.stop !== true) this.error(`${path}.stop`, 'must be true');
    if (ops.length === 0) {
      if (entry.stop !== true) this.error(path, 'does nothing: add an action such as say or set');
      return;
    }
    if (ops.length > 1) { this.error(path, `has ${ops.length} actions (${ops.join(', ')}); write one per list item`); return; }
    const op = ops[0];
    this.op(op, entry[op], `${path}.${op}`, where);
  }

  /** Check one action (also used for a rule's single-action shorthand). */
  op(op: string, arg: unknown, path: string, where: 'normal' | 'look' | 'enter' = 'normal') {
    if (!ALL_OPS.includes(op)) { this.error(path, `unknown action "${op}".${suggest(op, ALL_OPS)} (actions: ${ALL_OPS.join(', ')})`); return; }
    if (where === 'look' && !LOOK_OPS.includes(op)) { this.error(path, `"${op}" is not allowed in a look list: looking must not change anything (allowed: ${LOOK_OPS.join(', ')})`); return; }
    if (where === 'enter' && ON_ENTER_BANNED.includes(op)) { this.error(path, `"${op}" is not allowed in onEnter (it could send the player round in circles)`); return; }
    if (SAY_OPS.includes(op)) { this.lines(arg, path); return; }
    switch (op) {
      case 'gap':
        if (arg !== true && !(isInt(arg) && arg > 0 && arg <= LIMITS.gap)) this.error(path, `use "gap: true" (or a number of blank lines, 1 to ${LIMITS.gap})`);
        break;
      case 'set': this.oneOrMany(arg, path, (v, p) => this.flag(v, p, true)); break;
      case 'clear': this.oneOrMany(arg, path, (v, p) => this.flag(v, p, false)); break;
      case 'give': case 'drop': this.oneOrMany(arg, path, (v, p) => this.item(v, p)); break;
      case 'go': case 'move': this.room(arg, path); break;
      case 'mode':
        if (!isStr(arg) || !MODES.includes(arg)) this.error(path, `must be one of ${MODES.join(', ')}`);
        break;
      case 'puzzle': case 'reset': case 'show': {
        const need = op === 'puzzle' ? 'act' : op;
        if (!isStr(arg) || !this.puzzles.has(arg)) { this.error(path, `unknown puzzle "${String(arg)}".${isStr(arg) ? suggest(arg, this.puzzles.keys()) : ''}`); break; }
        const p = this.puzzles.get(arg);
        const type = isObj(p) && isStr(p.type) ? p.type : undefined;
        const kind = type !== undefined && has(KINDS, type) ? KINDS[type] : undefined;
        if (kind && !(kind as unknown as Record<string, unknown>)[need]) this.error(path, `a ${String(type)} puzzle does not support "${op}"`);
        break;
      }
      case 'look':
        if (arg !== true) this.error(path, 'use "look: true"');
        break;
      case 'glyph':
        if (arg !== true) { this.error(path, 'use "glyph: true"'); break; }
        if (!has(this.d, 'glyph')) { this.error(path, 'this chapter has no glyph: key, so there is no glyph to award (add a "glyph:" section at the top level, see "Glyphs and seals")'); break; }
        this.glyphActions.push({ path, snippet: /^snippets\.([^.[]+)/.exec(path)?.[1] });
        break;
      case 'run':
        if (!isStr(arg) || !this.snippets.has(arg)) { this.error(path, `unknown snippet "${String(arg)}".${isStr(arg) ? suggest(arg, this.snippets.keys()) : ''}`); break; }
        this.runSnippets.add(arg);
        if (where === 'look') this.fromLook.push([arg, path]);
        if (where === 'enter') this.fromEnter.push([arg, path]);
        break;
    }
  }

  // ── rules ─────────────────────────────────────────────────────────────

  rules(value: unknown, path: string) {
    if (!isList(value)) { this.error(path, 'must be a list of rules'); return; }
    if (!this.cap(value, LIMITS.rulesEach, path, 'rules')) return;
    this.rulesCount += value.length;
    if (this.rulesCount > LIMITS.rulesTotal) {
      // Say it once, at the list that crosses the line, and stop looking at more rules.
      if (this.rulesCount - value.length <= LIMITS.rulesTotal) this.error(path, `the chapter has more than ${LIMITS.rulesTotal} rules in all; the limit is ${LIMITS.rulesTotal}`);
      return;
    }
    value.forEach((r, i) => this.rule(r, `${path}[${i}]`));
  }

  rule(entry: unknown, path: string) {
    if (!isObj(entry)) { this.error(path, 'a rule must be a set of keys, like "nouns: [door]"'); return; }
    if (has(entry, 'include')) {
      if (Object.keys(entry).length > 1) this.error(path, 'an include entry must stand alone');
      if (!isStr(entry.include) || !this.rulesets.has(entry.include)) this.error(`${path}.include`, `unknown ruleset "${String(entry.include)}".${isStr(entry.include) ? suggest(entry.include, this.rulesets) : ''}`);
      return;
    }
    const keys = Object.keys(entry);
    const ops = keys.filter((k) => !MATCH_KEYS.includes(k) && k !== 'do');
    for (const k of ops) if (!ALL_OPS.includes(k)) this.error(`${path}.${k}`, `unknown key.${suggest(k, [...MATCH_KEYS, 'do', ...ALL_OPS])} (a rule uses ${MATCH_KEYS.join(', ')}, then do: or one action)`);
    const real = ops.filter((k) => ALL_OPS.includes(k));
    if (has(entry, 'do')) {
      if (real.length) this.error(path, `has "do" and also ${real.join(', ')}: use one or the other`);
      this.actions(entry.do, `${path}.do`);
    } else if (real.length === 0) this.error(path, 'does nothing: add "do:" with actions, or one action like "say: ..."');
    else if (real.length > 1) this.error(path, `has ${real.length} actions written directly (${real.join(', ')}); put them in a "do:" list`);
    else this.op(real[0], entry[real[0]], `${path}.${real[0]}`);

    if (has(entry, 'verbs')) this.oneOrMany(entry.verbs, `${path}.verbs`, (v, p) => this.verb(v, p), LIMITS.verbs);
    for (const k of ['nouns', 'with', 'answers']) if (has(entry, k)) this.wordList(entry[k], `${path}.${k}`);
    if (has(entry, 'either')) {
      const e = entry.either;
      if (isList(e) && e.length && e.every(isList)) {
        if (this.cap(e, LIMITS.eitherGroups, `${path}.either`, 'groups')) e.forEach((g, i) => this.wordList(g, `${path}.either[${i}]`));
      } else this.wordList(e, `${path}.either`);
    }
    if (has(entry, 'dir')) {
      this.oneOrMany(entry.dir, `${path}.dir`, (v, p) => {
        if (!isStr(v) || !DIRECTIONS.includes(v)) this.error(p, `must be one of ${DIRECTIONS.join(', ')}`);
      }, DIRECTIONS.length);
    }
    if (has(entry, 'code')) {
      if (typeof entry.code === 'number') this.error(`${path}.code`, 'put the code in quotes (like "1234") so it stays text');
      else if (!isStr(entry.code) || !/^\d+$/.test(entry.code)) this.error(`${path}.code`, 'must be text made of digits, like "1234"');
      else if (entry.code.length > LIMITS.code) this.error(`${path}.code`, `has ${entry.code.length} digits; the limit is ${LIMITS.code}`);
    }
    if (has(entry, 'digits') && !(isInt(entry.digits) && entry.digits >= 0 && entry.digits <= LIMITS.code)) this.error(`${path}.digits`, `must be a whole number from 0 to ${LIMITS.code}`);
    if (has(entry, 'noObj') && entry.noObj !== true) this.error(`${path}.noObj`, 'must be true');
    if (has(entry, 'if')) this.cond(entry.if, `${path}.if`);
  }

  /** A verb in a rule must be one the game can produce, in lower case. */
  verb(v: unknown, path: string) {
    if (!isStr(v)) { this.error(path, 'must be a verb'); return; }
    if (v.length > LIMITS.word) { this.error(path, `is ${v.length} characters long; the limit is ${LIMITS.word}`); return; }
    if (v !== v.toLowerCase()) {
      this.error(path, `"${v}" must be lower case: the game lower-cases what the player types, so "${v}" could never match. Use "${v.toLowerCase()}"`);
      return;
    }
    const syn = verbSynonym(v);
    if (syn) { this.error(path, `"${v}" is understood as "${syn}", so a rule on it would never fire. Use "${syn}"`); return; }
    if (GLOBAL_VERBS.includes(v)) { this.error(path, `"${v}" is handled by the game itself before any room sees it, so a rule on it would never fire`); return; }
    if (!this.verbs.has(v)) {
      this.error(path, `unknown verb "${v}".${suggest(v, this.verbs)} (verbs: ${[...this.verbs].join(', ')}. For a word the game does not know, such as "kick", list it under extra_verbs at the top of the file.)`);
    }
  }

  // ── sections ──────────────────────────────────────────────────────────

  run() {
    const d = this.d;
    if (!isObj(d)) { this.error('', 'the file must be a set of keys (chapter, title, rooms, ...)'); return; }

    // First the size of the whole thing, before anything walks into it.
    let size: number;
    try { size = JSON.stringify(d).length; } catch { this.error('', 'must be plain data (text, numbers, lists and keyed entries), with no repeated or looping references'); return; }
    if (size > LIMITS.chapterChars) { this.error('', `is ${size} characters of data; the limit is ${LIMITS.chapterChars}. Split the story into more chapters`); return; }

    this.unknownKeys(d, TOP_KEYS, '');

    // Collect every id first, so references can be checked in any order.
    for (const [what, name, section, into] of [
      ['room', 'rooms', d.rooms, this.rooms], ['item', 'items', d.items, this.items], ['ruleset', 'rulesets', d.rulesets, this.rulesets],
    ] as const) {
      if (!isObj(section)) continue;
      for (const k of Object.keys(section)) { into.add(k); this.id(k, what, name); }
    }
    this.snippets = entries(d.snippets);
    this.puzzles = entries(d.puzzles);
    this.words = entries(d.words);
    for (const [what, name, m] of [['snippet', 'snippets', this.snippets], ['puzzle', 'puzzles', this.puzzles], ['word list', 'words', this.words]] as const) {
      for (const k of m.keys()) this.id(k, what, name);
    }
    for (const [what, count, max, path] of [
      ['rooms', this.rooms.size, LIMITS.rooms, 'rooms'], ['items', this.items.size, LIMITS.items, 'items'],
      ['snippets', this.snippets.size, LIMITS.snippets, 'snippets'], ['rulesets', this.rulesets.size, LIMITS.rulesets, 'rulesets'],
      ['puzzles', this.puzzles.size, LIMITS.puzzles, 'puzzles'], ['word lists', this.words.size, LIMITS.wordLists, 'words'],
    ] as const) {
      if (count > max) this.error(path, `has ${count} ${what}; the limit is ${max}`);
    }
    if (this.rooms.size > LIMITS.rooms || this.items.size > LIMITS.items || this.snippets.size > LIMITS.snippets
      || this.rulesets.size > LIMITS.rulesets || this.puzzles.size > LIMITS.puzzles || this.words.size > LIMITS.wordLists) return;

    // Extra verbs the chapter reacts to (words the game does not know by itself).
    if (has(d, 'extra_verbs')) this.extraVerbs(d.extra_verbs);

    // Header.
    if (!isInt(d.chapter) || d.chapter < 1 || d.chapter > 100_000) this.error('chapter', 'must be a whole number, 1 or more');
    this.text(d.title, 'title');
    this.text(d.blurb, 'blurb');
    if (!isInt(d.par) || d.par < 1 || d.par > 1_000_000) this.error('par', 'must be a whole number: the move count to beat for the top rank');
    if (has(d, 'intro')) {
      this.lines(d.intro, 'intro');
      if (isList(d.intro)) this.cap(d.intro, LIMITS.intro, 'intro', 'lines');
    } else this.error('intro', 'missing: the lines shown when the chapter starts');

    this.start(d.start);
    this.section('items', d.items, (id, v, p) => this.itemDef(v, p), true);
    this.section('words', d.words, (id, v, p) => this.wordDef(v, p), true);
    this.section('snippets', d.snippets, (id, v, p) => this.actions(v, p), true);
    this.section('rulesets', d.rulesets, (id, v, p) => this.rulesetDef(v, p), true);
    this.section('puzzles', d.puzzles, (id, v, p) => this.puzzleDef(v, p), true);
    this.section('rooms', d.rooms, (id, v, p) => this.roomDef(v, p));
    this.hints(d.hints);
    this.win(d.win);
    this.solution(d.solution);
    this.glyph(d.glyph);

    // Things that need the whole file.
    for (const [flag, where] of this.flagsUsed) {
      if (!this.flagsSet.has(flag)) this.error(where, `flag "${flag}" is used here but never set anywhere in this chapter.${suggest(flag, this.flagsSet)}`);
    }
    this.glyphReachable();
    this.snippetLoops();
    this.rulesetLoops(d);
    this.lookSafety();
    this.enterSafety();
    const kinds = (type: string) => [...this.puzzles].filter(([, p]) => isObj(p) && p.type === type);
    const quizzes = kinds('terminal-quiz');
    if (quizzes.length > 1) this.error(`puzzles.${quizzes[1][0]}`, 'a chapter can have only one terminal-quiz');
    const patrols = kinds('patrol');
    if (patrols.length > 1) this.error(`puzzles.${patrols[1][0]}`, 'a chapter can have only one patrol (they would share one position)');
  }

  extraVerbs(v: unknown) {
    if (!isList(v)) { this.error('extra_verbs', 'must be a list of words, like [kick, push]'); return; }
    if (!this.cap(v, LIMITS.extraVerbs, 'extra_verbs', 'words')) return;
    v.forEach((w, i) => {
      const p = `extra_verbs[${i}]`;
      if (!isStr(w) || !EXTRA_VERB.test(w) || w.length > LIMITS.word) { this.error(p, 'must be one lower case word (letters only)'); return; }
      const syn = verbSynonym(w);
      if (syn) this.error(p, `"${w}" is already understood as "${syn}"`);
      else if (KNOWN_VERBS.includes(w) || GLOBAL_VERBS.includes(w)) this.error(p, `"${w}" is already a verb the game knows`);
      else this.verbs.add(w);
    });
  }

  section(name: string, value: unknown, each: (id: string, v: unknown, path: string) => void, optional = false) {
    if (value === undefined) { if (!optional) this.error(name, 'missing'); return; }
    if (!isObj(value)) { this.error(name, 'must be a set of named entries'); return; }
    if (!optional && Object.keys(value).length === 0) this.error(name, 'must not be empty');
    for (const [id, v] of Object.entries(value)) each(id, v, `${name}.${id}`);
  }

  start(v: unknown) {
    if (!isObj(v)) { this.error('start', 'missing: where the player begins (room, flags, inv)'); return; }
    this.unknownKeys(v, ['room', 'flags', 'inv'], 'start');
    this.room(v.room, 'start.room');
    if (v.flags !== undefined) {
      if (!isList(v.flags)) this.error('start.flags', 'must be a list of flag names');
      else if (this.cap(v.flags, LIMITS.startFlags, 'start.flags', 'flags')) v.flags.forEach((f, i) => this.flag(f, `start.flags[${i}]`, true));
    }
    if (v.inv !== undefined) {
      if (!isList(v.inv)) this.error('start.inv', 'must be a list of item ids');
      else if (this.cap(v.inv, LIMITS.startInv, 'start.inv', 'items')) v.inv.forEach((f, i) => this.item(f, `start.inv[${i}]`));
    }
  }

  itemDef(v: unknown, path: string) {
    if (!isObj(v)) { this.error(path, 'must have name, aliases and desc'); return; }
    this.unknownKeys(v, ['name', 'aliases', 'desc'], path);
    this.text(v.name, `${path}.name`);
    this.wordList(v.aliases, `${path}.aliases`, LIMITS.aliases);
    this.lines(v.desc, `${path}.desc`);
  }

  wordDef(v: unknown, path: string) {
    if (!isList(v) || v.length === 0) { this.error(path, 'must be a list of words'); return; }
    if (!this.cap(v, LIMITS.list, path, 'words')) return;
    v.forEach((w, i) => {
      if (typeof w === 'string' && w.length > LIMITS.word) this.error(`${path}[${i}]`, `is ${w.length} characters long; the limit is ${LIMITS.word}`);
      else if (typeof w !== 'string' || !WORD.test(w)) this.error(`${path}[${i}]`, `"${String(w)}" can never match what a player types: use lower case letters, digits and single spaces only`);
    });
  }

  rulesetDef(v: unknown, path: string) {
    if (!isObj(v)) { this.error(path, 'must have rules (and optionally if)'); return; }
    this.unknownKeys(v, ['if', 'rules'], path);
    if (has(v, 'if')) this.cond(v.if, `${path}.if`);
    this.rules(v.rules, `${path}.rules`);
  }

  puzzleDef(v: unknown, path: string) {
    if (!isObj(v)) { this.error(path, 'must be a puzzle with a type'); return; }
    const type = v.type;
    if (!isStr(type) || !has(KINDS, type)) {
      this.error(`${path}.type`, `unknown puzzle type "${isStr(type) && type.length < 60 ? type : String(type).slice(0, 60)}".${isStr(type) ? suggest(type, Object.keys(KINDS)) : ''} (types: ${Object.keys(KINDS).join(', ')})`);
      return;
    }
    const kind = KINDS[type];
    this.unknownKeys(v, ['type', ...kind.keys], path);
    kind.check(v, path, this);
  }

  roomDef(v: unknown, path: string) {
    if (!isObj(v)) { this.error(path, 'must be a room'); return; }
    this.unknownKeys(v, ['area', 'look', 'onEnter', 'include', 'rules', 'exits', 'blocked'], path);
    this.text(v.area, `${path}.area`);
    if (!isList(v.look) || v.look.length === 0) this.error(`${path}.look`, 'must be a list of lines that describe the room');
    else this.actions(v.look, `${path}.look`, 'look');
    if (has(v, 'onEnter')) this.actions(v.onEnter, `${path}.onEnter`, 'enter');
    if (has(v, 'include')) {
      if (!isList(v.include)) this.error(`${path}.include`, 'must be a list of ruleset names');
      else if (this.cap(v.include, LIMITS.list, `${path}.include`, 'rulesets')) {
        v.include.forEach((n, i) => { if (!isStr(n) || !this.rulesets.has(n)) this.error(`${path}.include[${i}]`, `unknown ruleset "${String(n)}".${isStr(n) ? suggest(n, this.rulesets) : ''}`); });
      }
    }
    if (has(v, 'rules')) this.rules(v.rules, `${path}.rules`);
    if (has(v, 'exits')) {
      if (!isObj(v.exits)) this.error(`${path}.exits`, 'must map directions to rooms, like "north: hall"');
      else {
        for (const [dir, to] of Object.entries(v.exits)) {
          const p = `${path}.exits.${dir}`;
          if (!DIRECTIONS.includes(dir)) this.error(p, `"${dir}" is not a direction (${DIRECTIONS.join(', ')})`);
          if (isObj(to)) {
            this.unknownKeys(to, ['to', 'if', 'else'], p);
            this.room(to.to, `${p}.to`);
            if (has(to, 'if')) this.cond(to.if, `${p}.if`);
            if (has(to, 'else')) this.text(to.else, `${p}.else`);
          } else this.room(to, p);
        }
      }
    }
    if (has(v, 'blocked')) this.text(v.blocked, `${path}.blocked`);
  }

  hints(v: unknown) {
    if (!isList(v) || v.length === 0) { this.error('hints', 'must be a list of hint stages (the first one whose "if" holds is used)'); return; }
    if (!this.cap(v, LIMITS.hints, 'hints', 'hint stages')) return;
    const seen = new Set<string>();
    v.forEach((h, i) => {
      const p = `hints[${i}]`;
      if (!isObj(h)) { this.error(p, 'must have id, if and lines'); return; }
      this.unknownKeys(h, ['id', 'if', 'lines'], p);
      if (!isStr(h.id)) this.error(`${p}.id`, 'must be text. Keep it the same forever once released: saved games remember it');
      else {
        if (h.id.length > LIMITS.id || !HINT_ID.test(h.id)) this.error(`${p}.id`, `"${h.id.slice(0, 80)}" must be lower case letters, digits and hyphens only (at most ${LIMITS.id} characters), like "fuse-hot"`);
        else if (RESERVED_HINT_IDS.has(h.id)) this.error(`${p}.id`, `"${h.id}" is reserved (the game uses it itself, or it is a reserved word of the language)`);
        if (seen.has(h.id)) this.error(`${p}.id`, `"${h.id.slice(0, 80)}" is used twice`);
        seen.add(h.id);
      }
      if (has(h, 'if')) this.cond(h.if, `${p}.if`);
      if (!isList(h.lines) || h.lines.length === 0) this.error(`${p}.lines`, 'must be a list of hints, gentlest first');
      else if (this.cap(h.lines, LIMITS.hintLines, `${p}.lines`, 'hints')) h.lines.forEach((l, j) => this.text(l, `${p}.lines[${j}]`));
    });
  }

  win(v: unknown) {
    if (v === undefined) return;
    if (!isObj(v)) { this.error('win', 'must have title, lines and/or area'); return; }
    this.unknownKeys(v, ['title', 'lines', 'area'], 'win');
    if (has(v, 'title')) this.text(v.title, 'win.title');
    if (has(v, 'lines')) this.lines(v.lines, 'win.lines');
    if (has(v, 'area')) this.text(v.area, 'win.area');
  }

  solution(v: unknown) {
    if (v === undefined) return;
    this.commandList(v, 'solution');
  }

  /** A list of commands the tests play: typed commands, or { solve: puzzle_id }. Used for `solution` and for a glyph's `steps`. */
  commandList(v: unknown, path: string) {
    if (!isList(v)) { this.error(path, 'must be a list of commands'); return; }
    if (!this.cap(v, LIMITS.solution, path, 'commands')) return;
    v.forEach((c, i) => {
      const p = `${path}[${i}]`;
      if (isStr(c)) {
        if (c.length > LIMITS.command) this.error(p, `is ${c.length} characters long; the limit is ${LIMITS.command}`);
        return;
      }
      if (isObj(c) && isStr(c.solve)) {
        const pz = this.puzzles.get(c.solve);
        if (!isObj(pz) || (pz.type !== 'slide' && pz.type !== 'wires' && pz.type !== 'terminal-quiz')) this.error(p, `"${c.solve.slice(0, 80)}" is not a slide or wires puzzle (or a terminal-quiz)`);
        return;
      }
      this.error(p, 'must be a command ("say hello") or { solve: puzzle_id }');
    });
  }

  /**
   * The chapter's glyph: the mark and letter the player finds, the lines shown when they find it, and
   * (for the tests only, like `solution`) the commands that find it and where in the solution to play them.
   */
  glyph(v: unknown) {
    if (v === undefined) return;
    if (!isObj(v)) { this.error('glyph', 'must have mark, letter, found (and for the tests: steps, after)'); return; }
    this.unknownKeys(v, ['mark', 'letter', 'found', 'steps', 'after'], 'glyph');
    if (!isStr(v.mark) || [...v.mark].length !== 1 || /\s/.test(v.mark)) this.error('glyph.mark', 'must be one character that is not a space, like "☼"');
    if (!isStr(v.letter) || !GLYPH_LETTER.test(v.letter)) this.error('glyph.letter', 'must be one capital letter, A to Z');
    if (!has(v, 'found')) this.error('glyph.found', 'missing: the lines shown when the player finds the glyph');
    else this.lines(v.found, 'glyph.found');
    // The released game leaves `steps` and `after` out (they are answers), so they are checked when they are there.
    // tests/chapters.test.ts insists on them in the chapter file itself.
    if (has(v, 'steps')) {
      if (isList(v.steps) && v.steps.length === 0) this.error('glyph.steps', 'must not be an empty list: the commands that find the glyph');
      else this.commandList(v.steps, 'glyph.steps');
    }
    if (has(v, 'after')) {
      const n = isList(this.d.solution) ? this.d.solution.length : 0;
      if (!isInt(v.after) || v.after < 0 || v.after > n) this.error('glyph.after', `must be a whole number from 0 to ${n} (the number of solution commands played before the steps)`);
    }
    if (has(v, 'steps') !== has(v, 'after')) this.error(has(v, 'steps') ? 'glyph.after' : 'glyph.steps', 'steps and after go together: write both, or neither');
  }

  /** A chapter with a glyph must have a `glyph: true` action that can happen. */
  glyphReachable() {
    if (!has(this.d, 'glyph')) return;
    const live = this.glyphActions.filter((a) => a.snippet === undefined || this.runSnippets.has(a.snippet));
    if (live.length === 0) this.error('glyph', 'the chapter has a glyph but nothing awards it: add the action "glyph: true" to a rule (or to a snippet that a rule runs)');
  }

  // ── whole-file checks ─────────────────────────────────────────────────

  /** The snippets each snippet runs. */
  runLinks(): Map<string, Set<string>> {
    const links = new Map<string, Set<string>>();
    for (const [name, list] of this.snippets) {
      const set = new Set<string>();
      if (isList(list)) for (const e of list) if (isObj(e) && isStr(e.run)) set.add(e.run);
      links.set(name, set);
    }
    return links;
  }

  /** Report any loop in a graph of names (a -> b -> a). */
  loops(links: Map<string, Set<string>>, report: (name: string, trail: string[]) => void) {
    const state = new Map<string, 1 | 2>();
    const visit = (n: string, trail: string[]) => {
      if (state.get(n) === 2) return;
      if (state.get(n) === 1) { report(n, [...trail, n]); return; }
      state.set(n, 1);
      for (const m of links.get(n) ?? []) if (links.has(m)) visit(m, [...trail, n]);
      state.set(n, 2);
    };
    for (const n of links.keys()) visit(n, []);
  }

  snippetLoops() {
    this.loops(this.runLinks(), (n, trail) => this.error(`snippets.${n}`, `runs itself in a loop: ${trail.join(' -> ')}`));
  }

  /** A ruleset that includes itself, directly or through others, would never finish. */
  rulesetLoops(d: Data) {
    const links = new Map<string, Set<string>>();
    if (isObj(d.rulesets)) {
      for (const [name, rs] of Object.entries(d.rulesets)) {
        const set = new Set<string>();
        if (isObj(rs) && isList(rs.rules)) for (const e of rs.rules) if (isObj(e) && isStr(e.include)) set.add(e.include);
        links.set(name, set);
      }
    }
    this.loops(links, (n, trail) => this.error(`rulesets.${n}`, `includes itself in a loop: ${trail.join(' -> ')}`));
  }

  /** The first operation (matching `bad`) a snippet performs, following the snippets it runs. */
  findOp(name: string, bad: (op: string) => boolean, seen = new Set<string>()): string | undefined {
    if (seen.has(name)) return undefined;
    seen.add(name);
    const list = this.snippets.get(name);
    if (!isList(list)) return undefined;
    for (const e of list) {
      if (!isObj(e)) continue;
      for (const k of Object.keys(e)) {
        if (k === 'if' || k === 'stop') continue;
        if (k === 'run' && isStr(e.run)) { const r = this.findOp(e.run, bad, seen); if (r) return r; }
        if (bad(k)) return k;
      }
    }
    return undefined;
  }

  /** A snippet run from a look list may only describe, never change anything. */
  lookSafety() {
    for (const [name, path] of this.fromLook) {
      const b = this.findOp(name, (op) => op !== 'run' && !LOOK_OPS.includes(op));
      if (b) this.error(path, `snippet "${name}" is used to describe a room but contains "${b}", and looking must not change anything`);
    }
  }

  /** A snippet run from onEnter must not move the player, or rooms could send the player round in circles. */
  enterSafety() {
    for (const [name, path] of this.fromEnter) {
      const b = this.findOp(name, (op) => ON_ENTER_BANNED.includes(op));
      if (b) this.error(path, `snippet "${name}" is run from onEnter but contains "${b}" (directly or through another snippet), which could send the player round in circles`);
    }
  }
}

/** Every problem in a chapter file (an empty list means it is fine). */
export function validateChapter(data: unknown, file = 'chapter'): ChapterIssue[] {
  if (isObj(data) && has(data, 'variants')) return validateLayouts(data, file);
  const v = new Validator(file, data as Data);
  v.run();
  return v.issues;
}

/**
 * A chapter with `variants:` is checked once per layout, with that layout's values filled in
 * (so a wiring grid, a code or a route is proven right for every layout, not just A).
 * A problem every layout has is reported once; one only some layouts have says which.
 */
function validateLayouts(data: Data, file: string): ChapterIssue[] {
  let size: number;
  try { size = JSON.stringify(data).length; } catch { return [{ file, path: '', message: 'must be plain data (text, numbers, lists and keyed entries), with no repeated or looping references' }]; }
  if (size > LIMITS.chapterChars) return [{ file, path: '', message: `is ${size} characters of data; the limit is ${LIMITS.chapterChars}. Split the story into more chapters` }];
  const own = variantProblems(data);
  if (own.length) return own.map((p) => ({ file, path: p.path, message: p.message }));

  const count = variantCount(data);
  const extra = variantFlags(data);
  const found = new Map<string, { issue: ChapterIssue; layouts: string[] }>();
  for (let i = 0; i < count; i++) {
    const problems: { path: string; message: string }[] = [];
    const resolved = resolveVariant(data, i, problems);
    const v = new Validator(file, resolved, extra);
    v.run();
    const issues = [...v.issues, ...problems.map((p) => ({ file, path: p.path, message: p.message }))];
    for (const issue of issues) {
      const key = `${issue.path}\u0000${issue.message}`;
      const hit = found.get(key);
      if (hit) hit.layouts.push(variantLetter(i)); else found.set(key, { issue, layouts: [variantLetter(i)] });
    }
  }
  return [...found.values()].map(({ issue, layouts }) => (layouts.length === count ? issue : { ...issue, message: `${issue.message} (in layout ${layouts.join(', ')})` }));
}

/** Throws a ChapterError listing every problem, or returns quietly. */
export function assertChapter(data: unknown, file = 'chapter'): void {
  const issues = validateChapter(data, file);
  if (issues.length) throw new ChapterError(issues);
}
