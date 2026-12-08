import { describe, it, expect } from 'vitest';
import { fallPlan, wrapMessage, layoutMessage } from '../../src/eggs/fall';

describe('fallPlan', () => {
  const lines = ['AB  C', ' B', 'A  C', ''];
  it('drops every non-space character down its own column', () => {
    const p = fallPlan(lines, 4);
    expect(p.cells.length).toBe(6);
    // column 0 holds A (row 0) and A (row 2): they land on rows 3 and 2
    const col0 = p.cells.filter((c) => c.x === 0).sort((a, b) => a.y - b.y);
    expect(col0.map((c) => c.toY)).toEqual([2, 3]);
    // nothing lands on the same cell as another, and nothing floats above where it was
    const spots = new Set(p.cells.map((c) => `${c.x},${c.toY}`));
    expect(spots.size).toBe(p.cells.length);
    for (const c of p.cells) { expect(c.toY).toBeGreaterThanOrEqual(c.y); expect(c.toY).toBeLessThan(4); }
  });
  it('keeps the characters in each column in their original order', () => {
    const p = fallPlan(['X', 'Y', 'Z', ''], 4);
    const by = [...p.cells].sort((a, b) => a.toY - b.toY).map((c) => c.ch);
    expect(by).toEqual(['X', 'Y', 'Z']);
  });
  it('lets characters that already sit at the bottom stay put', () => {
    const p = fallPlan(['', 'Q'], 2);
    expect(p.cells[0]).toMatchObject({ y: 1, toY: 1, ms: 0 });
  });
  it('is deterministic for a seed and paced within a budget', () => {
    const big = Array.from({ length: 24 }, (_, i) => String.fromCharCode(65 + (i % 26)).repeat(80));
    const a = fallPlan(big, 24, 7), b = fallPlan(big, 24, 7);
    expect(a).toEqual(b);
    expect(a.totalMs).toBeLessThan(5000);
    // the full screen has no room to move at all
    expect(a.cells.every((c) => c.toY === c.y)).toBe(true);
  });
  it('gives later release times to fewer fall-ready characters, never negative', () => {
    const p = fallPlan(lines, 4, 3);
    for (const c of p.cells) { expect(c.delay).toBeGreaterThanOrEqual(0); expect(c.ms).toBeGreaterThanOrEqual(0); }
    expect(p.totalMs).toBe(Math.max(...p.cells.map((c) => c.delay + c.ms)));
  });
  it('handles an empty screen', () => {
    const p = fallPlan([], 0);
    expect(p.cells).toEqual([]);
  });
});

describe('message layout', () => {
  it('wraps and centres', () => {
    expect(wrapMessage('one two three four', 9)).toEqual(['one two', 'three', 'four']);
    expect(wrapMessage('abcdefghijkl', 5)).toEqual(['abcde', 'fghij', 'kl']);
    const l = layoutMessage('HELLO', 80, 24);
    expect(l).toHaveLength(1);
    expect(l[0].x).toBe(Math.floor((80 - 5) / 2));
    expect(l[0].y).toBeLessThan(24);
  });
});
