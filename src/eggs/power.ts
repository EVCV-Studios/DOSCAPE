// Switching the pretend PC off, and what happens when it was not (see "Going fully retro" in docs/CHEATS-PLAN.md).
// SHUTDOWN ends with "It's now safe to turn off your computer". Close the game without it, and the next full
// start-up runs SCANDISK first: a joke check of the pretend drive, never more than once every few days.
// Pure: the screen passes in the time. Nothing here is a cheat or a secret, and it never touches a save.

import type { TimedLine } from './bbs';
import { BRAND } from '../brand';

/** Where the power log is kept, apart from the profile. Never rename it. */
export const POWER_KEY = 'doscape.power.v1';

export interface PowerLog {
  /** The PC was switched on and has not been shut down since. */
  on: boolean;
  /** When SCANDISK last ran at start-up (ms), or null. */
  scan: number | null;
}

/** Read the saved power log. Anything missing or damaged counts as switched off, so a first start is never scolded. */
export function readPower(raw: string | null): PowerLog {
  try {
    const v: unknown = JSON.parse(raw ?? 'null');
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      return { on: o.on === true, scan: typeof o.scan === 'number' && Number.isFinite(o.scan) ? o.scan : null };
    }
  } catch { /* damaged: start again */ }
  return { on: false, scan: null };
}

/** SCANDISK at start-up is a joke, not a nag: at most once in this long. */
export const SCAN_REST_MS = 3 * 24 * 60 * 60 * 1000;

/** Should this start-up begin with SCANDISK? Only if the PC was not shut down, and not again too soon. */
export function scandiskDue(log: PowerLog, now: number): boolean {
  if (!log.on) return false;
  return log.scan === null || now < log.scan || now - log.scan >= SCAN_REST_MS;
}

/** A label, dots, then the answer: 32 characters, to fit a phone. */
const lead = (label: string, answer: string, width = 32) =>
  `${label} ${'.'.repeat(Math.max(2, width - label.length - answer.length - 2))} ${answer}`;

/** What SCANDISK prints, a line at a time. `dirty`: it is running because the PC was not shut down. */
export function scandiskLines(dirty: boolean): TimedLine[] {
  const L = (text: string, ms: number, kind?: TimedLine['kind']): TimedLine => ({ text, ms, kind });
  return [
    L(`${BRAND.dos} ScanDisk`, 0, 'sys'),
    L('', 100),
    ...(dirty
      ? [L('This PC was not shut down properly', 200), L('last time, so ScanDisk is checking', 0), L('drive C: for errors.', 0)]
      : [L('ScanDisk is checking drive C:.', 200)]),
    L('', 300),
    L(lead('Media descriptor', 'OK'), 400),
    L(lead('File allocation tables', 'OK'), 700),
    L(lead('Directory structure', 'OK'), 800),
    L(lead('File system', 'OK'), 600),
    L(lead('Free space', 'OK'), 500),
    L(lead('Surface scan', 'OK'), 1600),
    L('', 300),
    L('ScanDisk found no problems on C:.', 0),
    L('', 200),
    L(lead('  Lost clusters', '0'), 150),
    L(lead('  Cross-linked files', '0'), 150),
    L(lead('  Odd socks', '1'), 150),
    ...(dirty
      ? [L('', 300), L('To skip this, type SHUTDOWN before', 0, 'dim'), L('you go. (Your real device is fine.)', 0, 'dim')]
      : []),
  ];
}

/** What SHUTDOWN prints before the screen goes dark. */
export function shutdownLines(): TimedLine[] {
  return [
    { text: 'Saving your game...', ms: 0 },
    { text: 'Parking the hard disk heads...', ms: 500 },
    { text: 'Goodbye.', ms: 600 },
  ];
}

/** The last thing the screen says, one line each. */
export const SAFE_TEXT: readonly string[] = ["It's now safe to turn off", 'your computer.'];
