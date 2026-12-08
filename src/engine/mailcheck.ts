// Checks a mail file (mail/*.yaml) before the game will touch it, the way
// validate.ts checks a chapter. Every problem says which file, where in it, and
// what is wrong. Used by the build (vite.config.ts) and by the tests.
//
// This file must stay free of browser and Node code: it runs in both.

import type { ChapterIssue } from './validate.ts';
import {
  MAIL_TYPES, RANK_NAMES, TAGS, MESSAGE_TAGS, TAG_RE, fillTags, wordsOf, normaliseAnswer, isPreformatted,
  type MailType,
} from './mail.ts';
import { reservedFile } from './dos.ts';

/** What the checker needs to know about a chapter: it must exist, and how short a win can be. */
export interface ChapterFacts {
  /** Commands in the chapter's own `solution`, the shortest known win. */
  minMoves?: number;
  par?: number;
}
export interface MailContext { chapters: Record<number, ChapterFacts> }

/** The generator needs enough in each pool that a year of days does not feel like a loop. */
export const MINIMUMS = { storyDays: 30, riddles: 40, challenges: 6, hunts: 10, lore: 10 } as const;

/**
 * The longest line that cannot be reflowed: a preformatted line (indented, a list item, a table) keeps its
 * own line, so it must fit the mail screen's real text width (the menu's inner width, 58). Prose is joined and
 * wrapped again to whatever width the screen has, so it may be written longer, up to MAX_PROSE.
 */
export const MAX_LINE = 58;
export const MAX_PROSE = 76;
/** A pool entry id: a stable name, never reused. */
export const ID_RE = /^[a-z][a-z0-9-]{1,23}$/;
const MAX_LINES = 30;
/** The longest screensaver line. */
export const SAVER_MAX = 60;
const MAX_FILE = 200_000;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isList = (v: unknown): v is unknown[] => Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

const FOLDER = /^[A-Z0-9_]{1,8}$/;
const FILE_NAME = /^[A-Z0-9_]{1,8}\.[A-Z0-9]{1,3}$/;
const BASE = /^[A-Z0-9_]{1,4}$/;
const EXT = /^[A-Z0-9]{1,3}$/;

class Check {
  issues: ChapterIssue[] = [];
  constructor(private source: string, private ctx: MailContext) {}
  err(path: string, message: string) { this.issues.push({ file: this.source, path, message }); }

