// BADGER'S CASTLE and its code wheel: the wheel's sums, the copy protection and where it lives.

import { describe, it, expect } from 'vitest';
import {
  BASE, INNER, OUTER, SIZE, TRIES, WINDOW_SLOTS, answerOf, askQuestion, badgerStart, badgerStep, questionLines, turnFor, underOf, windowShows,
} from '../../src/eggs/codewheel';
import { dosStep } from '../../src/engine/dos';
import type { Line } from '../../src/engine/types';

const said = (r: { lines: Line[] }) => r.lines.map((l) => l.text).join('\n');

describe('the code wheel', () => {
  it('has twelve of everything, all different', () => {
    expect(OUTER).toHaveLength(SIZE);
    expect(INNER).toHaveLength(SIZE);
    expect(new Set([...OUTER, ...INNER]).size).toBe(SIZE * 2);
    for (const ring of BASE) expect(ring).toHaveLength(SIZE);
    const all = BASE.flat();
    expect(new Set(all).size).toBe(all.length);
    for (const n of all) expect(n).toBeGreaterThanOrEqual(100);
  });
  it('the numbers on the base never change (players write them down)', () => {
    expect(BASE.map((r) => r.join(','))).toMatchSnapshot();
  });
  it('turning so an animal sits under a thing puts it there', () => {
    for (let i = 0; i < SIZE; i++) for (let o = 0; o < SIZE; o++) expect(underOf(i, turnFor(i, o))).toBe(o);
  });
  it('each window shows a different number at every turn', () => {
    for (let w = 0; w < WINDOW_SLOTS.length; w++) {
      const seen = new Set(Array.from({ length: SIZE }, (_, t) => windowShows(w, t)));
      expect(seen.size).toBe(SIZE);
    }
  });
  it('answers a worked example', () => {
    // CAT (3) under FISH (7): turned 4. Window 2 is cut by EEL (5), so it is over position 9 of the middle ring.
    expect(turnFor(3, 7)).toBe(4);
    expect(answerOf({ inner: 3, outer: 7, window: 1 })).toBe(BASE[1][9]);
  });
  it('asks questions that stay on the wheel, even for rnd() = 1', () => {
    for (const r of [0, 0.5, 0.999, 1]) {
      const q = askQuestion(() => r);
      expect(q.inner).toBeLessThan(SIZE);
      expect(q.outer).toBeLessThan(SIZE);
      expect(q.window).toBeLessThan(3);
    }
  });
});

describe("BADGER'S CASTLE", () => {
  const q = { inner: 0, outer: 5, window: 2 };
  it('lives in C:\\BADGER, beside the wheel and a README, and both programs run', () => {
    expect(said(dosStep([], 'dir'))).toMatch(/BADGER\s+<DIR>/);
    const dir = said(dosStep(['BADGER'], 'dir'));
    for (const f of ['BADGER', 'CODEWHL', 'README']) expect(dir).toContain(f);
    expect(dosStep(['BADGER'], 'badger').launch).toBe('badger');
    expect(dosStep(['BADGER'], 'codewhl').launch).toBe('codewheel');
    expect(said(dosStep(['BADGER'], 'type readme.txt'))).toContain('CODEWHL');
  });
  it('fits a phone', () => {
    const lines = [...badgerStart(q).lines, ...badgerStep(badgerStart(q).state, String(answerOf(q)), 'BRAMBLE').lines, ...questionLines(q)];
    for (const l of lines) expect(l.text.length, l.text).toBeLessThanOrEqual(38);
    for (const l of said(dosStep(['BADGER'], 'type readme.txt')).split('\n')) expect(l.length, l).toBeLessThanOrEqual(38);
  });
  it('names the animal, the thing and the window', () => {
    const t = said(badgerStart(q));
    expect(t).toContain('OWL');
    expect(t).toContain('BELL');
    expect(t).toContain('window 3');
  });
  it('the right number passes and prints the code', () => {
    const r = badgerStep(badgerStart(q).state, ` ${answerOf(q)} `, 'BRAMBLE');
    expect(r).toMatchObject({ state: null, passed: true });
    expect(said(r)).toContain('TRAINER BRAMBLE');
  });
  it('WHEEL opens the wheel without using a try; words are not answers', () => {
    const s = badgerStart(q).state;
    expect(badgerStep(s, 'wheel', 'X')).toMatchObject({ state: s, wheel: true });
    expect(badgerStep(s, 'banana', 'X').state).toEqual(s);
  });
  it(`gives up after ${TRIES} wrong numbers, and QUIT leaves`, () => {
    const wrong = String(answerOf(q) === 100 ? 101 : 100);
    let s = badgerStart(q).state;
    for (let i = 1; i < TRIES; i++) {
      const r = badgerStep(s, wrong, 'X');
      expect(r.state!.tries).toBe(i);
      s = r.state!;
    }
    const last = badgerStep(s, wrong, 'X');
    expect(last).toMatchObject({ state: null, failed: true });
    expect(said(last)).not.toContain('TRAINER');
    expect(badgerStep(badgerStart(q).state, 'quit', 'X').state).toBeNull();
  });
});
