// BLIPTRAK, the music tracker in C:\SOUND: the songs are well formed, the rows fit a phone,
// and VEGPATCH.BLP's lead line spells the PIANO KEYS code, with the sample names saying so.

import { describe, it, expect } from 'vitest';
import { CHANNELS, NOTE, SONGS, cell, freq, headerLines, keyNote, leadLetters, rowLine, rowsOf } from '../../src/eggs/tracker';
import { byId } from '../../src/eggs/cheats';
import { dosStep } from '../../src/engine/dos';

const said = (r: { lines: { text: string }[] }) => r.lines.map((l) => l.text).join('\n');

describe('the songs', () => {
  it.each(SONGS.map((s) => [s.file, s] as const))('%s is well formed', (_, s) => {
    expect(s.chans).toHaveLength(CHANNELS);
    for (const c of s.chans) expect(c).toHaveLength(rowsOf(s));
    for (const n of s.chans.flat()) if (n) expect(n).toMatch(NOTE);
    expect(s.samples.length).toBeGreaterThanOrEqual(CHANNELS);
    expect(s.rate).toBeGreaterThan(0);
  });
  it('each song is a file in C:\\SOUND, and BLIPTRAK runs from there', () => {
    const dir = said(dosStep(['SOUND'], 'dir'));
    for (const s of SONGS) expect(dir).toContain(s.file.split('.')[0]);
    expect(dir).toMatch(/BLIPTRAK\s+EXE/);
    expect(dosStep(['SOUND'], 'bliptrak').launch).toBe('tracker');
    expect(said(dosStep(['SOUND'], 'type readme.txt'))).toContain('BLIPTRAK');
  });
  it('rows and header lines fit a 40 column phone screen', () => {
    SONGS.forEach((s, i) => {
      for (let r = 0; r < rowsOf(s); r++) expect(rowLine(s, r).length).toBeLessThanOrEqual(30);
      for (const l of headerLines(s, i)) expect(l.length, l).toBeLessThanOrEqual(36);
    });
  });
});

describe('notes', () => {
  it('pitches are right, with A4 at 440 Hz', () => {
    expect(freq('A4')).toBeCloseTo(440);
    expect(freq('A5')).toBeCloseTo(880);
    expect(freq('C4')).toBeCloseTo(261.63, 1);
    expect(freq('F#5')).toBeCloseTo(739.99, 1);
    expect(freq('H2')).toBe(0);
  });
  it('cells look like a tracker\'s', () => {
    expect(cell('C4', 0)).toBe('C-4 01');
    expect(cell('F#5', 3)).toBe('F#5 04');
    expect(cell(null, 1)).toBe('--- ..');
    expect(rowLine(SONGS[2], 0)).toMatch(/^00 C-5 01\|C-3 02\|--- \.\.\|C-2 04$/);
  });
});

describe('the secret in VEGPATCH.BLP', () => {
  const veg = SONGS.find((s) => s.file === 'VEGPATCH.BLP')!;
  it('the lead line spells the PIANO KEYS code', () => {
    expect(leadLetters(veg)).toBe(byId('keys')!.code);
  });
  it('the sample names say to read the lead and type it into TRAINER', () => {
    const head = headerLines(veg, 2).join('\n');
    expect(head).toContain('read the lead');
    expect(head).toContain('TRAINER');
  });
  it('no other song spells a code', () => {
    for (const s of SONGS.filter((x) => x !== veg)) expect(['CABBAGE']).not.toContain(leadLetters(s));
  });
});

describe('PIANO KEYS', () => {
  it('A to G play themselves; other keys land on C major; space is quiet', () => {
    expect(keyNote('a')).toBe('A4');
    expect(keyNote('G')).toBe('G4');
    expect(keyNote('z')).toMatch(/^[A-G]5$/);
    expect(keyNote('7')).toMatch(/^[A-G]5$/);
    expect(keyNote(' ')).toBeNull();
    expect(keyNote('')).toBeNull();
  });
});
