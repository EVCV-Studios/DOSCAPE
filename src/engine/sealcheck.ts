// Checks a seal file (seals/diskN.yaml) before the game will touch it, the way validate.ts checks a
// chapter and mailcheck.ts checks the mail. Every problem says which file, where in it, and what is wrong.
// Used by the build (vite.config.ts), by the game when it loads the seals, and by the tests.
//
// A seal is the sealed file of one disk: the marks of that disk's chapters in a fixed order, and the
// word they spell. The word is only checkable once EVERY chapter of the disk has a `glyph:`, so until
// then the cross-checks (and the seal itself, on the DOS drive) wait. See docs/CHAPTER-FORMAT.md,
// "Glyphs and seals".
//
// This file must stay free of browser and Node code: it runs in both.

import type { ChapterIssue } from './validate.ts';

/** One disk's seal, as written in seals/diskN.yaml. */
export interface Seal {
  disk: number;
  /** First and last chapter number (inclusive) whose glyphs form this seal. */
  chapters: [number, number];
  /** The chapter numbers in the order the sealed file shows their marks. */
  order: number[];
  /** What UNSEAL needs: the letters of those glyphs, in `order`. */
  word: string;
  /** The text of the sealed file before the row of marks. */
  sealed: string[];
  /** The true ending, shown when the seal is opened. */
  ending: string[];
}

/** The mark and letter of a chapter's glyph. */
export interface GlyphFacts { mark: string; letter: string }
/** Which chapters have a glyph (by chapter number). */
export interface SealContext { glyphs: Record<number, GlyphFacts | undefined> }

export const SEAL_FILE_LIMIT = 100_000;
const MAX_LINES = 60;
const MAX_LINE = 76;
const MAX_RANGE = 50;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isList = (v: unknown): v is unknown[] => Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** Does every chapter of this seal's range have a glyph? Until then the seal is neither checked against the chapters nor served. */
export function sealComplete(chapters: [number, number], glyphs: SealContext['glyphs']): boolean {
  const [lo, hi] = chapters;
  if (!isInt(lo) || !isInt(hi) || lo > hi || hi - lo >= MAX_RANGE) return false;
  for (let n = lo; n <= hi; n++) if (!glyphs[n]) return false;
  return true;
}

/** Every problem in a seal file (an empty list means it is fine, or not complete enough to say). */
export function validateSeal(data: unknown, file: string, ctx: SealContext): ChapterIssue[] {
  const issues: ChapterIssue[] = [];
  const err = (path: string, message: string) => issues.push({ file, path, message });
  if (!isObj(data)) { err('', 'the file must be a set of keys (disk, chapters, order, word, sealed, ending)'); return issues; }
  const allowed = ['disk', 'chapters', 'order', 'word', 'sealed', 'ending'];
  for (const k of Object.keys(data)) if (!allowed.includes(k)) err(k, `unknown key (allowed here: ${allowed.join(', ')})`);

  if (!isInt(data.disk) || data.disk < 1 || data.disk > 1000) err('disk', 'must be a whole number, 1 or more');

  let lo = 0, hi = 0, rangeOk = false;
  const c = data.chapters;
  if (!isList(c) || c.length !== 2 || !isInt(c[0]) || !isInt(c[1]) || c[0] < 1 || c[1] < c[0]) err('chapters', 'must be two chapter numbers, first and last (inclusive), like [1, 10]');
  else if (c[1] - c[0] >= MAX_RANGE) err('chapters', `covers ${c[1] - c[0] + 1} chapters; the limit is ${MAX_RANGE}`);
  else { lo = c[0]; hi = c[1]; rangeOk = true; }

  const o = data.order;
  let orderOk = false;
  if (!isList(o) || !o.every((x) => isInt(x))) err('order', 'must be a list of chapter numbers, like [7, 2, 9, 1, 5, 10, 3, 8, 4, 6]');
  else if (rangeOk) {
    const want = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    const missing = want.filter((n) => !o.includes(n));
    const extra = (o as number[]).filter((n, i) => n < lo || n > hi || o.indexOf(n) !== i);
    if (o.length !== want.length || missing.length || extra.length) {
      err('order', `must list each chapter from ${lo} to ${hi} exactly once (in the order their marks show)${missing.length ? `; missing ${missing.join(', ')}` : ''}${extra.length ? `; not allowed or repeated: ${[...new Set(extra)].join(', ')}` : ''}`);
    } else orderOk = true;
  }

  let wordOk = false;
  if (!isStr(data.word) || !/^[A-Z]+$/.test(data.word)) err('word', 'must be capital letters A to Z only, like SOMETHING');
  else if (rangeOk && data.word.length !== hi - lo + 1) err('word', `has ${data.word.length} letters but the seal covers ${hi - lo + 1} chapters: one letter per glyph`);
  else wordOk = true;

  for (const key of ['sealed', 'ending'] as const) {
    const v = data[key];
    if (!isList(v) || v.length === 0) { err(key, 'must be a list of text lines'); continue; }
    if (v.length > MAX_LINES) err(key, `has ${v.length} lines; the limit is ${MAX_LINES}`);
    v.forEach((l, i) => {
      if (!isStr(l)) err(`${key}[${i}]`, 'must be text');
      else if (l.length > MAX_LINE) err(`${key}[${i}]`, `is ${l.length} characters long; the limit is ${MAX_LINE}`);
      else if (/[\t\r\n]/.test(l)) err(`${key}[${i}]`, 'must not contain tabs or line breaks (use one list item per line)');
    });
  }

  // The checks against the chapters only make sense once every chapter of the disk has its glyph.
  if (rangeOk && orderOk && sealComplete([lo, hi], ctx.glyphs)) {
    const marks = new Map<string, number>();
    for (let n = lo; n <= hi; n++) {
      const g = ctx.glyphs[n]!;
      const first = marks.get(g.mark);
      if (first !== undefined) err('chapters', `chapters ${first} and ${n} use the same mark "${g.mark}"; every glyph of a disk needs its own mark`);
      else marks.set(g.mark, n);
    }
    if (wordOk) {
      const spelled = (o as number[]).map((n) => ctx.glyphs[n]!.letter).join('');
      if (spelled !== data.word) err('word', `must be "${spelled}": the letters of the glyphs of chapters ${(o as number[]).join(', ')}, in that order`);
    }
  }
  return issues;
}

/** Problems between seal files: a disk with two seals, or two seals that claim the same chapter. */
export function sealSetProblems(seals: { file: string; seal: Seal }[]): ChapterIssue[] {
  const issues: ChapterIssue[] = [];
  seals.forEach(({ file, seal }, i) => {
    for (const other of seals.slice(0, i)) {
      if (other.seal.disk === seal.disk) issues.push({ file, path: 'disk', message: `disk ${seal.disk} already has a seal (${other.file})` });
      else if (seal.chapters[0] <= other.seal.chapters[1] && other.seal.chapters[0] <= seal.chapters[1]) {
        issues.push({ file, path: 'chapters', message: `overlaps the chapters of ${other.file}` });
      }
    }
  });
  return issues;
}

/** The seals the game ships, from the data of every file in seals/. A file that does not pass the shape checks is left out (the build refuses it first). */
export function loadSeals(files: unknown[]): Seal[] {
  const out: Seal[] = [];
  for (const f of files) {
    if (validateSeal(f, 'seal', { glyphs: {} }).length === 0) out.push(f as Seal);
  }
  return out.sort((a, b) => a.disk - b.disk);
}
