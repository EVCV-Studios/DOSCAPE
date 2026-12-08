import { describe, it, expect } from 'vitest';
import { makeStars, stepStars, renderStars, stampCentre, rng } from '../../src/eggs/starfield';

describe('starfield', () => {
  it('renders a frame of the right size and is repeatable for a seed', () => {
    const a = renderStars(makeStars(100, rng(5)), 40, 12);
    const b = renderStars(makeStars(100, rng(5)), 40, 12);
    expect(a).toBe(b);
    const rows = a.split('\n');
    expect(rows).toHaveLength(12);
    expect(rows.every((r) => r.length === 40)).toBe(true);
    expect(a).toMatch(/[.:+*@]/);
  });
  it('keeps stars alive by recycling them', () => {
    const r = rng(1);
    const s = makeStars(20, r);
    for (let i = 0; i < 200; i++) stepStars(s, 0.1, r);
    expect(s.every((x) => x.z > 0)).toBe(true);
  });
  it('stamps a hint line in the middle without changing the frame size', () => {
    const f = renderStars([], 30, 5);
    const g = stampCentre(f, 'LOOK AT THE FUSE BOX', 30);
    expect(g.split('\n')).toHaveLength(5);
    expect(g.split('\n')[2]).toContain('LOOK AT THE FUSE BOX');
    expect(g.split('\n').every((r) => r.length === 30)).toBe(true);
  });
});
