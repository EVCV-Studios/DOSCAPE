// The falling-letters prank, as pure functions. Given the lines on the screen
// it works out where every character ends up and when it starts to fall, so
// the DOM code only has to play the plan. Nothing here touches the page.

import { rng } from './starfield';

/** The in-world name of the program that does it. Shown in the DOS listing. */
export const FALL_FILE = 'LEAVES.COM';

export interface FallCell {
  ch: string;
  /** Column and row it starts at. */
  x: number;
  y: number;
  /** The row it comes to rest on. */
  toY: number;
  /** When it lets go, in ms from the start. */
  delay: number;
  /** How long the fall takes, in ms (0 if it does not move). */
  ms: number;
}

export interface FallPlan { cells: FallCell[]; totalMs: number; rows: number; cols: number }

/** Gravity in rows per second squared; tuned to look right, not to be real. */
const G = 140;
/** The letters let go over about this long, however full the screen. With the fall itself, the drop takes about 2 seconds. */
const BUDGET_MS = 900;
/** How long the message sits in the gap, in ms. The whole effect (the fall, then the message) is about 4 to 5 seconds. */
export const MESSAGE_MS = 2500;

/**
 * Every non-space character falls straight down its own column and lands on
 * the bottom row, or on top of whatever has already landed there. Those with
 * the most room to fall let go first, a little at random, so it looks like
 * leaves coming off a tree rather than a wall coming down.
 */
export function fallPlan(lines: string[], rows = lines.length, seed = 1): FallPlan {
  const rnd = rng(seed);
  const grid = lines.slice(-rows);
  const cols = grid.reduce((m, l) => Math.max(m, l.length), 0);
  // Row offset when there are fewer lines than rows: they sit at the top.
  const colCells: { ch: string; x: number; y: number }[][] = Array.from({ length: cols }, () => []);
  grid.forEach((line, y) => {
    for (let x = 0; x < line.length; x++) if (line[x] !== ' ') colCells[x].push({ ch: line[x], x, y });
  });
  const cells: FallCell[] = [];
  for (const col of colCells) {
    // Bottom-most first: it lands lowest.
    col.sort((a, b) => b.y - a.y);
    col.forEach((c, i) => {
      const toY = rows - 1 - i;
      cells.push({ ...c, toY, delay: 0, ms: 0 });
    });
  }
  // Release order: most room to fall first, with jitter. Ties break by position.
  const order = cells
    .map((c) => ({ c, key: -(c.toY - c.y) + rnd() * 3 }))
    .sort((a, b) => a.key - b.key || a.c.x - b.c.x || a.c.y - b.c.y);
  const step = Math.min(30, BUDGET_MS / Math.max(order.length, 1));
  let totalMs = 0;
  order.forEach(({ c }, i) => {
    const d = c.toY - c.y;
    c.delay = Math.round(i * step);
    c.ms = d > 0 ? Math.round(Math.sqrt((2 * d) / G) * 1000) : 0;
    totalMs = Math.max(totalMs, c.delay + c.ms);
  });
  return { cells, totalMs, rows, cols };
}

/** Wrap `message` to fit `width` columns. Words longer than the width are cut. */
export function wrapMessage(message: string, width: number): string[] {
  const out: string[] = [];
  for (const para of message.split('\n')) {
    let line = '';
    for (let w of para.split(/\s+/).filter(Boolean)) {
      while (w.length > width) {
        if (line) { out.push(line); line = ''; }
        out.push(w.slice(0, width));
        w = w.slice(width);
      }
      if (!line) line = w;
      else if (line.length + 1 + w.length <= width) line += ' ' + w;
      else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}

/** The message, wrapped and centred; each entry is a row and a left column. */
export function layoutMessage(message: string, cols: number, rows: number): { y: number; x: number; text: string }[] {
  const width = Math.max(10, Math.min(cols - 4, 40));
  const lines = wrapMessage(message, width);
  const top = Math.max(0, Math.floor((rows - lines.length) / 2) - 2);
  return lines.map((text, i) => ({ y: Math.min(top + i, rows - 1), x: Math.max(0, Math.floor((cols - text.length) / 2)), text }));
}