  keys(o: Record<string, unknown>, allowed: string[], path: string) {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) this.err(`${path}.${k}`, `unknown key "${k}"; allowed here: ${allowed.join(', ')}`);
  }

  /** A list of text lines that fit the screen. `fileTag` says whether <FILE> makes sense here. */
  lines(v: unknown, path: string, opts: { allowEmpty?: boolean; fileTag?: boolean; max?: number; reflow?: boolean } = {}) {
    if (!isList(v) || (!opts.allowEmpty && v.length === 0)) { this.err(path, 'must be a list of lines'); return; }
    if (v.length > MAX_LINES) this.err(path, `has ${v.length} lines; the limit is ${MAX_LINES}`);
    v.forEach((l, i) => {
      // Message text is reflowed to the screen, so only a line that keeps its own break has to be short.
      const max = opts.max ?? (opts.reflow && isStr(l) && !isPreformatted(l) ? MAX_PROSE : MAX_LINE);
      this.text(l, `${path}[${i}]`, { fileTag: opts.fileTag, line: true, max });
    });
  }

  /** One string: known tags only, and short enough for the screen once the tags are filled in. */
  text(v: unknown, path: string, opts: { fileTag?: boolean; line?: boolean; max?: number } = {}) {
    if (!isStr(v)) { this.err(path, 'must be text'); return; }
    for (const m of v.matchAll(TAG_RE)) {
      const t = m[1];
      const ok = t in TAGS || t === 'DAY' || (t === 'FILE' && opts.fileTag);
      if (!ok) this.err(path, `<${t}> is not a tag you can use here (allowed: ${[...Object.keys(TAGS), 'DAY', ...(opts.fileTag ? ['FILE'] : [])].map((x) => `<${x}>`).join(' ')})`);
    }
    const shown = fillTags(v, { DAY: '9999', FILE: 'XXXXXXXX.XXX' });
    const max = opts.max ?? MAX_LINE;
    if (shown.length > max) this.err(path, `is ${shown.length} characters long; the limit is ${max}`);
    if (/[\t\r\n]/.test(v)) this.err(path, 'must not contain tabs or line breaks (use one list item per line)');
  }

  answers(v: unknown, path: string) {
    if (!isList(v) || v.length === 0) { this.err(path, 'must be a list with at least one accepted answer'); return false; }
    let ok = true;
    v.forEach((a, i) => {
      if (!isStr(a) || !normaliseAnswer(a)) { this.err(`${path}[${i}]`, 'must be text with at least one letter or digit'); ok = false; }
    });
    return ok;
  }

  goal(v: unknown, chapter: unknown, path: string) {
    if (!isObj(v)) { this.err(path, 'must be a goal: moves, no_hints, seconds and/or rank'); return; }
    this.keys(v, ['moves', 'no_hints', 'seconds', 'rank'], path);
    if (!['moves', 'no_hints', 'seconds', 'rank'].some((k) => k in v)) this.err(path, 'needs at least one of moves, no_hints, seconds, rank');
    const facts = isInt(chapter) ? this.ctx.chapters[chapter] : undefined;
    const minMoves = Math.max(1, facts?.minMoves ?? 1);
    if ('moves' in v) {
      if (!isInt(v.moves) || v.moves < 1) this.err(`${path}.moves`, 'must be a whole number, 1 or more');
      else if (v.moves < minMoves) this.err(`${path}.moves`, `${v.moves} is impossible: chapter ${chapter}'s own solution takes ${minMoves} moves`);
    }
    if ('no_hints' in v && v.no_hints !== true) this.err(`${path}.no_hints`, 'must be true (leave it out for "hints allowed")');
    if ('seconds' in v) {
      if (!isInt(v.seconds) || v.seconds < 30 || v.seconds > 7200) this.err(`${path}.seconds`, 'must be a whole number from 30 to 7200');
    }
    if ('rank' in v) {
      if (!isStr(v.rank) || !(RANK_NAMES as readonly string[]).includes(v.rank)) this.err(`${path}.rank`, `must be one of ${RANK_NAMES.slice(0, 3).join(', ')}`);
      else if (v.rank === 'LUCKY') this.err(`${path}.rank`, 'LUCKY is the lowest rank, so every win meets it; use GHOST, LOCKSMITH or SURVIVOR');
      else if (v.rank === 'GHOST' && facts?.par !== undefined) {
        // GHOST needs the chapter's par or fewer moves.
        const cap = isInt(v.moves) ? Math.min(v.moves, facts.par) : facts.par;
        if (cap < minMoves) this.err(path, `GHOST with ${cap} moves or fewer is impossible: the shortest win is ${minMoves}`);
      }
    }
  }

  /** The screensaver's line: short, and never the answer. */
  saver(v: unknown, answers: unknown, fileTag: boolean, path: string) {
    this.text(v, path, { max: SAVER_MAX, fileTag });
    if (!isStr(v) || !isList(answers)) return;
    const hay = ` ${wordsOf(fillTags(v, { DAY: '9999', FILE: 'XXXXXXXX.XXX' }))} `;
    const flat = wordsOf(fillTags(v)).replace(/ /g, '');
    for (const a of answers) {
      if (!isStr(a) || !wordsOf(a)) continue;
      // Whole words always; for longer answers, also inside another word ("candles" holds "candle").
      if (hay.includes(` ${wordsOf(a)} `) || (normaliseAnswer(a).length >= 4 && flat.includes(normaliseAnswer(a)))) {
        this.err(path, `contains the answer "${a}": a screensaver line is only a nudge`);
      }
    }
  }

  /** The file a hunt message puts on the drive, and that its text holds an answer. */
  file(v: unknown, answers: unknown, pool: boolean, path: string) {
    if (!isObj(v)) { this.err(path, 'must be a file: dir, name, text'); return; }
    this.keys(v, pool ? ['dir', 'base', 'ext', 'text'] : ['dir', 'name', 'text', 'run', 'fall'], path);
    const program = !pool && v.run !== undefined;
    if (!isList(v.dir) || v.dir.length === 0 || v.dir.length > 3) this.err(`${path}.dir`, 'must be a list of 1 to 3 folder names');
    else v.dir.forEach((seg, i) => {
      const shown = isStr(seg) ? fillTags(seg) : '';
      if (!FOLDER.test(shown)) this.err(`${path}.dir[${i}]`, `"${isStr(seg) ? seg : seg}" is not a DOS folder name (up to 8 capital letters, digits or _)`);
    });
    if (pool) {
      if (!isStr(v.base) || !BASE.test(v.base)) this.err(`${path}.base`, 'must be 1 to 4 capital letters, digits or _ (the day number is added to it)');
      if (!isStr(v.ext) || !EXT.test(v.ext)) this.err(`${path}.ext`, 'must be 1 to 3 capital letters or digits');
    } else if (!isStr(v.name) || !FILE_NAME.test(v.name)) this.err(`${path}.name`, 'must be a DOS file name like NOTE.TXT (8.3, capitals)');
    // A file the prompt could never show or run: its name belongs to a command, the modem, or the fixed drive.
    if (isList(v.dir) && v.dir.every(isStr)) {
      const dirs = (v.dir as string[]).map((x) => fillTags(x));
      const name = pool ? (isStr(v.base) && isStr(v.ext) ? `${v.base}0001.${v.ext}` : '') : isStr(v.name) ? v.name : '';
      const why = name && dirs.every((x) => FOLDER.test(x)) ? reservedFile(dirs, name) : null;
      if (why) this.err(pool ? `${path}.base` : `${path}.name`, `can never be found or run: ${why}`);
    }
    if (program) {
      // A program: running it leaves a short message, and that message holds the answer.
      if (v.run !== 'fall') this.err(`${path}.run`, 'must be "fall" (the falling-letters program)');
      if (isStr(v.name) && !/\.(COM|EXE)$/.test(v.name)) this.err(`${path}.name`, 'a program must end in .COM or .EXE');
      if (v.text !== undefined) this.err(`${path}.text`, 'a program has no text: TYPE shows junk for it');
      if (!isList(v.fall) || v.fall.length < 1 || v.fall.length > 3) this.err(`${path}.fall`, 'must be 1 to 3 short lines: what the program leaves on the screen');
      else {
        v.fall.forEach((l, i) => this.text(l, `${path}.fall[${i}]`, { max: 40 }));
        const hay = ` ${wordsOf(v.fall.map((l) => (isStr(l) ? fillTags(l) : '')).join(' '))} `;
        if (isList(answers) && !answers.some((a) => isStr(a) && wordsOf(a) && hay.includes(` ${wordsOf(a)} `))) {
          this.err(`${path}.fall`, 'does not contain any of the accepted answers, so the hunt could never be solved');
        }
      }
      return;
    }
    if (v.fall !== undefined) this.err(`${path}.fall`, 'only a file with run: fall has a fall message');
    this.lines(v.text, `${path}.text`, { fileTag: false, max: 60 });
    if (isList(v.text) && isList(answers) && answers.length) {
      // Whole words, so that answer "ton" is not "found" inside "button".
      const hay = ` ${wordsOf(v.text.map((l) => (isStr(l) ? fillTags(l) : '')).join(' '))} `;
      const found = answers.some((a) => isStr(a) && wordsOf(a) && hay.includes(` ${wordsOf(a)} `));
      if (!found) this.err(`${path}.text`, 'does not contain any of the accepted answers, so the hunt could never be solved');
    }
  }

  /** One message. `where` says whether it is a story day or a pool entry. */
  message(m: unknown, type: MailType, path: string, where: 'day' | 'pool') {
    if (!isObj(m)) { this.err(path, 'must be a message'); return; }
    const own: Record<MailType, string[]> = {
      riddle: ['answers', 'hint'], hunt: ['answers', 'hint', 'file'], challenge: ['chapter', 'goal'], lore: [],
    };
    this.keys(m, ['from', 'subject', 'text', 'reply', 'saver', ...(where === 'day' ? ['day', 'type'] : ['id']), ...own[type]], path);

    if (m.from !== undefined || where === 'day') {
      if (!isStr(m.from) || !m.from.trim()) this.err(`${path}.from`, 'must be the sender, e.g. SYSOP@<NET>');
      else this.text(m.from, `${path}.from`, { max: 30 });
    }
    if (!isStr(m.subject) || !m.subject.trim()) this.err(`${path}.subject`, 'must be a short subject line');
    else this.text(m.subject, `${path}.subject`, { max: 44, fileTag: type === 'hunt' });
    this.lines(m.text, `${path}.text`, { fileTag: type === 'hunt', reflow: true });
    if (m.reply !== undefined) this.lines(m.reply, `${path}.reply`, { fileTag: type === 'hunt', reflow: true });
    if (m.saver !== undefined) this.saver(m.saver, m.answers, type === 'hunt', `${path}.saver`);

    if (type === 'riddle' || type === 'hunt') {
      const ok = this.answers(m.answers, `${path}.answers`);
      if (m.hint !== undefined) this.text(m.hint, `${path}.hint`, { fileTag: type === 'hunt' });
      // A riddle that says its own answer is a mistake.
      if (type === 'riddle' && ok && isList(m.text)) {
        const hay = ` ${wordsOf(m.text.filter(isStr).join(' '))} `;
        for (const a of m.answers as string[]) if (wordsOf(a) && hay.includes(` ${wordsOf(a)} `)) this.err(`${path}.text`, `gives away its own answer "${a}"`);
      }
    }
    if (type === 'hunt') {
      if (m.file === undefined) this.err(`${path}.file`, 'a hunt needs a file to find');
      else this.file(m.file, m.answers, where === 'pool', `${path}.file`);
      if (where === 'pool' && isList(m.text) && !m.text.some((l) => isStr(l) && l.includes('<FILE>'))) {
        this.err(`${path}.text`, 'must mention <FILE>: the generator names the file after the day, so the message has to say which one');
      }
    }
    if (type === 'challenge') {
      if (!isInt(m.chapter)) this.err(`${path}.chapter`, 'must be a chapter number');
      else if (!this.ctx.chapters[m.chapter]) this.err(`${path}.chapter`, `chapter ${m.chapter} does not exist (loaded: ${Object.keys(this.ctx.chapters).join(', ') || 'none'})`);
      this.goal(m.goal, m.chapter, `${path}.goal`);
    }
  }
}

