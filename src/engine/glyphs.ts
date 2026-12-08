// Glyphs and seals: the cross-chapter meta puzzle.
//
// Each chapter may hide one glyph (a mark and a letter, see `glyph:` in docs/CHAPTER-FORMAT.md). Finding it
// sets `glyph` in the run (the action `glyph: true`); the screen moves that into the profile after every
// turn (noteGlyph), where it stays for good. On the DOS drive, C:\SEALED holds the player's glyph log, the
// sealed file of each finished disk and, once the right word has been typed, the true ending.
//
// Everything here is a pure function of the profile and the game's content, so it can be tested.
// Nothing in here names a chapter: it works from what the chapter and seal files say.

import type { ExtraFile } from './dos';
import type { Line } from './types';
import type { TimedLine } from '../eggs/bbs';
import type { State } from './types';
import { CHAPTER_META, getChapter } from './chapters';
import { SEALS } from './sealbook';
import { sealComplete, type Seal } from './sealcheck';
import { GLYPH_MISSED_LINE, SEALED_DIR } from './glyphtext';
import { BRAND } from '../brand';
import type { Profile } from '../profile';

/** Chapters on a disk. The same number as CHAPTERS_PER_DISK in src/diskgate.ts (a test keeps them equal). */
export const GLYPH_CHAPTERS_PER_DISK = 10;

/** What this feature needs to know about the game's content. The defaults are the real game. */
export interface GlyphEnv {
  chapters: { n: number; title: string; glyph?: { mark: string; letter: string } }[];
  seals: Seal[];
}

export const defaultGlyphEnv = (): GlyphEnv => ({
  chapters: CHAPTER_META.map((c) => ({ n: c.n, title: c.title, glyph: getChapter(c.n)?.glyph && { mark: getChapter(c.n)!.glyph!.mark, letter: getChapter(c.n)!.glyph!.letter } })),
  seals: SEALS,
});

const diskOfChapter = (n: number) => Math.max(1, Math.ceil(n / GLYPH_CHAPTERS_PER_DISK));
const line = (text: string, kind: Line['kind'] = 'text'): Line => ({ text, kind });

/** The chapters that have a glyph, by number. */
function glyphMap(env: GlyphEnv): Record<number, { mark: string; letter: string } | undefined> {
  const m: Record<number, { mark: string; letter: string } | undefined> = {};
  for (const c of env.chapters) if (c.glyph) m[c.n] = c.glyph;
  return m;
}

/** The seals that are complete in the content (every chapter of their range has a glyph): the only ones the DOS drive shows. */
export function servedSeals(env: GlyphEnv = defaultGlyphEnv()): Seal[] {
  const g = glyphMap(env);
  return env.seals.filter((s) => sealComplete(s.chapters, g));
}

// ── The run and the profile ──────────────────────────────────────────────

/**
 * After every turn: if the run has found its chapter's glyph, remember it in the profile (it is kept for good,
 * like an achievement). Returns true when the profile changed, so the caller saves it.
 */
export function noteGlyph(p: Profile, run: Pick<State, 'chapter' | 'glyph'>, env: GlyphEnv = defaultGlyphEnv()): boolean {
  if (run.glyph !== true) return false;
  const n = run.chapter ?? 1;
  if (!env.chapters.some((c) => c.n === n && c.glyph)) return false; // a chapter with no glyph (the daily disk, say) cannot award one
  if (!Array.isArray(p.glyphs)) p.glyphs = [];
  if (p.glyphs.includes(n)) return false;
  p.glyphs = [...p.glyphs, n].sort((a, b) => a - b);
  return true;
}

/**
 * The dim line under a win screen when the chapter has a glyph this player has never found. Call it after noteGlyph,
 * so a glyph found in the run that just ended counts as found.
 */
export function glyphMissedLines(p: Profile, run: Pick<State, 'chapter' | 'mode'>, modeBefore: string, env: GlyphEnv = defaultGlyphEnv()): Line[] {
  if (modeBefore === 'won' || (run.mode as string) !== 'won') return [];
  const n = run.chapter ?? 1;
  if (!env.chapters.some((c) => c.n === n && c.glyph)) return [];
  if (Array.isArray(p.glyphs) && p.glyphs.includes(n)) return [];
  return [line(''), line(GLYPH_MISSED_LINE, 'dim')];
}

/** Glyphs found, and how many chapters have one (for PROGRESS). Only glyphs of chapters that have one count. */
export function glyphCounts(p: Profile, env: GlyphEnv = defaultGlyphEnv()): { found: number; total: number } {
  const have = env.chapters.filter((c) => c.glyph);
  const mine = new Set(Array.isArray(p.glyphs) ? p.glyphs : []);
  return { found: have.filter((c) => mine.has(c.n)).length, total: have.length };
}

// ── The files on drive C: ────────────────────────────────────────────────

const unlocked = (p: Profile, n: number) => n <= 1 || !!p.chapters[n - 1]?.done;

