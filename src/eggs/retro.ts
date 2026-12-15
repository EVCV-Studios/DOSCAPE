// Small retro touches (see "Going fully retro" in docs/CHEATS-PLAN.md): the TURBO button, the degauss
// button, the boss key's spreadsheet and somebody picking up the phone during a BBS call.
// Pure: the screen passes in the time and the random numbers, so the tests can pin them down.
// None of these is a cheat or a secret: they change nothing in a game and never touch a save.

import type { Line } from '../engine/types';
import type { TimedLine } from './bbs';
import { BRAND } from '../brand';

const out = (text: string, kind: Line['kind'] = 'text'): Line => ({ text, kind });

// ── TURBO ────────────────────────────────────────────────────────────────

/** What the little LED display on the case shows. */
export const MHZ = { on: 66, off: 8 } as const;
/** With TURBO off, text crawls: at least this long for each pair of characters, whatever the speed setting. */
export const CRAWL_MS = 28;

/** How long the typewriter waits between pairs of characters. TURBO on changes nothing. */
export function printMs(charMs: number, turbo: boolean): number {
  return turbo ? charMs : Math.max(CRAWL_MS, charMs * 3);
}

/** The LED display: two digits, like the real thing (" 8", not "8"). */
export const mhzText = (turbo: boolean) => String(turbo ? MHZ.on : MHZ.off).padStart(2, ' ');

// ── Degauss ──────────────────────────────────────────────────────────────

/** Press degauss again too soon and the coil is still cooling: the relay clicks and nothing else happens. */
export const DEGAUSS_REST_MS = 8000;

export function degaussReady(last: number | null, now: number): boolean {
  return last === null || now < last || now - last >= DEGAUSS_REST_MS;
}

// ── The TURBO and DEGAUSS commands (for a desktop, where the case buttons are not drawn) ──

export interface RetroResult {
  lines: Line[];
  /** Set TURBO to this. */
  turbo?: boolean;
  /** Press the degauss button. */
  degauss?: true;
}

const CMD = /^(?:C:)?\\?(?:DOS\\)?(TURBO|DEGAUSS)(?:\.(?:COM|EXE))?(?:\s+(.*))?$/i;

/** TURBO, TURBO ON, TURBO OFF or DEGAUSS, typed at the DOS prompt from any folder. Anything else is null. */
export function retroStep(input: string, turbo: boolean): RetroResult | null {
  const m = CMD.exec(input.trim());
  if (!m) return null;
  if (m[1].toUpperCase() === 'DEGAUSS') return { lines: [], degauss: true };
  const arg = (m[2] ?? '').trim().toUpperCase();
  const want = arg === 'ON' ? true : arg === 'OFF' ? false : arg === '' ? !turbo : null;
  if (want === null) return { lines: [out('Usage: TURBO [ON | OFF]')] };
  return {
    turbo: want,
    lines: want
      ? [out(`TURBO on. ${MHZ.on} MHz.`)]
      : [out(`TURBO off. ${MHZ.off} MHz.`), out('Everything takes its time.', 'dim')],
  };
}

// ── The boss key ─────────────────────────────────────────────────────────

/** The dullest things an office ever bought (12 letters at most, to fit a phone). The last one is the only joke. */
export const SHEET_ITEMS: readonly string[] = [
  'Paperclips', 'Staples', 'Toner', 'Ring binders', 'Biros', 'Rubber bands', 'Sticky notes',
  'Erasers', 'Envelopes', 'Floppy disks', 'Coffee', 'Fan repair', 'Biscuits',
];

/**
 * A boring spreadsheet that fills the screen: cols characters wide and rows lines high.
 * `rand` gives numbers from 0 up to 1, so the same numbers give the same sheet. The totals add up.
 */
