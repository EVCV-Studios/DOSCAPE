// Sliding picture puzzle, drawn in ASCII on the CRT.
// Tap a tile next to the gap (or use the arrow keys) to slide it.

import type { SlideCfg } from '../engine/kinds/slide';

const N = 3;
const GAP = N * N - 1;

/** The picture is in the chapter file (puzzles: type: slide). */
function tileText(cfg: SlideCfg, i: number): string {
  const r = Math.floor(i / N), c = i % N;
  const rows: string[] = [];
  for (let y = 0; y < cfg.tile_h; y++) rows.push(cfg.art[r * cfg.tile_h + y].slice(c * cfg.tile_w, c * cfg.tile_w + cfg.tile_w));
  return rows.join('\n');
}
const gapText = (cfg: SlideCfg) => Array.from({ length: cfg.tile_h }, () => '░'.repeat(cfg.tile_w)).join('\n');

function neighbours(pos: number): number[] {
  const r = Math.floor(pos / N), c = pos % N;
  const out: number[] = [];
  if (r > 0) out.push(pos - N);
  if (r < N - 1) out.push(pos + N);
  if (c > 0) out.push(pos - 1);
  if (c < N - 1) out.push(pos + 1);
  return out;
}

/** Shuffle by making random legal moves from solved, so it's always solvable. */
export function shuffled(moves = 80, rnd = Math.random): number[] {
  const b = [...Array(N * N).keys()];
  let gap = GAP, prev = -1;
  for (let k = 0; k < moves || isSolved(b); k++) {
    const opts = neighbours(gap).filter((p) => p !== prev);
    const pick = opts[Math.floor(rnd() * opts.length)];
    [b[gap], b[pick]] = [b[pick], b[gap]];
    prev = gap;
    gap = pick;
  }
  return b;
}
export const isSolved = (b: number[]) => b.every((v, i) => v === i);

interface Opts {
  onSolved(): void;
  onClose(): void;
  sound(kind: 'key' | 'enter' | 'title'): void;
  /** A seeded random source, so a run with a seed always scrambles the same way. Default: Math.random. */
  rnd?: () => number;
  /** The board as saved in the run, if the puzzle was left part-done (used when it looks valid). */
  start?: number[];
  /** Called after every move with the board, so the run can save it. */
  onChange?(board: number[]): void;
}

let saved: number[] | null = null; // keep progress if they step away
let savedFor: SlideCfg | null = null;

export function openSlide(root: HTMLElement, cfg: SlideCfg, opts: Opts) {
  if (savedFor !== cfg) saved = null;
  savedFor = cfg;
  const ok = (b?: number[]): b is number[] =>
    Array.isArray(b) && b.length === N * N && [...b].sort((x, y) => x - y).every((v, i) => v === i) && !isSolved(b);
  const board = ok(opts.start) ? [...opts.start] : saved ?? shuffled(80, opts.rnd);
  let moves = 0;
  root.replaceChildren();
  root.hidden = false;

  const dialog = document.createElement('div');
  dialog.className = 'dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', 'Sliding picture puzzle');
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.textContent = cfg.title;
  const grid = document.createElement('div');
  grid.className = 'board';
  const foot = document.createElement('div');
  foot.className = 'foot';
  const close = document.createElement('button');
  close.className = 'btn';
  close.type = 'button';
  close.textContent = '[ STEP BACK ]';
  dialog.append(bar, grid, foot, close);
  root.append(dialog);

  // Grow the tiles to fit the screen, in half-steps so the pixel font stays sharp.
  const fit = () => {
    const base = parseFloat(getComputedStyle(root).fontSize);
    const charW = base / 2; // the VGA font is 8x16
    const sw = (root.clientWidth - 4 * charW) / (N * cfg.tile_w * charW + 8);
    const sh = (root.clientHeight - 7 * base) / (N * cfg.tile_h * base + 8);
    let k = Math.min(2.5, sw, sh);
    k = k >= 1 ? Math.floor(k * 2) / 2 : Math.max(0.6, k);
    grid.style.fontSize = `${base * k}px`;
  };
  fit();
  // Refit if the screen changes size (rotation, window resize, late layout).
  const ro = new ResizeObserver(fit);
  ro.observe(root);

  const render = () => {
    const gap = board.indexOf(GAP);
    const can = new Set(neighbours(gap));
    grid.replaceChildren(...board.map((tile, pos) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tile' + (tile === GAP ? ' gap' : '') + (can.has(pos) ? ' can' : '');
      b.textContent = tile === GAP ? gapText(cfg) : tileText(cfg, tile);
      b.setAttribute('aria-label', tile === GAP ? 'gap' : `tile ${tile + 1}`);
      b.addEventListener('click', () => move(pos));
      return b;
    }));
    foot.textContent = `MOVES: ${moves}\nTAP A TILE NEXT TO THE GAP`;
  };

  const move = (pos: number) => {
    const gap = board.indexOf(GAP);
    if (!neighbours(gap).includes(pos)) return;
    [board[gap], board[pos]] = [board[pos], board[gap]];
    moves++;
    opts.onChange?.([...board]);
    opts.sound('key');
    render();
    if (isSolved(board)) finish();
  };

  const finish = () => {
    saved = null;
    document.removeEventListener('keydown', onKey, true);
    ro.disconnect();
    // Fill the gap so the picture is complete.
    const last = grid.children[GAP] as HTMLElement;
    last.textContent = tileText(cfg, GAP);
    last.classList.remove('gap');
    grid.classList.add('done');
    foot.textContent = cfg.done_text;
    close.remove();
    opts.sound('title');
    setTimeout(() => { root.hidden = true; opts.onSolved(); }, 1400);
  };

  const shut = () => {
    saved = board;
    document.removeEventListener('keydown', onKey, true);
    ro.disconnect();
    root.hidden = true;
    opts.onClose();
  };

  // Arrow keys move the tile that sits on that side of the gap, into it.
  const onKey = (e: KeyboardEvent) => {
    const gap = board.indexOf(GAP);
    const r = Math.floor(gap / N), c = gap % N;
    const map: Record<string, number | null> = {
      ArrowUp: r < N - 1 ? gap + N : null,
      ArrowDown: r > 0 ? gap - N : null,
      ArrowLeft: c < N - 1 ? gap + 1 : null,
      ArrowRight: c > 0 ? gap - 1 : null,
    };
    if (e.key in map) {
      e.preventDefault();
      e.stopPropagation();
      const p = map[e.key];
      if (p !== null) move(p);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      shut();
    } else {
      e.stopPropagation();
      e.preventDefault();
    }
  };
  document.addEventListener('keydown', onKey, true);
  close.addEventListener('click', shut);
  render();
}
