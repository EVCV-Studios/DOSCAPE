// DISK 0: the secret levels on FLOPPY FORTNIGHTLY issue 37's cover disk, still in drive A: (docs/CHEATS-PLAN.md).
//
// The magazine (C:\MAGS\FLOPPY37.TXT) says the disk is in drive A:. At the DOS prompt, A: lists it
// and A:UNIT7 runs it: a crack intro by THE NIGHT SHIFT (src/ui/eggs/cracktro.ts), then a chapter
// that is never in the menus (secret/disk0.yaml), played like the daily disk: apart from the story
// run, with no chapter record, no rank kept and no glyph. Escaping it is a secret of its own
// ('disk0' in profile.secrets, not one of the five counted in SECRETS) with its own achievement.
// Then NIGHT.EXE turns up on the disk (secret/disk0-night.yaml), and so on, one level at a time.

import { DISK0_CHAPTER, DISK0_NIGHT_CHAPTER, DISK0_SECRETS, setTransientChapter, startChapter } from './engine/chapters';
import { assertChapter } from './engine/validate';
import { prepareChapter } from './engine/prepare';
import type { State } from './engine/game';
import type { Line } from './engine/types';

const files = import.meta.glob('/secret/disk0*.yaml', { eager: true, import: 'default' }) as Record<string, Record<string, unknown>>;

/** One level on the disk: its file, its chapter number, the program that runs it, and the level it waits for. */
export interface Disk0Level { file: string; chapter: number; exe: string; size: string; after?: number }

/** The levels in the order the disk gives them out. Each needs the one before escaped (`after`). */
export const DISK0_LEVELS: readonly Disk0Level[] = [
  { file: '/secret/disk0.yaml', chapter: DISK0_CHAPTER, exe: 'UNIT7', size: '31,337' },
  { file: '/secret/disk0-night.yaml', chapter: DISK0_NIGHT_CHAPTER, exe: 'NIGHT', size: '24,576', after: DISK0_CHAPTER },
];

/** A level's chapter file, as checked by the YAML plugin (its solution is left out of a release build). */
export const disk0Data = (chapter: number): Record<string, unknown> => {
  const level = DISK0_LEVELS.find((l) => l.chapter === chapter);
  const data = level && files[level.file];
  if (!data) throw new Error(`No Disk 0 level ${chapter}`);
  return data;
};
/** UNIT 7, the first level. */
export const DISK0_DATA = disk0Data(DISK0_CHAPTER);

/** The profile secret for escaping UNIT 7. */
export const DISK0_SECRET = DISK0_SECRETS[DISK0_CHAPTER];

const loaded = new Set<number>();
/** Make Disk 0's levels playable (once each). */
export function loadDisk0(): void {
  for (const l of DISK0_LEVELS) {
    if (loaded.has(l.chapter)) continue;
    assertChapter(disk0Data(l.chapter), l.file.slice(1));
    setTransientChapter(prepareChapter(disk0Data(l.chapter)));
    loaded.add(l.chapter);
  }
}

/** A fresh run of one Disk 0 level (UNIT 7 unless told). One layout each, so no seed. */
export function startDisk0(now = Date.now(), chapter = DISK0_CHAPTER): State {
  loadDisk0();
  return startChapter(chapter, now);
}

/** The levels on the disk for a player: each one once the level before it has been escaped. */
export const disk0LevelsFor = (secrets: readonly string[]): Disk0Level[] =>
  DISK0_LEVELS.filter((l) => l.after === undefined || secrets.includes(DISK0_SECRETS[l.after]));

// ── Drive A: at the DOS prompt ─────────────────────────────────────────────

export type DriveAResult = { lines: Line[]; run?: number } | null;

const out = (text: string, kind: Line['kind'] = 'text'): Line => ({ text, kind });

const pad = (s: string, n: number) => (s + ' '.repeat(n)).slice(0, n);
const padL = (s: string, n: number) => (' '.repeat(n) + s).slice(-n);

function listing(levels: Disk0Level[]): Line[] {
  const bytes = levels.reduce((sum, l) => sum + Number(l.size.replace(/,/g, '')), 512);
  const files = levels.map((l) => out(`${pad(l.exe, 8)} EXE ${padL(l.size, 10)} 06-14-93   3:12a`));
  return [
    out(''),
    out(' Volume in drive A is DISK 0'),
    out(' Directory of A:\\'),
    out(''),
    ...files,
    out('NFO      TXT        512 06-14-93   3:12a'),
    out(`        ${levels.length + 1} file(s)     ${bytes.toLocaleString('en-US')} bytes`),
    out('                    1,423,872 bytes free'),
    out(''),
  ];
}

const NFO: Line[] = [
  out('  ▄▄▄ THE NIGHT SHIFT ▄▄▄'),
  out('  proudly presents: UNIT 7'),
  out('  a level they left off the release, put back by us'),
  out(''),
  out('  cracked by .... MOTHBALL'),
  out('  intro by ...... LANTERN'),
  out('  music by ...... DOT'),
  out('  supplied by ... NIGHTJAR'),
  out(''),
  out('  run it from here: A:UNIT7'),
];

const NFO_MORE: Line[] = [
  out(''),
  out('  ps. there is more on here than the release. finish'),
  out('  one and the next turns up. we left the lights on.'),
];

/**
 * The cover disk in drive A:. Answers A:, DIR A:, TYPE A:NFO.TXT and each level's program the player
 * has reached (A:UNIT7, then A:NIGHT; with a backslash or .EXE too); anything else is left to DOS
 * (null), so a level not yet on the disk is a bad command. `run` is the chapter for the screen to
 * start. Typing A: on its own lists the disk and stays on C:, so the rest of DOS keeps working.
 */
export function driveAStep(text: string, secrets: readonly string[] = []): DriveAResult {
  const t = text.trim().toUpperCase().replace(/\s+/g, ' ');
  const levels = disk0LevelsFor(secrets);
  const last = levels[levels.length - 1];
  if (/^(DIR )?A:\\?$/.test(t)) return { lines: [...listing(levels), out(`(You are still on C:. Run a program on the disk with A:${last.exe}.)`, 'dim')] };
  if (/^(TYPE|MORE) A:\\?NFO(\.TXT)?$/.test(t)) return { lines: levels.length > 1 ? [...NFO, ...NFO_MORE] : NFO };
  const m = /^A:\\?([A-Z0-9]+)(\.EXE)?$/.exec(t);
  const level = m && levels.find((l) => l.exe === m[1]);
  if (level) return { lines: [], run: level.chapter };
  if (/^(DIR )?B:\\?$/.test(t)) return { lines: [out('Not ready reading drive B'), out('Abort, Retry, Fail?')] };
  return null;
}
