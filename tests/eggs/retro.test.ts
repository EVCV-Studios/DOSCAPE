import { describe, expect, it } from 'vitest';
import { makeRng } from '../../src/engine/rng';
import { dosStep, RESERVED_COMMANDS } from '../../src/engine/dos';
import {
  bossSheet, CRAWL_MS, DEGAUSS_REST_MS, degaussReady, lineNoise, mhzText, PICKUP_AFTER, pickupDue, printMs, retroStep, SHEET_ITEMS,
} from '../../src/eggs/retro';
import { applyMove, defragVerdict, fragmentation, movesLeft, newDisk, nextMove, type Cell } from '../../src/eggs/defrag';

const rand = (seed: number) => { const r = makeRng(seed); return () => r.next(); };

describe('TURBO', () => {
  it('changes nothing when on, and makes text crawl when off', () => {
    expect(printMs(0, true)).toBe(0);
    expect(printMs(12, true)).toBe(12);
    expect(printMs(0, false)).toBe(CRAWL_MS);
    expect(printMs(30, false)).toBe(90);
  });

  it('shows two digits on the display', () => {
    expect(mhzText(true)).toBe('66');
    expect(mhzText(false)).toBe(' 8');
  });

  it('TURBO toggles, TURBO ON and OFF set it, from any folder', () => {
    expect(retroStep('turbo', true)?.turbo).toBe(false);
    expect(retroStep('TURBO', false)?.turbo).toBe(true);
    expect(retroStep('turbo on', true)?.turbo).toBe(true);
    expect(retroStep('TURBO OFF', true)?.turbo).toBe(false);
    expect(retroStep('C:\\DOS\\TURBO.COM off', true)?.turbo).toBe(false);
    const bad = retroStep('turbo maybe', true)!;
    expect(bad.turbo).toBeUndefined();
    expect(bad.lines[0].text).toMatch(/Usage/);
  });

  it('leaves every other command to DOS', () => {
    for (const c of ['dir', 'turbos', 'TURBOCHARGE', 'type monitor.txt', 'degaussing']) expect(retroStep(c, true)).toBeNull();
  });
});

describe('degauss', () => {
  it('is a command too, for a desktop with no buttons drawn', () => {
    expect(retroStep('degauss', true)).toEqual({ lines: [], degauss: true });
  });

  it('only clicks when pressed again before the coil has cooled', () => {
    expect(degaussReady(null, 1000)).toBe(true);
    expect(degaussReady(1000, 1000 + DEGAUSS_REST_MS - 1)).toBe(false);
    expect(degaussReady(1000, 1000 + DEGAUSS_REST_MS)).toBe(true);
    expect(degaussReady(5000, 1000)).toBe(true); // the clock went back: never stuck
  });
});

describe('the DOS drive', () => {
  it('DEFRAG runs the optimiser from any folder, and is listed in HELP and C:\\DOS', () => {
    expect(dosStep([], 'defrag').launch).toBe('defrag');
    expect(dosStep(['GAMES'], 'DEFRAG C:').launch).toBe('defrag');
    expect(dosStep(['DOS'], 'defrag.exe').launch).toBe('defrag');
    expect(dosStep([], 'help').lines.some((l) => l.text.includes('DEFRAG'))).toBe(true);
    expect(dosStep(['DOS'], 'dir').lines.some((l) => /DEFRAG/.test(l.text))).toBe(true);
  });

  it('MONITOR.TXT explains the buttons, and fits a phone', () => {
    const lines = dosStep(['DOS'], 'type monitor.txt').lines.map((l) => l.text);
    expect(lines.join(' ')).toMatch(/DEGAUSS/);
    expect(lines.join(' ')).toMatch(/TURBO/);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(38);
  });

  it('no hunt can hide a file under the new command names', () => {
    for (const c of ['TURBO', 'DEGAUSS', 'DEFRAG']) expect(RESERVED_COMMANDS).toContain(c);
  });
});

