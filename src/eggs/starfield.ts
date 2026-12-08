// The screensaver's drawing, as pure functions: a field of characters that
// stream out of the middle of the screen. No DOM, no clock. The UI calls
// stepStars every frame and renderStars to get the text to show.

export interface Star { x: number; y: number; z: number }

/** mulberry32: a small seeded random number generator (0 <= n < 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_Z = 1;

export function makeStars(n: number, rnd: () => number): Star[] {
  return Array.from({ length: n }, () => ({ x: rnd() * 2 - 1, y: rnd() * 2 - 1, z: rnd() * MAX_Z + 0.02 }));
}

/** Move every star towards the viewer. `dt` is in seconds. */
export function stepStars(stars: Star[], dt: number, rnd: () => number, speed = 0.35): void {
  for (const s of stars) {
    s.z -= speed * dt;
    if (s.z <= 0.02) {
      s.x = rnd() * 2 - 1;
      s.y = rnd() * 2 - 1;
      s.z = MAX_Z;
    }
  }
}

/** Far stars are dots; near ones are bigger, and a few are an '@' (mail). */
export function glyphFor(z: number, i: number): string {
  if (z > 0.75) return '.';
  if (z > 0.5) return i % 9 === 0 ? ':' : '.';
  if (z > 0.3) return i % 7 === 0 ? '@' : '+';
  if (z > 0.15) return i % 5 === 0 ? '@' : '*';
  return i % 3 === 0 ? '@' : '*';
}

/** One frame as text: `rows` lines of `cols` characters (cells are about twice as tall as wide). */
export function renderStars(stars: Star[], cols: number, rows: number): string {
  const grid: string[][] = Array.from({ length: rows }, () => Array<string>(cols).fill(' '));
  stars.forEach((s, i) => {
    // Perspective: the same star appears further from the middle as it nears.
    const px = Math.floor(cols / 2 + (s.x / s.z) * (cols / 4));
    const py = Math.floor(rows / 2 + (s.y / s.z) * (rows / 4));
    if (px < 0 || px >= cols || py < 0 || py >= rows) return;
    // The nearest star wins a cell.
    const cur = grid[py][px];
    const g = glyphFor(s.z, i);
    if (cur === ' ' || nearness(g) > nearness(cur)) grid[py][px] = g;
  });
  return grid.map((r) => r.join('')).join('\n');
}

function nearness(g: string): number {
  return g === '@' ? 4 : g === '*' ? 3 : g === '+' ? 2 : g === ':' ? 1 : 0;
}

/** Put a line of text in the middle of a rendered frame (the hint line). */
export function stampCentre(frame: string, text: string, cols: number): string {
  const lines = frame.split('\n');
  if (!lines.length) return frame;
  const row = Math.floor(lines.length / 2);
  const t = ` ${text} `.slice(0, cols);
  const x = Math.max(0, Math.floor((cols - t.length) / 2));
  const base = lines[row].padEnd(cols, ' ');
  lines[row] = base.slice(0, x) + t + base.slice(x + t.length);
  return lines.join('\n');
}
