// PRINT: the dot-matrix printer on LPT1. Pure: what goes on the paper. The paper, the noise and the
// sharing are src/ui/eggs/printer.ts and src/ui/share.ts.
//
// PRINT alone prints a progress report; PRINT <file> prints a text file from the drive. Nothing on
// the paper ever gives an answer away: the report has times, moves, hints and ranks, no rooms.

import { CHAPTER_META, LAST_CHAPTER } from '../engine/chapters';
import { fmtTime } from '../engine/game';
import { chaptersDone, type Profile } from '../profile';
import { streakToday } from '../daily';
import { CHEATS, foundCheats } from './cheats';
import { BRAND as B } from '../brand';

/** Characters across the paper. Narrow, so the picture reads on a phone. */
export const COLS = 40;
/** Lines on one sheet, header and footer included. Longer files jam. */
export const MAX_LINES = 60;

/** Wrap one line to the paper, breaking at spaces where it can. */
export function wrap(text: string, cols = COLS): string[] {
  const out: string[] = [];
  let rest = text.replace(/\t/g, '  ').replace(/\s+$/, '');
  if (!rest) return [''];
  while (rest.length > cols) {
    let cut = rest.lastIndexOf(' ', cols);
    if (cut <= 0) cut = cols;
    out.push(rest.slice(0, cut).replace(/\s+$/, ''));
    rest = rest.slice(cut).replace(/^ /, '');
  }
  out.push(rest);
  return out;
}

const two = (n: number) => String(n).padStart(2, '0');
/** The date as the PC prints it: 16-12-1993 style, but the real day. */
const stamp = (d: Date) => `${two(d.getDate())}-${two(d.getMonth() + 1)}-${d.getFullYear()}  ${two(d.getHours())}:${two(d.getMinutes())}`;

/** The progress report PRINT prints with no file named. */
export function reportLines(p: Profile, now: Date): string[] {
  const lines = ['CH  TIME     MOVES  HINTS  RANK', '--  -------  -----  -----  ---------'];
  let any = false;
  for (const c of CHAPTER_META) {
    const r = p.chapters[c.n];
    if (!r?.done) continue;
    any = true;
    lines.push(`${String(c.n).padEnd(2)}  ${fmtTime(r.bestTimeMs).padEnd(7)}  ${String(r.bestMoves).padStart(5)}  ${String(r.fewestHints).padStart(5)}  ${r.bestRank}`);
  }
  if (!any) lines.push('No chapters escaped yet.');
  lines.push('');
  lines.push(`Chapters escaped .. ${chaptersDone(p)} of ${LAST_CHAPTER}`);
  const cheats = foundCheats(p).length;
  if (cheats) lines.push(`Cheats found ...... ${cheats} of ${CHEATS.length}`);
  lines.push(`Days running ...... ${streakToday(p, now.getTime())} (best ${p.streak.best})`);
  if (p.daily) lines.push(`Last daily ........ #${p.daily.day}  ${fmtTime(p.daily.timeMs)}  hints:${p.daily.hints}`);
  return lines;
}

export interface Sheet {
  /** Every line of the sheet, already wrapped to COLS. */
  lines: string[];
  /** The file did not fit: the paper jammed. */
  jammed: boolean;
}

/** One sheet: the header, the body and the footer, wrapped to the paper and cut to one sheet. */
export function sheet(title: string, body: string[], now: Date): Sheet {
  const rule = '='.repeat(COLS);
  const head = [
    `${B.game}`.padEnd(COLS - 6) + 'LPT1:',
    stamp(now),
    rule,
    ...wrap(title.toUpperCase()),
    rule,
    '',
  ];
  const foot = ['', '-'.repeat(COLS), `${B.pc} DOT MATRIX 9-PIN   PAGE 1`];
  const room = MAX_LINES - head.length - foot.length;
  let text = body.flatMap((l) => wrap(l));
  const jammed = text.length > room;
  if (jammed) text = [...text.slice(0, room - 2), '', '*** PAPER JAM. The rest is stuck. ***'];
  return { lines: [...head, ...text, ...foot], jammed };
}