/** Check one mail file. Returns every problem found; an empty list means it is good. */
export function validateMail(data: unknown, file: string, ctx: MailContext): ChapterIssue[] {
  const c = new Check(file, ctx);
  if (!isObj(data)) { c.err('', 'must be a map with kind: story or kind: pools'); return c.issues; }

  if (data.kind === 'story') {
    c.keys(data, ['kind', 'days'], '');
    if (!isList(data.days)) { c.err('days', 'must be a list of messages'); return c.issues; }
    const seen = new Set<number>();
    const names = new Map<string, number>();
    data.days.forEach((m, i) => {
      const path = `days[${i}]`;
      if (!isObj(m)) { c.err(path, 'must be a message'); return; }
      if (!isInt(m.day) || m.day < 1) c.err(`${path}.day`, 'must be a day number, 1 or more');
      else if (seen.has(m.day)) c.err(`${path}.day`, `day ${m.day} is written twice`);
      else seen.add(m.day);
      if (!isStr(m.type) || !(MAIL_TYPES as readonly string[]).includes(m.type)) { c.err(`${path}.type`, `must be one of ${MAIL_TYPES.join(', ')}`); return; }
      c.message(m, m.type as MailType, path, 'day');
      if (m.type === 'hunt' && isObj(m.file) && isList(m.file.dir) && isStr(m.file.name)) {
        // Two hunts must never put a file at the same place: the second would be hidden.
        const where = [...m.file.dir.filter(isStr).map((s) => fillTags(s)), m.file.name].join('\\');
        if (names.has(where)) c.err(`${path}.file`, `C:\\${where} is already used by day ${names.get(where)}`);
        else names.set(where, isInt(m.day) ? m.day : 0);
      }
    });
    // A gap would leave a hole in the story the player walks through, one day at a time.
    for (let d = 1; d <= seen.size; d++) if (!seen.has(d)) { c.err('days', `day ${d} is missing: the days must run 1, 2, 3 ... with no gaps`); break; }
    if (seen.size < MINIMUMS.storyDays) c.err('days', `has ${seen.size} days; write at least ${MINIMUMS.storyDays}`);
    return c.issues;
  }

  if (data.kind === 'pools') {
    c.keys(data, ['kind', 'senders', 'riddles', 'challenges', 'hunts', 'lore'], '');
    if (!isObj(data.senders)) c.err('senders', 'must list the senders for each type: riddle, challenge, hunt, lore');
    else {
      c.keys(data.senders, [...MAIL_TYPES], 'senders');
      for (const t of MAIL_TYPES) {
        const l = data.senders[t];
        if (!isList(l) || l.length === 0) c.err(`senders.${t}`, 'must be a list with at least one sender');
        else l.forEach((s, i) => c.text(s, `senders.${t}[${i}]`, { max: 30 }));
      }
    }
    const pools: [string, MailType, number][] = [
      ['riddles', 'riddle', MINIMUMS.riddles], ['challenges', 'challenge', MINIMUMS.challenges],
      ['hunts', 'hunt', MINIMUMS.hunts], ['lore', 'lore', MINIMUMS.lore],
    ];
    // Every entry has a stable id, unique across all the pools. A save remembers the id a day was given, so an id
    // is never changed or reused: the pools are append-only (docs/MAIL-FORMAT.md).
    const ids = new Map<string, string>();
    for (const [key, type, min] of pools) {
      const list = data[key];
      if (!isList(list)) { c.err(key, 'must be a list'); continue; }
      if (list.length < min) c.err(key, `has ${list.length} entries; write at least ${min}`);
      list.forEach((m, i) => {
        const path = `${key}[${i}]`;
        c.message(m, type, path, 'pool');
        if (!isObj(m)) return;
        if (!isStr(m.id) || !ID_RE.test(m.id)) c.err(`${path}.id`, 'needs a stable id: lower case letters, digits and -, starting with a letter (r001, c004 ...)');
        else if (ids.has(m.id)) c.err(`${path}.id`, `id "${m.id}" is already used by ${ids.get(m.id)}; ids are never reused`);
        else ids.set(m.id, path);
      });
    }
    return c.issues;
  }

  c.err('kind', 'must be "story" (the hand-written days) or "pools" (what the generator draws from)');
  return c.issues;
}

export const MAIL_FILE_LIMIT = MAX_FILE;
export { MESSAGE_TAGS };
