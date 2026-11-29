// Fuse-box wiring puzzle: tap a piece of wire to turn it a quarter.
// Wire that carries power is drawn in double lines and glows brighter.
// Keyboard: arrows move the cursor, SPACE/ENTER turns, ESC steps back.

import { wireGrid, wireMask, wireLive, N, E, S, W, type WireGrid, type WiresCfg } from '../engine/kinds/wires';

const CENTRE_SINGLE: Record<number, string> = {
  [N | S]: '│', [E | W]: '─', [N | E]: '└', [E | S]: '┌', [S | W]: '┐', [W | N]: '┘',
};
const CENTRE_DOUBLE: Record<number, string> = {
  [N | S]: '║', [E | W]: '═', [N | E]: '╚', [E | S]: '╔', [S | W]: '╗', [W | N]: '╝',
};

/** A tile is 7 wide x 3 tall. */
function tileText(mask: number, live: boolean): string {
  const v = live ? '║' : '│';
  const h = live ? '═══' : '───';
  const mid = (live ? CENTRE_DOUBLE : CENTRE_SINGLE)[mask] ?? '+';
  return [
    `   ${mask & N ? v : ' '}   `,
    `${mask & W ? h : '   '}${mid}${mask & E ? h : '   '}`,
    `   ${mask & S ? v : ' '}   `,
  ].join('\n');
}

/** Random rotations that don't already solve it. */
export function scrambled(grid: WireGrid, rnd = Math.random): number[] {
  let r: number[];
  do r = grid.types.map(() => Math.floor(rnd() * 4));
  while (wireLive(grid, r).solved);
  return r;
}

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

let saved: number[] | null = null;
let savedFor: WiresCfg | null = null;

/** The wires are in the chapter file (puzzles: type: wires). */
export function openWires(root: HTMLElement, cfg: WiresCfg, opts: Opts) {
  const wg = wireGrid(cfg);
  if (savedFor !== cfg) saved = null;
  savedFor = cfg;
  const ok = (r?: number[]): r is number[] =>
    Array.isArray(r) && r.length === wg.types.length && r.every((v) => Number.isInteger(v) && v >= 0 && v <= 3) && !wireLive(wg, r).solved;
  const rots = ok(opts.start) ? [...opts.start] : saved ?? scrambled(wg, opts.rnd);
  let turns = 0;
  let cursor = 0;
  root.replaceChildren();
  root.hidden = false;

  const dialog = document.createElement('div');
  dialog.className = 'dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', `Wiring puzzle: ${cfg.title.trim()}`);
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.textContent = cfg.title;
  const grid = document.createElement('div');
  grid.className = 'board wires';
  const foot = document.createElement('div');
  foot.className = 'foot';
  const close = document.createElement('button');
  close.className = 'btn';
  close.type = 'button';
  close.textContent = '[ STEP BACK ]';
  dialog.append(bar, grid, foot, close);
  root.append(dialog);

  // Each tile is 7 chars wide and 3 rows tall, plus a 5-char label each side.
  const fit = () => {
    const base = parseFloat(getComputedStyle(root).fontSize);
    const charW = base / 2;
    const sw = (root.clientWidth - 4 * charW) / ((wg.w * 7 + 10) * charW + 12);
    const sh = (root.clientHeight - 7 * base) / (wg.h * 3 * base + 8);
    let k = Math.min(2.5, sw, sh);
    k = k >= 1 ? Math.floor(k * 2) / 2 : Math.max(0.5, k);
    grid.style.fontSize = `${base * k}px`;
  };
  fit();
  // Refit if the screen changes size (rotation, window resize, late layout).
  const ro = new ResizeObserver(fit);
  ro.observe(root);

  const label = (text: string, on: boolean) => {
    const d = document.createElement('div');
    d.className = 'wlabel' + (on ? ' live' : '');
    d.textContent = text;
    return d;
  };

  const render = () => {
    const { live, solved } = wireLive(wg, rots);
    const cells: HTMLElement[] = [];
    for (let y = 0; y < wg.h; y++) {
      cells.push(label(y === 0 ? 'POWER\n═════\n     ' : '     \n     \n     ', y === 0));
      for (let x = 0; x < wg.w; x++) {
        const i = y * wg.w + x;
        const b = document.createElement('button');
        b.type = 'button';
        const on = live.has(i);
        b.className = 'tile' + (on ? ' live' : '') + (i === cursor ? ' cur' : '');
        b.textContent = tileText(wireMask(wg.types[i], rots[i]), on);
        b.setAttribute('aria-label', `wire ${i + 1}${on ? ', powered' : ''}`);
        b.addEventListener('click', () => { cursor = i; turn(i); });
        cells.push(b);
      }
      const last = y === wg.h - 1;
      cells.push(label(last ? '     \n ►LOCK\n     ' : '     \n     \n     ', last && solved));
    }
    grid.replaceChildren(...cells);
    foot.textContent = `TURNS: ${turns}\nTAP A WIRE TO TURN IT`;
  };

  const turn = (i: number) => {
    rots[i] = (rots[i] + 1) & 3;
    turns++;
    opts.onChange?.([...rots]);
    opts.sound('key');
    render();
    if (wireLive(wg, rots).solved) finish();
  };

  const finish = () => {
    saved = null;
    document.removeEventListener('keydown', onKey, true);
    ro.disconnect();
    grid.classList.add('done');
    foot.textContent = cfg.done_text;
    close.remove();
    opts.sound('title');
    setTimeout(() => { root.hidden = true; opts.onSolved(); }, 1400);
  };

  const shut = () => {
    saved = rots;
    document.removeEventListener('keydown', onKey, true);
    ro.disconnect();
    root.hidden = true;
    opts.onClose();
  };

  const onKey = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const x = cursor % wg.w, y = Math.floor(cursor / wg.w);
    if (e.key === 'ArrowLeft' && x > 0) cursor--;
    else if (e.key === 'ArrowRight' && x < wg.w - 1) cursor++;
    else if (e.key === 'ArrowUp' && y > 0) cursor -= wg.w;
    else if (e.key === 'ArrowDown' && y < wg.h - 1) cursor += wg.w;
    else if (e.key === ' ' || e.key === 'Enter') { turn(cursor); return; }
    else if (e.key === 'Escape') { shut(); return; }
    else return;
    render();
  };
  document.addEventListener('keydown', onKey, true);
  close.addEventListener('click', shut);
  render();
}