describe('the boss key spreadsheet', () => {
  for (const [cols, rows] of [[38, 14], [38, 30], [80, 25], [120, 60], [10, 3]] as const) {
    it(`fills a ${cols} by ${rows} screen and its totals add up`, () => {
      const { lines, cursor } = bossSheet(cols, rows, rand(cols * rows));
      const W = Math.max(31, cols);
      expect(lines.length).toBe(Math.max(12, rows));
      for (const l of lines) expect(l.length).toBeLessThanOrEqual(W);
      // The highlighted cell is the first item's name.
      expect(lines[cursor[0]].slice(cursor[1], cursor[1] + cursor[2]).trim()).toBe(SHEET_ITEMS[0]);
      // Each item row: the quarters add up to its total.
      const money = /\d+\.\d\d/g;
      const rowsWithNumbers = lines.filter((l) => /^\s*\d+ [A-Z][a-z]/.test(l) && /\d+\.\d\d/.test(l));
      expect(rowsWithNumbers.length).toBeGreaterThan(0);
      for (const l of rowsWithNumbers) {
        const nums = l.match(money)!.map(Number);
        const total = nums.pop()!;
        expect(Math.round(nums.reduce((a, b) => a + b, 0) * 100)).toBe(Math.round(total * 100));
      }
      const totalRow = lines.find((l) => /^\s*\d+ TOTAL /.test(l))!;
      const sums = totalRow.match(money)!.map(Number);
      const grand = sums.pop()!;
      expect(Math.round(sums.reduce((a, b) => a + b, 0) * 100)).toBe(Math.round(grand * 100));
    });
  }
});

describe('somebody picks up the phone', () => {
  it('never in the first few lines of a call, and once a session at most', () => {
    const always = () => 0;
    for (let t = 0; t < PICKUP_AFTER; t++) expect(pickupDue(t, false, always)).toBe(false);
    expect(pickupDue(PICKUP_AFTER, false, always)).toBe(true);
    expect(pickupDue(PICKUP_AFTER + 10, true, always)).toBe(false);
    expect(pickupDue(PICKUP_AFTER + 10, false, () => 0.99)).toBe(false);
  });

  it('fills the line with junk that fits the screen, then NO CARRIER and the reason', () => {
    for (const cols of [38, 80]) {
      const seq = lineNoise(cols, rand(cols));
      for (const l of seq) expect(l.text.length).toBeLessThanOrEqual(Math.max(cols - 1, 42));
      const texts = seq.map((l) => l.text);
      expect(texts).toContain('NO CARRIER');
      expect(texts.indexOf('NO CARRIER')).toBeGreaterThanOrEqual(3);
      expect(texts[texts.length - 1]).toMatch(/picked up the phone/);
    }
  });
});

describe('DEFRAG', () => {
  it('ends with every file before every gap, and nothing lost or moved that cannot move', () => {
    for (const seed of [1, 2, 3, 99]) {
      const cells = newDisk(400, rand(seed));
      const start = [...cells];
      const count = (c: Cell[], k: Cell) => c.filter((x) => x === k).length;
      const expected = movesLeft(cells);
      expect(fragmentation(cells)).toBeGreaterThan(0);
      let moves = 0;
      for (let m = nextMove(cells); m; m = nextMove(cells)) {
        expect(m.from).toBeGreaterThan(m.to);
        applyMove(cells, m);
        moves++;
      }
      expect(moves).toBe(expected);
      expect(fragmentation(cells)).toBe(0);
      expect(count(cells, 'used')).toBe(count(start, 'used'));
      start.forEach((c, i) => { if (c === 'fixed' || c === 'bad') expect(cells[i]).toBe(c); });
      const lastUsed = cells.lastIndexOf('used');
      expect(cells.slice(0, lastUsed).includes('free')).toBe(false);
    }
  });

  it('a tidy or empty drive has nothing to do', () => {
    expect(nextMove(['used', 'used', 'free', 'free'])).toBeNull();
    expect(nextMove(['free', 'fixed'])).toBeNull();
    expect(fragmentation(['free', 'free'])).toBe(0);
  });

  it('says how it went', () => {
    expect(defragVerdict(37, false).join(' ')).toMatch(/0% fragmented.*It was 37%/);
    expect(defragVerdict(37, true)[0]).toMatch(/stopped/);
  });
});
