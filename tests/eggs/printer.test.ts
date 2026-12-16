// PRINT: what goes on the paper, and the DOS command that sends it.

import { describe, it, expect } from 'vitest';
import { COLS, MAX_LINES, reportLines, sheet, wrap } from '../../src/eggs/printer';
import { HELP, RESERVED_COMMANDS, dosStep } from '../../src/engine/dos';
import { newProfile } from '../../src/profile';

const now = new Date(2026, 11, 16, 9, 5);

describe('wrap', () => {
  it('breaks long lines at spaces and keeps short ones', () => {
    expect(wrap('short')).toEqual(['short']);
    expect(wrap('')).toEqual(['']);
    const long = 'the quick brown fox jumps over the lazy dog and keeps on running far away';
    const w = wrap(long);
    for (const l of w) expect(l.length).toBeLessThanOrEqual(COLS);
    expect(w.join(' ')).toBe(long);
  });
  it('cuts a word longer than the paper', () => {
    expect(wrap('X'.repeat(COLS + 5))).toEqual(['X'.repeat(COLS), 'XXXXX']);
  });
});

describe('the sheet', () => {
  it('has a header with the title and date, and every line fits the paper', () => {
    const s = sheet('C:\\README.TXT', ['hello'], now);
    expect(s.jammed).toBe(false);
    expect(s.lines.join('\n')).toContain('C:\\README.TXT');
    expect(s.lines.join('\n')).toContain('16-12-2026  09:05');
    expect(s.lines).toContain('hello');
    for (const l of s.lines) expect(l.length, l).toBeLessThanOrEqual(COLS);
  });
  it('jams rather than running past one sheet', () => {
    const s = sheet('LONG', Array.from({ length: 200 }, (_, i) => `line ${i}`), now);
    expect(s.jammed).toBe(true);
    expect(s.lines.length).toBe(MAX_LINES);
    expect(s.lines.join('\n')).toContain('PAPER JAM');
  });
});

describe('the progress report', () => {
  it('says so when nothing is escaped yet', () => {
    expect(reportLines(newProfile(0), now).join('\n')).toContain('No chapters escaped yet.');
  });
  it('lists only escaped chapters, with times and ranks but no rooms', () => {
    const p = newProfile(0);
    p.chapters[1] = { plays: 2, done: true, bestTimeMs: 125_000, bestMoves: 40, fewestHints: 1, bestRank: 'LOCKSMITH' };
    p.chapters[2] = { plays: 1, done: false, bestTimeMs: 0, bestMoves: 0, fewestHints: 0, bestRank: 'LUCKY' };
    const r = reportLines(p, now);
    const t = r.join('\n');
    expect(t).toMatch(/^1\s+2m 05s\s+40\s+1\s+LOCKSMITH$/m);
    expect(t).not.toMatch(/^2\s/m);
    for (const l of sheet('PROGRESS REPORT', r, now).lines) expect(l.length, l).toBeLessThanOrEqual(COLS);
  });
});

describe('the PRINT command', () => {
  it('is reserved and in HELP', () => {
    expect(RESERVED_COMMANDS).toContain('PRINT');
    expect(HELP.join('\n')).toContain('PRINT');
  });
  it('alone prints the progress report, from any folder', () => {
    expect(dosStep(['MAGS'], 'print').print).toEqual({ title: 'PROGRESS REPORT' });
  });
  it('prints a text file with its full path', () => {
    const r = dosStep(['MAGS'], 'print floppy37.txt');
    expect(r.print!.title).toBe('C:\\MAGS\\FLOPPY37.TXT');
    expect(r.print!.lines![0]).toContain('FLOPPY FORTNIGHTLY');
    expect(dosStep([], 'print c:\\mags\\floppy37.txt').print!.title).toBe('C:\\MAGS\\FLOPPY37.TXT');
  });
  it('refuses programs, folders and missing files', () => {
    for (const [cwd, cmd] of [[['DOS'], 'print defrag.exe'], [[], 'print dos'], [[], 'print nope.txt']] as const) {
      const r = dosStep([...cwd], cmd);
      expect(r.print, cmd).toBeUndefined();
      expect(r.lines.length).toBeGreaterThan(0);
    }
  });
});
