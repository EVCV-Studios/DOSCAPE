import { describe, it, expect } from 'vitest';
import { dosStep, promptOf } from '../src/engine/dos';
import { newProfile, recordWin, isUnlocked, exportCode, importCode, fixProfile } from '../src/profile';
import { startChapter } from '../src/engine/chapters';
import { step } from '../src/engine/game';
import { BRAND } from '../src/brand';

const G = BRAND.gui, X = BRAND.exe;

const txt = (r: { lines: { text: string }[] }) => r.lines.map((l) => l.text).join('\n');

describe('DOS prompt', () => {
  it('lists the root, including the hidden PANES folder', () => {
    const r = dosStep([], 'dir');
    expect(txt(r)).toMatch(new RegExp(`${G}\\s+<DIR>`));
    expect(txt(r)).toContain(`${X.padEnd(8)} EXE`);
  });
  it('changes folder and back, real-DOS style', () => {
    let r = dosStep([], `cd ${G}`);
    expect(promptOf(r.cwd)).toBe(`C:\\${G}>`);
    r = dosStep(r.cwd, 'cd..');
    expect(r.cwd).toEqual([]);
    expect(txt(dosStep([], 'cd nowhere'))).toBe('Invalid directory');
  });
  it('types files and hints at PANES in AUTOEXEC.BAT', () => {
    expect(txt(dosStep([], 'type autoexec.bat'))).toContain(`C:\\${G}\\${G}`);
  });
  it('launches PANES from its folder or by path, and the game from anywhere', () => {
    expect(dosStep([G], G.toLowerCase()).launch).toBe('panes');
    expect(dosStep([], `c:\\${G}\\${G}.com`.toLowerCase()).launch).toBe('panes');
    expect(dosStep(['DOS'], X.toLowerCase()).launch).toBe('menu');
  });
  it('refuses unknown and destructive commands', () => {
    expect(txt(dosStep([], 'win'))).toBe('Bad command or file name');
    expect(txt(dosStep([], 'del command.com'))).toMatch(/Write protect/);
    expect(dosStep([], 'cls').cls).toBe(true);
  });
});

describe('profile', () => {
  it('unlocks chapter 2 only after chapter 1 is escaped, and keeps best stats', () => {
    const p = newProfile(0);
    expect(isUnlocked(p, 2)).toBe(false);
    const s = startChapter(1, 0);
    Object.assign(s, { mode: 'won', moves: 90, hints: 3, finishedAt: 120_000 });
    recordWin(p, s);
    expect(isUnlocked(p, 2)).toBe(true);
    Object.assign(s, { moves: 60, hints: 0, finishedAt: 300_000 });
    recordWin(p, s);
    expect(p.chapters[1]).toMatchObject({ bestMoves: 60, fewestHints: 0, bestTimeMs: 120_000, bestRank: 'GHOST' });
  });
  it('round-trips a save code, and rejects junk', () => {
    const p = newProfile(0);
    p.name = 'ZOË 1';
    const s = startChapter(2, 0);
    step(s, 'down');
    const back = importCode(exportCode(p, s));
    expect(back?.p.name).toBe('ZOË 1');
    expect(back?.r?.room).toBe('boiler');
    expect(importCode('hello')).toBeNull();
    expect(importCode('LKD1-!!!')).toBeNull();
  });
  it('fills in missing settings on old profiles', () => {
    const p = fixProfile({ v: 1, name: 'X', settings: { sound: false } } as never);
    expect(p.settings).toMatchObject({ sound: false, speed: 'normal', phosphor: 'green' });
  });
});
