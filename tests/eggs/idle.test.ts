import { describe, it, expect } from 'vitest';
import { idleTracker, intervalGate } from '../../src/eggs/idle';

describe('idleTracker', () => {
  it('is idle only after the whole period', () => {
    const t = idleTracker(120_000, 0);
    expect(t.isIdle(119_999)).toBe(false);
    expect(t.isIdle(120_000)).toBe(true);
  });
  it('fires once, then waits for a touch', () => {
    const t = idleTracker(1000, 0);
    expect(t.fire(500)).toBe(false);
    expect(t.fire(1000)).toBe(true);
    expect(t.fire(2000)).toBe(false);
    t.touch(2500);
    expect(t.fire(3000)).toBe(false);
    expect(t.idleFor(3000)).toBe(500);
    expect(t.fire(3500)).toBe(true);
  });
  it('a touch before the period resets the clock', () => {
    const t = idleTracker(1000, 0);
    t.touch(900);
    expect(t.isIdle(1500)).toBe(false);
    expect(t.isIdle(1900)).toBe(true);
  });
});

describe('intervalGate', () => {
  it('opens once per period', () => {
    const g = intervalGate(20_000, 0);
    expect(g(19_999)).toBe(false);
    expect(g(20_000)).toBe(true);
    expect(g(20_001)).toBe(false);
    expect(g(40_000)).toBe(true);
  });
});
