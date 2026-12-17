// Disk 0, the secret level on the magazine's cover disk (src/disk0.ts, secret/disk0.yaml), and its crack
// intro (src/eggs/cracktro.ts). The chapter itself is played through by tests/chapters.test.ts.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DISK0_DATA, disk0Data, driveAStep, startDisk0 } from '../src/disk0';
import { CHAPTER_META, DAILY_CHAPTER, DISK0_CHAPTER, DISK0_NIGHT_CHAPTER, LAST_CHAPTER, isSideChapter } from '../src/engine/chapters';
import { intro, step, type State } from '../src/engine/game';
import { dosStep } from '../src/engine/dos';
import { finishTurn, lockedAfterHelp, noteWin } from '../src/session';
import { newProfile, SECRETS } from '../src/profile';
import { achievements } from '../src/engine/achievements';
import { LOGO, SCROLL_TEXT, TUNE, TUNE_ROWS, WAVE_ROWS, centre, scrollerRows } from '../src/eggs/cracktro';
import { freq } from '../src/eggs/tracker';
import type { Line } from '../src/engine/types';

const said = (lines: Line[]) => lines.map((l) => l.text).join('\n');
const SOLUTION = DISK0_DATA.solution as string[];

/** A run of Disk 0 played to the end; `before` is its mode before the last command. */
function won(chapter = DISK0_CHAPTER): { run: State; before: string; lines: Line[] } {
  const run = startDisk0(0, chapter);
  const solution = (disk0Data(chapter).solution as unknown[]).filter((c): c is string => typeof c === 'string');
  if (chapter === DISK0_NIGHT_CHAPTER) run.flags.boardOn = true; // the switchboard's wires puzzle is solved on screen
  for (const c of solution.slice(0, -1)) step(run, c, 1000);
  const before = run.mode;
  const lines = step(run, solution[solution.length - 1], 2000);
  return { run, before, lines };
}

describe('finding it', () => {
  it('the magazine says the cover disk is in drive A:', () => {
    expect(said(dosStep(['MAGS'], 'type floppy37.txt').lines)).toMatch(/COVER DISK: DISK 0[\s\S]*drive A:/);
  });
  it('A: lists the disk and says how to run it; TYPE reads the NFO; A:UNIT7 runs it', () => {
    for (const t of ['A:', 'a:', 'dir a:', 'A:\\']) expect(said(driveAStep(t)!.lines), t).toMatch(/UNIT7\s+EXE[\s\S]*A:UNIT7/);
    expect(said(driveAStep('type a:nfo.txt')!.lines)).toContain('THE NIGHT SHIFT');
    for (const t of ['A:UNIT7', 'a:unit7.exe', 'A:\\UNIT7']) expect(driveAStep(t), t).toEqual({ lines: [], run: DISK0_CHAPTER });
    expect(driveAStep('B:')!.lines.map((l) => l.text)).toContain('Not ready reading drive B');
    for (const t of ['DIR', 'CD MAGS', 'UNIT7', 'AA:']) expect(driveAStep(t), t).toBeNull();
  });
  it('DOS itself does not answer A: (the screen asks driveAStep first)', () => {
    expect(readFileSync('src/main.ts', 'utf8')).toMatch(/const driveA = driveAStep\(text, profile\.secrets\);\s*if \(driveA\)/);
  });
});

describe('the level', () => {
  it('is never in the menus, and is a side chapter like the daily disk', () => {
    expect(CHAPTER_META.some((c) => c.n === DISK0_CHAPTER)).toBe(false);
    expect(DISK0_CHAPTER).toBeGreaterThan(LAST_CHAPTER);
    expect(isSideChapter(DISK0_CHAPTER) && isSideChapter(DAILY_CHAPTER) && !isSideChapter(1)).toBe(true);
  });
  it('opens with its own title, not a chapter number', () => {
    const text = said(intro(startDisk0(0)));
    expect(text).toContain('DISK 0: UNIT 7');
    expect(text).not.toContain('CHAPTER 99998');
  });
  it('the shelf shows the gaps the cage code is made of', () => {
    const run = startDisk0(0);
    step(run, 'n', 0);
    const shelf = said(step(run, 'examine shelf', 0));
    const missing = Array.from({ length: 12 }, (_, i) => i + 1).filter((n) => !shelf.includes(`[${String(n).padStart(2)}]`));
    expect(missing.join('')).toBe('479');
  });
  it('the win screen keeps no rank and goes back to DOS', () => {
    const { run, lines } = won();
    expect(run.mode).toBe('won');
    const text = said(lines);
    expect(text).toContain('UNIT 7 IS ON');
    expect(text).toContain('Press ENTER to go back to DOS.');
    expect(text).not.toContain('RANK');
  });
});

describe('escaping it', () => {
  it('is a secret of its own with an achievement, but not one of the counted secrets or a chapter record', () => {
    const p = newProfile(0);
    const { run, before, lines } = won();
    expect(noteWin(p, run, before)).toBe(false);
    expect(finishTurn(p, run, before, lines)).toBe(true);
    expect(p.secrets).toContain('disk0');
    expect(SECRETS).not.toContain('disk0');
    expect(p.chapters[DISK0_CHAPTER]).toBeUndefined();
    expect(achievements(p).find((a) => a.id === 'disk0-escape')).toMatchObject({ unlocked: true, hidden: true });
    expect(finishTurn(p, run, before, [])).toBe(false); // only the first time
    expect(lockedAfterHelp(p, { ...run, helped: true })).toBe(false);
  });
  it('a helped run gets nothing', () => {
    const p = newProfile(0);
    const { run, before, lines } = won();
    run.helped = true;
    expect(finishTurn(p, run, before, lines)).toBe(false);
    expect(p.secrets).not.toContain('disk0');
  });
  it('is never saved over the story run, and its hints are free (main.ts)', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toContain('if (isDisk0Chapter(run?.chapter)) return; // Disk 0 is played in one sitting');
    expect(main).toMatch(/isSideChapter\(run\.chapter\) \|\| weekly \? undefined : hintGate/);
  });
});

