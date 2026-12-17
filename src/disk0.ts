// DISK 0: the secret level on FLOPPY FORTNIGHTLY issue 37's cover disk, still in drive A: (docs/CHEATS-PLAN.md).
//
// The magazine (C:\MAGS\FLOPPY37.TXT) says the disk is in drive A:. At the DOS prompt, A: lists it
// and A:UNIT7 runs it: a crack intro by THE NIGHT SHIFT (src/ui/eggs/cracktro.ts), then a chapter
// that is never in the menus (secret/disk0.yaml), played like the daily disk: apart from the story
// run, with no chapter record, no rank kept and no glyph. Escaping it is a secret of its own
// ('disk0' in profile.secrets, not one of the five counted in SECRETS) with its own achievement.

import { DISK0_CHAPTER, setTransientChapter, startChapter } from './engine/chapters';
import { assertChapter } from './engine/validate';
import { prepareChapter } from './engine/prepare';
import type { State } from './engine/game';
import type { Line } from './engine/types';

const files = import.meta.glob('/secret/disk0.yaml', { eager: true, import: 'default' }) as Record<string, Record<string, unknown>>;
/** The chapter file, as checked by the YAML plugin (its solution is left out of a release build). */
export const DISK0_DATA = Object.values(files)[0];

/** The profile secret for escaping Disk 0. */
export const DISK0_SECRET = 'disk0';

let loaded = false;
/** Make Disk 0 playable (once). Its number is DISK0_CHAPTER. */
export function loadDisk0(): void {
  if (loaded) return;
  assertChapter(DISK0_DATA, 'secret/disk0.yaml');
  setTransientChapter(prepareChapter(DISK0_DATA));
  loaded = true;
}

/** A fresh run of Disk 0. One layout only, so no seed. */
export function startDisk0(now = Date.now()): State {
  loadDisk0();
  return startChapter(DISK0_CHAPTER, now);
}

// ── Drive A: at the DOS prompt ─────────────────────────────────────────────

export type DriveAResult = { lines: Line[]; run?: boolean } | null;

const out = (text: string, kind: Line['kind'] = 'text'): Line => ({ text, kind });

const LISTING: Line[] = [
  out(''),
  out(' Volume in drive A is DISK 0'),
  out(' Directory of A:\\'),
  out(''),
  out('UNIT7    EXE     31,337 06-14-93   3:12a'),
  out('NFO      TXT        512 06-14-93   3:12a'),
  out('        2 file(s)     31,849 bytes'),
  out('                    1,423,872 bytes free'),
  out(''),
];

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

/**
 * The cover disk in drive A:. Answers A:, DIR A:, TYPE A:NFO.TXT and A:UNIT7 (and the same with a
 * backslash or .EXE); anything else is left to DOS (null). `run` asks the screen to start Disk 0.
 * Typing A: on its own lists the disk and stays on C:, so the rest of DOS keeps working as it does.
 */
export function driveAStep(text: string): DriveAResult {
  const t = text.trim().toUpperCase().replace(/\s+/g, ' ');
  if (/^(DIR )?A:\\?$/.test(t)) return { lines: [...LISTING, out('(You are still on C:. Run a program on the disk with A:UNIT7.)', 'dim')] };
  if (/^(TYPE|MORE) A:\\?NFO(\.TXT)?$/.test(t)) return { lines: NFO };
  if (/^A:\\?UNIT7(\.EXE)?$/.test(t)) return { lines: [], run: true };
  if (/^(DIR )?B:\\?$/.test(t)) return { lines: [out('Not ready reading drive B'), out('Abort, Retry, Fail?')] };
  return null;
}