export function bossSheet(cols: number, rows: number, rand: () => number): { lines: string[]; cursor: [row: number, col: number, len: number] } {
  const ROWNO = 3;  // " 12 "-style row numbers, then a space
  const ITEM = 13;
  const NUM = 7;    // a quarter: up to 780.00 with a space before it
  const SUM = 8;    // the total: up to 3120.00 with a space before it
  const W = Math.max(ROWNO + ITEM + NUM + SUM, Math.min(120, Math.floor(cols))); // (one quarter and the total at least)
  const H = Math.max(12, Math.min(60, Math.floor(rows))); // (12: room for one item and the total)
  // Quarters that fit (two on a phone), then the total.
  const q = Math.max(1, Math.min(4, Math.floor((W - ROWNO - ITEM - SUM) / NUM)));
  const head = ['Q1', 'Q2', 'Q3', 'Q4'].slice(0, q);
  const fit = (s: string) => (s.length > W ? s.slice(0, W) : s.padEnd(W));
  const letters = 'ABCDEF';

  const fixedTop = 4;   // name line, entry line, column letters, rule
  const fixedBottom = 2; // rule, key help
  const room = H - fixedTop - fixedBottom;
  const itemRows = Math.max(1, Math.min(SHEET_ITEMS.length, room - 5)); // title, blank, header ... blank, total
  const items = SHEET_ITEMS.slice(0, itemRows);
  // In pence, so the totals add up exactly; 60.00 at most, so every total fits its column.
  const values = items.map(() => head.map(() => 150 + Math.floor(rand() * 5850)));
  const money = (p: number) => (p / 100).toFixed(2);
  const line = (label: string, nums: number[], total: number) =>
    label.padEnd(ITEM).slice(0, ITEM) + nums.map((v) => money(v).padStart(NUM)).join('') + money(total).padStart(SUM);

  const body: string[] = [];
  const row = (n: number, text: string) => body.push(fit(`${String(n).padStart(ROWNO - 1)} ${text}`));
  let n = 1;
  row(n++, 'OFFICE SUPPLIES 1993');
  row(n++, '');
  row(n++, 'ITEM'.padEnd(ITEM) + head.map((h) => h.padStart(NUM)).join('') + 'TOTAL'.padStart(SUM));
  items.forEach((it, i) => row(n++, line(it, values[i], values[i].reduce((a, b) => a + b, 0))));
  row(n++, '');
  const sums = head.map((_, c) => values.reduce((a, v) => a + v[c], 0));
  row(n++, line('TOTAL', sums, sums.reduce((a, b) => a + b, 0)));
  while (body.length < room) row(n++, '');

  const colHead = ' '.repeat(ROWNO) + 'A'.padEnd(ITEM) + head.map((_, i) => letters[i + 1].padStart(NUM)).join('') + letters[q + 1].padStart(SUM);
  const lines = [
    fit(`${BRAND.prefix}CALC  BUDGET93.WKS`.padEnd(W - 5) + 'READY'),
    fit(`A4: '${items[0]}`),
    fit(colHead),
    '-'.repeat(W),
    ...body,
    '-'.repeat(W),
    fit('F1 Help  F2 Edit  / Menu'),
  ];
  // The highlighted cell: the first item's name, under column A.
  return { lines, cursor: [fixedTop + 3, ROWNO, ITEM] };
}

// ── Somebody picks up the phone ──────────────────────────────────────────

/** No line noise before this many lines typed on the board in one call. */
export const PICKUP_AFTER = 4;
/** Then this chance for each line typed. It happens once a session at most. */
export const PICKUP_CHANCE = 0.12;

export function pickupDue(turns: number, spent: boolean, rand: () => number): boolean {
  return !spent && turns >= PICKUP_AFTER && rand() < PICKUP_CHANCE;
}

const JUNK = '~`!@#$%^&*(){}[]|\\<>?;:+=ÿ½¬±¿°·÷░▒';

/** The call fills with junk, the modem gives up, and the reason is printed after. Cols wide at most. */
export function lineNoise(cols: number, rand: () => number): TimedLine[] {
  const w = Math.max(10, Math.min(78, Math.floor(cols) - 1));
  const junk = (len: number) => Array.from({ length: len }, () => JUNK[Math.floor(rand() * JUNK.length)]).join('');
  const lines: TimedLine[] = [];
  const count = 3 + Math.floor(rand() * 3);
  for (let i = 0; i < count; i++) lines.push({ text: junk(Math.max(3, Math.round(w * (0.25 + (i / count) * 0.75 * (0.6 + rand() * 0.4))))), ms: 120 + Math.floor(rand() * 160) });
  lines.push({ text: '+++', ms: 400 });
  lines.push({ text: 'NO CARRIER', ms: 700 });
  lines.push({ text: '', ms: 0 });
  lines.push({ text: '(Somebody picked up the phone downstairs.)', ms: 500, kind: 'dim' });
  return lines;
}
