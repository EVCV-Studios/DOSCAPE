// wires: a wiring puzzle. A grid of wire pieces; the player turns each
// piece until power gets from the left of the top row to the lock at the right
// of the bottom row. The screen code (src/ui/wires.ts) shows it; when the
// player finishes, the chapter's `onSolved` actions run.
//
//   type: wires
//   title: " CONTROL BOX "
//   tiles: ["LLIL", "LLII", "LILL"]   one row each. I = straight piece, L = corner piece
//   done_text: POWER RESTORED.
//   step_back: control box
//   if: "room:cellar & !powerOn"   only counts as solved if this holds (optional)
//   onSolved: [actions]
//
// Check your grid can be solved: tests/chapters.test.ts tries every turn.
// Start it from a rule with the action `puzzle: <this puzzle's id>`.

import { isStr, isList, strings, type Kind, type Check } from './kind.ts';
import { LIMITS } from '../limits.ts';
import type { Ctx, Action } from '../types';
import { puzzleMarker } from './slide.ts';

export interface WiresCfg { title: string; tiles: string[]; done_text: string; step_back: string; onSolved: Action[] }

// Connection bits.
export const N = 1, E = 2, S = 4, W = 8;
const BASE = { I: E | W, L: N | E };

export interface WireGrid { w: number; h: number; types: ('I' | 'L')[] }

/** The pieces of a wires puzzle, as one flat list read row by row. */
export function wireGrid(cfg: { tiles: string[] }): WireGrid {
  return { w: cfg.tiles[0].length, h: cfg.tiles.length, types: cfg.tiles.join('').split('') as ('I' | 'L')[] };
}

/** Which sides a piece connects to after `rot` quarter-turns clockwise. */
export function wireMask(type: 'I' | 'L', rot: number): number {
  let m = BASE[type];
  for (let k = 0; k < (rot & 3); k++) m = ((m << 1) | (m >> 3)) & 15;
  return m;
}

/** Pieces carrying power, following wires from the source. Solved when the last
 *  piece of the bottom row is live and connects east to the lock. */
export function wireLive(g: WireGrid, rots: number[]): { live: Set<number>; solved: boolean } {
  const live = new Set<number>();
  const mask = (i: number) => wireMask(g.types[i], rots[i]);
  if (!(mask(0) & W)) return { live, solved: false };
  const stack = [0];
  live.add(0);
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % g.w, y = Math.floor(i / g.w), m = mask(i);
    const tryGo = (bit: number, back: number, nx: number, ny: number) => {
      if (!(m & bit) || nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) return;
      const j = ny * g.w + nx;
      if (!live.has(j) && mask(j) & back) { live.add(j); stack.push(j); }
    };
    tryGo(N, S, x, y - 1); tryGo(E, W, x + 1, y); tryGo(S, N, x, y + 1); tryGo(W, E, x - 1, y);
  }
  const last = g.w * g.h - 1;
  return { live, solved: live.has(last) && !!(mask(last) & E) };
}

/** Can any set of turns solve it? Follows every possible route of wire from the
 *  power source to the lock, turning each piece to suit the route. Gives up (returns
 *  undefined) after LIMITS.wiresSteps steps, so a big tangled grid cannot hang the checker. */
export function wiresSolvable(g: WireGrid): boolean | undefined {
  const opposite = (side: number) => (side === N ? S : side === S ? N : side === E ? W : E);
  const last = g.w * g.h - 1;
  const seen = new Set<number>([0]);
  let steps = 0;
  // `from` is the side of piece i that the power comes in on.
  const go = (i: number, from: number): boolean => {
    if (++steps > LIMITS.wiresSteps) return false;
    const outs = g.types[i] === 'I' ? [opposite(from)] : from === E || from === W ? [N, S] : [E, W];
    for (const out of outs) {
      if (i === last && out === E) return true;
      const x = i % g.w, y = Math.floor(i / g.w);
      const nx = out === E ? x + 1 : out === W ? x - 1 : x, ny = out === S ? y + 1 : out === N ? y - 1 : y;
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
      const j = ny * g.w + nx;
      if (seen.has(j)) continue;
      seen.add(j);
      if (go(j, opposite(out))) return true;
      seen.delete(j);
    }
    return false;
  };
  const found = go(0, W);
  return !found && steps > LIMITS.wiresSteps ? undefined : found;
}

export const wires: Kind = {
  keys: ['title', 'tiles', 'done_text', 'step_back', 'if', 'onSolved'],
  actionKeys: ['onSolved'],
  condKeys: ['if'],
  check(cfg, path, c: Check) {
    if (!isStr(cfg.title)) c.error(`${path}.title`, 'must be text');
    if (strings(cfg, 'tiles', path, c, 'a list of rows, like "LLIL"', LIMITS.wiresH, LIMITS.wiresW)) {
      const rows = cfg.tiles as string[];
      rows.forEach((row, i) => {
        if (typeof row !== 'string') return;
        if (!/^[IL]+$/.test(row)) c.error(`${path}.tiles[${i}]`, 'may only contain I (straight) and L (corner)');
        if (row.length !== rows[0].length) c.error(`${path}.tiles[${i}]`, 'every row must be as long as the first');
      });
      // Only a grid of sensible size and shape is searched (the size limits were checked above).
      if (rows.every((r) => typeof r === 'string' && /^[IL]+$/.test(r) && r.length === rows[0].length)) {
        const ok = wiresSolvable(wireGrid({ tiles: rows }));
        if (ok === false) c.error(`${path}.tiles`, 'no combination of turns gets power from the top-left to the bottom-right lock: it cannot be solved');
        if (ok === undefined) c.error(`${path}.tiles`, 'is too tangled for the checker to prove it can be solved: use a smaller or simpler grid');
      }
    }
    if (!isStr(cfg.done_text)) c.error(`${path}.done_text`, 'must be text');
    if (!isStr(cfg.step_back)) c.error(`${path}.step_back`, 'must be text (what the player steps back from)');
    if (cfg.if !== undefined) c.cond(cfg.if, `${path}.if`);
    if (!isList(cfg.onSolved)) c.error(`${path}.onSolved`, 'must be a list of actions');
    else c.actions(cfg.onSolved, `${path}.onSolved`);
  },
  act(ctx: Ctx, id: string) {
    ctx.out.lines.push({ text: puzzleMarker(id), kind: 'sys' });
  },
};
