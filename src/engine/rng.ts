// A small seeded random number generator (mulberry32). The same seed always gives the
// same numbers, on every device, so a chapter layout or a daily puzzle can be rebuilt
// from one number. The engine never uses the browser's own random function: only the
// screen may use it, to pick a seed.

export interface Rng {
  /** A number from 0 up to (not including) 1. */
  next(): number;
  /** A whole number from 0 up to (not including) n. */
  int(n: number): number;
  /** One of the entries. */
  pick<T>(list: readonly T[]): T;
  /** A shuffled copy (Fisher-Yates). */
  shuffle<T>(list: readonly T[]): T[];
}

/** Turn any text into a seed number (FNV-1a). Handy for "puzzle id + seed". */
export function hashText(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function makeRng(seed: number): Rng {
  let a = (Math.trunc(seed) >>> 0) || 0x9e3779b9; // (never start from 0)
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  return {
    next,
    int,
    pick: (list) => list[int(list.length)],
    shuffle: (list) => {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

/** A generator for one named thing (a puzzle, say) inside a run's seed. */
export const rngFor = (seed: number, name: string): Rng => makeRng((Math.trunc(seed) ^ hashText(name)) >>> 0);