describe('the crack intro', () => {
  it('the logo fits a phone (40 columns) and the crew is made up', () => {
    for (const l of LOGO) expect(l.length).toBeLessThanOrEqual(40);
    expect(SCROLL_TEXT).toContain('THE NIGHT SHIFT');
    expect(SCROLL_TEXT).toMatch(/PRESS ANY KEY/);
  });
  it('the scroller is a band of WAVE_ROWS lines, the given width, carrying the text in order', () => {
    const rows = scrollerRows('ABCDEFGHIJ', 2, 6);
    expect(rows).toHaveLength(WAVE_ROWS);
    for (const r of rows) expect(r).toHaveLength(6);
    // Read down each column: one letter per column, in order from the offset, wrapping round.
    const cols = Array.from({ length: 6 }, (_, x) => rows.map((r) => r[x]).join('').trim());
    expect(cols.join('')).toBe('CDEFGH');
    expect(scrollerRows('ABC', 4, 3).map((r) => r.replace(/ /g, '')).join('')).toHaveLength(3);
    expect(scrollerRows('', 0, 5)).toEqual(Array(WAVE_ROWS).fill('     '));
  });
  it('centre pads and cuts', () => {
    expect(centre('AB', 6)).toBe('  AB  ');
    expect(centre('ABCDEFG', 4)).toBe('ABCD');
  });
  it('the tune has a note name BLIPTRAK can play in every filled cell, and loops at TUNE_ROWS', () => {
    for (const chan of TUNE) {
      expect(chan).toHaveLength(TUNE_ROWS);
      for (const n of chan) if (n) expect(freq(n), n).toBeGreaterThan(0);
    }
  });
});

describe('the second level, NIGHT SHIFT', () => {
  it('is not on the disk until UNIT 7 has been escaped', () => {
    expect(said(driveAStep('A:')!.lines)).not.toContain('NIGHT');
    expect(driveAStep('A:NIGHT')).toBeNull(); // a bad command, like any other
    const after = driveAStep('dir a:', ['disk0'])!;
    expect(said(after.lines)).toMatch(/UNIT7\s+EXE[\s\S]*NIGHT\s+EXE[\s\S]*3 file\(s\)\s+56,425 bytes[\s\S]*A:NIGHT\./);
    for (const t of ['A:NIGHT', 'a:night.exe', 'A:\\NIGHT']) expect(driveAStep(t, ['disk0']), t).toEqual({ lines: [], run: DISK0_NIGHT_CHAPTER });
    expect(driveAStep('A:UNIT7', ['disk0'])).toEqual({ lines: [], run: DISK0_CHAPTER }); // the first can still be played
    expect(said(driveAStep('type a:nfo.txt', ['disk0'])!.lines)).toContain('finish');
  });
  it('UNIT 7\'s win says a new file has turned up', () => {
    expect(said(won().lines)).toContain('a file on it that was not there before');
  });
  it('is a side chapter with its own title, and the gatehouse number is on the clock', () => {
    expect(isSideChapter(DISK0_NIGHT_CHAPTER)).toBe(true);
    expect(CHAPTER_META.some((c) => c.n === DISK0_NIGHT_CHAPTER)).toBe(false);
    const run = startDisk0(0, DISK0_NIGHT_CHAPTER);
    expect(said(intro(run))).toMatch(/^[\s\S]*DISK 0: NIGHT SHIFT/);
    expect(said(step(run, 'examine clock', 0))).toContain('3:12');
    step(run, 'n', 0);
    expect(said(step(run, 'examine list', 0))).toContain('same as the office clock');
  });
  it('the phone is dead until the switchboard is fixed, and the door needs clocking off', () => {
    const run = startDisk0(0, DISK0_NIGHT_CHAPTER);
    expect(said(step(run, 'enter 312', 0))).toContain('ALL CALLS VIA SWITCHBOARD');
    run.flags.boardOn = true;
    expect(said(step(run, 'enter 100', 0))).toContain('NOT IN USE');
    expect(said(step(run, 'enter 312', 0))).toContain('Gatehouse');
    expect(said(step(run, 'e', 0))).toContain('NOT CLOCKED OFF');
    expect(run.mode).not.toBe('won');
  });
  it('escaping it earns its own secret and achievement, once', () => {
    const p = newProfile(0);
    const { run, before, lines } = won(DISK0_NIGHT_CHAPTER);
    expect(run.mode).toBe('won');
    expect(said(lines)).toContain('CLOCKED OFF');
    expect(said(lines)).not.toContain('RANK');
    expect(finishTurn(p, run, before, lines)).toBe(true);
    expect(p.secrets).toEqual(['disk0-night']);
    expect(achievements(p).find((a) => a.id === 'disk0-night')).toMatchObject({ unlocked: true, hidden: true });
    expect(finishTurn(p, run, before, [])).toBe(false);
  });
});
