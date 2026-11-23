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

export interface ChapterMeta { n: number; title: string; blurb: string; par: number }

const loaded = new Map<number, Chapter>();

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
  const ch = prepareChapter(data as Record<string, unknown>);
  if (loaded.has(ch.n) && !options.replace) {
    throw new ChapterError([{ file: source, path: 'chapter', message: `chapter ${ch.n} is already installed. A different chapter must use a different number; to replace the installed one on purpose, pass { replace: true }` }]);
  }
  loaded.set(ch.n, ch);
  refresh();
  return ch;
}

export const getChapter = (n: number): Chapter | undefined => loaded.get(n);

/** The chapter a run belongs to (saves from before chapters existed have no number: chapter 1). */
export const chapterOf = (s: Pick<State, 'chapter'>): Chapter | undefined => loaded.get(s.chapter ?? 1);

// ── The chapters that ship with the game ─────────────────────────────────
const bundled = import.meta.glob('/chapters/*.yaml', { eager: true, import: 'default' }) as Record<string, unknown>;
for (const [path, data] of Object.entries(bundled)) registerChapter(data, { source: path.replace(/^\//, '') });

/** A fresh run of chapter `n`: the chapter's own starting room, flags and items. */
export function startChapter(n: number, now = Date.now()): State {
  const ch = loaded.get(n);
  if (!ch) throw new Error(`Chapter ${n} is not installed.`);
  const flags: Record<string, boolean> = {};
  for (const f of ch.start.flags) flags[f] = true;
  return {
    v: 1, room: ch.start.room, inv: [...ch.start.inv], flags, mode: 'play', mazeStep: 0, quizIndex: 0,
    moves: 0, hints: 0, hintLevel: {}, startedAt: now, finishedAt: 0, sound: true, beam: 0, chapter: n,
  };
}
