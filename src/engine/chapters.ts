// The chapter registry: which chapters the game has loaded, and how a chapter
// starts.
//
// Chapters are data files (chapters/*.yaml, turned into JSON by the build, see
// vite.config.ts). Every file in that folder is loaded when the game starts.
// A chapter that arrives later (a downloaded disk) goes through the same door:
//
//   registerChapter(json)                       checks it, prepares it, adds it
//   registerChapter(json, { replace: true })     the same, replacing an installed chapter with that number
//
// CHAPTER_META and LAST_CHAPTER describe what is loaded, for the menus.

import type { Chapter, State } from './types';
import { assertChapter, ChapterError } from './validate';
import { prepareChapter } from './prepare';
import { allVariants, variantIndex, variantLetter } from './variants';

export interface ChapterMeta { n: number; title: string; blurb: string; par: number }

const loaded = new Map<number, Chapter>();
/** Every layout of each chapter: [0] is layout A, the same object as in `loaded`. */
const layouts = new Map<number, Chapter[]>();
/** Chapters that are built for one run and never listed in the menus (the daily disk). */
const transient = new Map<number, Chapter>();

/** The chapter number the daily disk's puzzle uses. It is never in CHAPTER_META. */
export const DAILY_CHAPTER = 99999;
/** Disk 0, the secret levels on the magazine's cover disk (secret/, src/disk0.ts). Never in the menus. UNIT 7 is the first. */
export const DISK0_CHAPTER = 99998;
/** Disk 0's second level, NIGHT SHIFT (secret/disk0-night.yaml): in drive A: once UNIT 7 has been escaped. */
export const DISK0_NIGHT_CHAPTER = 99997;
/** Each Disk 0 level's chapter number and the profile secret escaping it earns. Never renumber or rename: saves remember them. */
export const DISK0_SECRETS: Readonly<Record<number, string>> = { [DISK0_CHAPTER]: 'disk0', [DISK0_NIGHT_CHAPTER]: 'disk0-night' };
/** A Disk 0 level: played in one sitting, never saved, and back to DOS after. */
export const isDisk0Chapter = (n: number | undefined) => n !== undefined && n in DISK0_SECRETS;
/** A chapter played apart from the story: never in the menus, never recorded as a chapter, never saved over the story run. */
export const isSideChapter = (n: number | undefined) => n === DAILY_CHAPTER || isDisk0Chapter(n);

/** One entry per loaded chapter, in order. The array is updated in place when chapters are added. */
export const CHAPTER_META: ChapterMeta[] = [];
/** How many chapters in a row, counting from 1, are loaded. */
export let LAST_CHAPTER = 0;

function refresh() {
  CHAPTER_META.length = 0;
  for (const n of [...loaded.keys()].sort((a, b) => a - b)) {
    const c = loaded.get(n)!;
    CHAPTER_META.push({ n, title: c.title, blurb: c.blurb, par: c.par });
  }
  LAST_CHAPTER = 0;
  while (loaded.has(LAST_CHAPTER + 1)) LAST_CHAPTER++;
}

export interface RegisterOptions {
  /** Where the data came from, for error messages (a file name or a URL). */
  source?: string;
  /** Allow this chapter to replace an installed chapter with the same number. Off by default. */
  replace?: boolean;
}

/**
 * Check a chapter's data and add it. Throws a ChapterError listing every problem if the
 * data is not valid, or if a chapter with the same number is already installed (unless
 * `replace` is set). Nothing changes when it throws.
 */
export function registerChapter(data: unknown, options: RegisterOptions = {}): Chapter {
  const source = options.source ?? 'chapter';
  assertChapter(data, source);
  const raw = data as Record<string, unknown>;
  const all = allVariants(raw).map((d, i, list) => prepareChapter(d, { index: i, name: variantLetter(i), count: list.length }));
  const ch = all[0];
  if (loaded.has(ch.n) && !options.replace) {
    throw new ChapterError([{ file: source, path: 'chapter', message: `chapter ${ch.n} is already installed. A different chapter must use a different number; to replace the installed one on purpose, pass { replace: true }` }]);
  }
  loaded.set(ch.n, ch);
  layouts.set(ch.n, all);
  refresh();
  return ch;
}

/** Chapter `n`, as its layout `variant` (default A, the classic layout). */
export const getChapter = (n: number, variant = 0): Chapter | undefined => (layouts.get(n) ?? [])[variant] ?? transient.get(n);

/**
 * The chapter a run belongs to, in the layout its seed picks (saves from before chapters existed
 * have no number: chapter 1; saves without a seed are layout A).
 */
export function chapterOf(s: Pick<State, 'chapter' | 'seed'>): Chapter | undefined {
  const n = s.chapter ?? 1;
  const set = layouts.get(n);
  return set ? set[variantIndex(s.seed, set.length)] : transient.get(n);
}

/** Every layout of chapter `n` (empty if it is not loaded). */
export const layoutsOf = (n: number): readonly Chapter[] => layouts.get(n) ?? [];

/** Which layout a run plays, as its letter: "A" for classic runs and old saves. */
export const layoutOf = (s: Pick<State, 'chapter' | 'seed'>): string => chapterOf(s)?.variant.name ?? 'A';

/**
 * The seed for chapter `n` when the player carries on from `prev` (a finished run): a run in the
 * same layout letter, so what chapter 1 told the player is still true in chapter 2. A new seed is
 * made from `rand` (0 up to but not including 1) so the puzzles still scramble differently. A run
 * with no seed (CLASSIC, or an old save) carries on as CLASSIC, seed 0.
 */
export function continuationSeed(prev: Pick<State, 'chapter' | 'seed'>, n: number, rand: number): number {
  if (!prev.seed) return 0;
  const from = layoutsOf(prev.chapter ?? 1).length;
  const count = layoutsOf(n).length;
  const index = variantIndex(prev.seed, from);
  if (count <= 1) return 1 + Math.floor(rand * 2_000_000_000);
  const want = index < count ? index : 0;
  const base = 1 + Math.floor(rand * 2_000_000_000);
  return base - (base % count) + want || count + want; // (never 0: that would mean CLASSIC)
}

/** Make a one-off chapter (checked data, already prepared) playable under its own number. */
export function setTransientChapter(ch: Chapter): void { transient.set(ch.n, ch); }

// ── The chapters that ship with the game ─────────────────────────────────
const bundled = import.meta.glob('/chapters/*.yaml', { eager: true, import: 'default' }) as Record<string, unknown>;
for (const [path, data] of Object.entries(bundled)) registerChapter(data, { source: path.replace(/^\//, '') });

/**
 * A fresh run of chapter `n`: the chapter's own starting room, flags and items.
 * With a `seed` the run plays the layout that seed picks (and its puzzles scramble from it); the
 * seed is saved in the run. With none, it is the classic layout A and the run carries no seed.
 */
export function startChapter(n: number, now = Date.now(), seed?: number): State {
  const ch = chapterOf({ chapter: n, seed });
  if (!ch) throw new Error(`Chapter ${n} is not installed.`);
  const flags: Record<string, boolean> = {};
  for (const f of ch.start.flags) flags[f] = true;
  const s: State = {
    v: 1, room: ch.start.room, inv: [...ch.start.inv], flags, mode: 'play', mazeStep: 0, quizIndex: 0,
    moves: 0, hints: 0, hintLevel: {}, startedAt: now, finishedAt: 0, sound: true, beam: 0, chapter: n,
  };
  if (seed !== undefined) s.seed = seed;
  return s;
}
