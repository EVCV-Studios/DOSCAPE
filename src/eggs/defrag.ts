// DEFRAG: the disk optimiser. A made-up drive of clusters, with gaps, that gets tidied one move at a time:
// the last used cluster goes into the first free gap. Clusters that cannot move stay where they are.
// Pure: the screen (src/ui/eggs/defrag.ts) draws it and paces it. Nothing real is touched.

export type Cell = 'used' | 'free' | 'fixed' | 'bad';
export interface Move { from: number; to: number }

/** A fragmented drive of n clusters. `rand` gives numbers from 0 up to 1. */
export function newDisk(n: number, rand: () => number): Cell[] {
  const size = Math.max(1, Math.floor(n));
  const cells: Cell[] = [];
  for (let i = 0; i < size; i++) {
    const r = rand();
    // The start of the drive is full (DOS keeps its own files there), the rest is a patchwork.
    if (i < Math.max(1, Math.floor(size * 0.04))) cells.push(r < 0.5 ? 'fixed' : 'used');
    else if (r < 0.012) cells.push('fixed');
    else if (r < 0.018) cells.push('bad');
    else cells.push(r < 0.5 ? 'used' : 'free');
  }
  return cells;
}

/** The next move, or null when the drive is tidy: every used cluster comes before every free one. */
export function nextMove(cells: readonly Cell[]): Move | null {
  const to = cells.indexOf('free');
  const from = cells.lastIndexOf('used');
  return to >= 0 && from > to ? { from, to } : null;
}

export function applyMove(cells: Cell[], m: Move): void {
  cells[m.to] = 'used';
  cells[m.from] = 'free';
}

/** How many moves the whole job takes. */
export function movesLeft(cells: readonly Cell[]): number {
  const c = [...cells];
  let n = 0;
  for (let m = nextMove(c); m; m = nextMove(c)) { applyMove(c, m); n++; }
  return n;
}

/** How fragmented it is, as a whole percentage: the share of the space up to the last file that is gaps. 0 once tidy. */
export function fragmentation(cells: readonly Cell[]): number {
  const last = cells.lastIndexOf('used');
  if (last < 0) return 0;
  let gaps = 0, used = 0;
  for (let i = 0; i <= last; i++) {
    if (cells[i] === 'free') gaps++;
    else if (cells[i] === 'used') used++;
  }
  return Math.round((gaps / Math.max(1, gaps + used)) * 100);
}

/** What the drive says at the end. */
export function defragVerdict(before: number, stopped: boolean): string[] {
  if (stopped) return ['Optimization stopped.', 'Your files are fine.', 'Some are a bit further apart.'];
  return ['Finished condensing.', 'Drive C: is now 0% fragmented.', `It was ${before}%.`, 'Nothing feels any different.'];
}