/** The text of C:\SEALED\GLYPHS.LOG: each glyph found so far, and how many there are on each disk. Glyphs not found are never listed. */
export function glyphLogText(p: Profile, env: GlyphEnv = defaultGlyphEnv()): string[] {
  const found = new Set(Array.isArray(p.glyphs) ? p.glyphs : []);
  const disks = new Map<number, GlyphEnv['chapters']>();
  for (const c of env.chapters) if (c.glyph) disks.set(diskOfChapter(c.n), [...(disks.get(diskOfChapter(c.n)) ?? []), c]);
  const out = [`${BRAND.net} GLYPH LOG`, `USER: ${p.name}`, '================================'];
  for (const [disk, list] of [...disks].sort((a, b) => a[0] - b[0])) {
    const mine = list.filter((c) => found.has(c.n));
    out.push(`DISK ${disk}`);
    for (const c of mine) out.push(`${c.glyph!.mark} = ${c.glyph!.letter}   (CHAPTER ${c.n}: ${unlocked(p, c.n) ? c.title : '??????'})`);
    out.push(`${mine.length} OF ${list.length} FOUND`, '================================');
  }
  return out;
}

/** The row of marks a sealed file shows, in the seal's order. */
export function marksRow(seal: Seal, env: GlyphEnv = defaultGlyphEnv()): string {
  const g = glyphMap(env);
  return seal.order.map((n) => g[n]?.mark ?? '?').join('   ');
}

/** The text of C:\SEALED\DISKn.SEA. */
export function sealText(seal: Seal, env: GlyphEnv = defaultGlyphEnv()): string[] {
  return [...seal.sealed, '', marksRow(seal, env), '', 'Type UNSEAL followed by the word.'];
}

/**
 * The glyph files the DOS drive gets for this player: the log (as soon as any chapter has a glyph), the sealed file of every
 * disk whose seal is complete in the content, and the ending of every disk the player has unsealed.
 */
export function glyphFiles(p: Profile, env: GlyphEnv = defaultGlyphEnv()): ExtraFile[] {
  const files: ExtraFile[] = [];
  if (env.chapters.some((c) => c.glyph)) files.push({ dir: [SEALED_DIR], name: 'GLYPHS.LOG', text: glyphLogText(p, env) });
  const open = new Set(Array.isArray(p.unsealed) ? p.unsealed : []);
  for (const seal of servedSeals(env)) {
    files.push({ dir: [SEALED_DIR], name: `DISK${seal.disk}.SEA`, text: sealText(seal, env) });
    if (open.has(seal.disk)) files.push({ dir: [SEALED_DIR], name: `DISK${seal.disk}.END`, text: seal.ending });
  }
  return files;
}

// ── UNSEAL ───────────────────────────────────────────────────────────────

export interface UnsealResult {
  /** Printed at once (usage, a refusal). */
  lines: Line[];
  /** The ending, to be played a line at a time (the player can skip it). Set only when the word was right. */
  seq?: TimedLine[];
  /** The disk that was just unsealed. */
  disk?: number;
  /** The profile changed: save it. */
  changed?: boolean;
}

/** The ending as a paced sequence, like the modem's connect. */
export function endingSeq(seal: Seal): TimedLine[] {
  return [
    { text: 'UNSEALING...', ms: 900, kind: 'sys' },
    ...seal.ending.map((text): TimedLine => ({ text, ms: text ? 800 : 450 })),
    { text: '', ms: 400 },
    { text: `SAVED AS C:\\${SEALED_DIR}\\DISK${seal.disk}.END`, ms: 500, kind: 'dim' },
  ];
}

/**
 * The UNSEAL command at the C:\> prompt. Returns null when the line is not UNSEAL, or when no seal is complete yet:
 * then the drive has no such program and the prompt says what it always says. Letters only, any case, are compared with the
 * word, so it works however many of the glyphs the player found. A right word records the disk in the profile.
 */
export function unsealStep(p: Profile, input: string, env: GlyphEnv = defaultGlyphEnv()): UnsealResult | null {
  const [cmd, ...rest] = input.trim().split(/\s+/);
  if (cmd?.toUpperCase() !== 'UNSEAL') return null;
  const seals = servedSeals(env);
  if (!seals.length) return null;
  const typed = rest.join('').toUpperCase().replace(/[^A-Z]/g, '');
  if (!typed) return { lines: [line('UNSEAL <word>', 'dim'), line('Opens a sealed file. See C:\\' + SEALED_DIR + '.', 'dim')] };
  const seal = seals.find((s) => s.word === typed);
  if (!seal) return { lines: [line('The seal holds.', 'dim')] };
  if (!Array.isArray(p.unsealed)) p.unsealed = [];
  if (p.unsealed.includes(seal.disk)) return { lines: [line(`Already open. See C:\\${SEALED_DIR}\\DISK${seal.disk}.END`, 'dim')] };
  p.unsealed = [...p.unsealed, seal.disk].sort((a, b) => a - b);
  return { lines: [], seq: endingSeq(seal), disk: seal.disk, changed: true };
}
