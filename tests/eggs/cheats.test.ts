// TRAINER.COM: the codes, where each is found, and the rule that helped runs do not count.

import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { SONGS, leadLetters } from '../../src/eggs/tracker';
import { GENERIC_HINTS } from '../../src/eggs/hints';
import { CHEATS, RUMOURS, byId, foundCheats, helperOn, isOn, markHelped, trainerStep, type Cheat } from '../../src/eggs/cheats';
import { IDLE_EVERY, REMARKS, newNarrator, remark } from '../../src/eggs/narrator';
import { BOARDS } from '../../src/eggs/bbs';
import { RESERVED_COMMANDS, dosStep } from '../../src/engine/dos';
import { startChapter } from '../../src/engine/chapters';
import { finishTurn, glyphTurn, noteWin } from '../../src/session';
import { applyCloud, forUpload } from '../../src/locknet/sync';
import { SECRETS, exportCode, fixProfile, importCode, newProfile } from '../../src/profile';
import type { Line } from '../../src/engine/types';
import { answerOf, badgerStart, badgerStep } from '../../src/eggs/codewheel';

const Q = { inner: 3, outer: 7, window: 1 };

const said = (r: { lines: Line[] } | null) => r!.lines.map((l) => l.text).join('\n');
import { SEAL_WORD, mainframeStep } from '../../site/src/mainframe';
const source = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

/** Add a made-up helper for one test, so the rule is tested apart from any real helper. */
function withHelper(test: () => void) {
  (CHEATS as Cheat[]).push({ id: 'test-helper', code: 'TESTHELPER', name: 'TEST', kind: 'helper', says: '' });
  try { test(); } finally { (CHEATS as Cheat[]).pop(); }
}

describe('released codes (never remove or change one: players share them)', () => {
  it.each([['PANCAKE', 'flip'], ['GORGONZOLA', 'melt'], ['MOODSWING', 'rude'], ['KAZOO', 'kazoo'], ['CANDYFLOSS', 'cga'], ['BRAMBLE', 'inv'], ['CABBAGE', 'keys'], ['WALRUS', 'bar'], ['SERVICELIFT', 'skip'], ['CARROTS', 'see'], ['STATUE', 'freeze']])('%s switches on %s', (code, id) => {
    const p = newProfile(0);
    expect(trainerStep(p, `TRAINER ${code}`)).toMatchObject({ changed: true, on: id });
    expect(isOn(p, id)).toBe(true);
  });
  it('ids and codes are unique, and no code looks like a number or OFF', () => {
    expect(new Set(CHEATS.map((c) => c.id)).size).toBe(CHEATS.length);
    expect(new Set(CHEATS.map((c) => c.code)).size).toBe(CHEATS.length);
    for (const c of CHEATS) { expect(c.code).toMatch(/^[A-Z][A-Z0-9]+$/); expect(c.code).not.toBe('OFF'); }
  });
  it('every code can be found inside the game (one toy: in the website\'s mainframe)', () => {
    const places: Record<string, string> = {
      flip: said(dosStep(['GAMES'], 'type trainer.txt')),
      melt: BOARDS.flatMap((b) => b.posts).flatMap((x) => x.body).join('\n'),
      rude: source('src/ui/panes.ts'),
      kazoo: source('src/ui/setup.ts'),
      cga: said(dosStep(['MAGS'], 'type floppy37.txt')),
      // The slip in BADGER'S CASTLE's box, once its copy protection is passed (main.ts hands it this toy's code).
      // The lead line of VEGPATCH.BLP in BLIPTRAK: its note names.
      // The website's mainframe vault, once its seal word is typed.
      bar: mainframeStep(`UNSEAL ${SEAL_WORD}`).out.join('\n'),
      keys: leadLetters(SONGS.find((x) => x.file === 'VEGPATCH.BLP')!),
      // Helpers: THE MERIDIAN's Room 4 ending, the Patience win screen, and the screensaver's lines.
      skip: source('src/eggs/door.ts'),
      see: source('src/ui/eggs/patience.ts'),
      freeze: GENERIC_HINTS.join('\n'),
      inv: source('src/main.ts').includes("badgerStep(badger, text, byId('inv')") ? said(badgerStep(badgerStart(Q).state, String(answerOf(Q)), byId('inv')!.code)) : '',
    };
    for (const c of CHEATS) expect(places[c.id], c.id).toContain(c.code);
  });
});

describe('the TRAINER command', () => {
  it('is on the drive, runs from any folder, and leaves other commands to DOS', () => {
    expect(said(dosStep(['GAMES'], 'dir'))).toMatch(/TRAINER\s+COM/);
    expect(RESERVED_COMMANDS).toContain('TRAINER');
    for (const t of ['trainer', 'TRAINER.COM', 'games\\trainer', 'C:\\GAMES\\TRAINER.COM']) expect(trainerStep(newProfile(0), t), t).not.toBeNull();
    for (const t of ['TRAINERS', 'TRAINER.TXT', 'TYPE TRAINER.TXT', 'DIR', '']) expect(trainerStep(newProfile(0), t), t).toBeNull();
  });
  it('finds a code once, then switches it by code or number', () => {
    const p = newProfile(0);
    expect(said(trainerStep(p, 'trainer kazoo'))).toContain(`CHEAT FOUND: 1 of ${CHEATS.length}`);
    expect(said(trainerStep(p, 'trainer pan-cake'))).toContain(`CHEAT FOUND: 2 of ${CHEATS.length}`);
    expect(said(trainerStep(p, 'trainer 1'))).toBe('SILLY BOOT: off');
    expect(p.cheats).toEqual({ found: ['kazoo', 'flip'], on: ['flip'] });
    expect(said(trainerStep(p, 'trainer KAZOO'))).not.toContain('FOUND');
    expect(isOn(p, 'kazoo')).toBe(true);
    expect(said(trainerStep(p, 'trainer'))).toContain(`Cheats found: 2 of ${CHEATS.length}`);
    trainerStep(p, 'trainer off');
    expect(p.cheats).toEqual({ found: ['kazoo', 'flip'], on: [] });
  });
  it('a wrong code or number changes nothing, and gives no name away', () => {
    const p = newProfile(0);
    for (const t of ['trainer NOPE', 'trainer 1', 'trainer 0', 'trainer 99']) expect(trainerStep(p, t)!.changed, t).toBeUndefined();
    expect(p.cheats).toEqual({ found: [], on: [] });
    for (const c of CHEATS) { expect(said(trainerStep(p, 'trainer'))).not.toContain(c.name); expect(said(trainerStep(p, 'trainer'))).not.toContain(c.code); }
  });
  it('never touches secrets or anything that is sold', () => {
    const p = newProfile(0);
    for (const c of CHEATS) trainerStep(p, `trainer ${c.code}`);
    expect({ ...p, cheats: null }).toEqual({ ...newProfile(0), cheats: null });
    expect([...SECRETS]).not.toContain('trainer');
  });
});

describe('cheats in the save', () => {
  it('old saves get none, and damaged ones are repaired', () => {
    const old = { ...newProfile(0) } as Record<string, unknown>;
    delete old.cheats;
    expect(fixProfile(old).cheats).toEqual({ found: [], on: [] });
    for (const bad of [null, 'x', [], { found: 'x', on: 3 }]) expect(fixProfile({ ...newProfile(0), cheats: bad as never }).cheats).toEqual({ found: [], on: [] });
    expect(fixProfile({ ...newProfile(0), cheats: { found: ['flip', 'flip', 3] as never, on: ['flip', 'melt'] } }).cheats).toEqual({ found: ['flip'], on: ['flip'] });
  });
  it('a cheat from a newer version is kept, and not shown', () => {
    const p = fixProfile({ ...newProfile(0), cheats: { found: ['from-the-future', 'flip'], on: ['from-the-future'] } });
    expect(p.cheats.found).toContain('from-the-future');
    expect(foundCheats(p).map((c) => c.id)).toEqual(['flip']);
    expect(helperOn(p)).toBe(false);
  });
  it('travel in a save code and a cloud save', () => {
    const p = newProfile(0);
    trainerStep(p, 'trainer pancake');
    expect(importCode(exportCode(p, null))!.p.cheats).toEqual(p.cheats);
    expect(applyCloud(newProfile(0), { profile: JSON.parse(JSON.stringify(forUpload(p))) }).cheats).toEqual(p.cheats);
  });
});

describe('a run with a helper on does not count', () => {
  const won = () => Object.assign(startChapter(1, 1000, 0), { mode: 'won' as const, finishedAt: 5000, glyph: true as const });
  it('toys never mark a run', () => {
    const p = newProfile(0);
    for (const c of CHEATS.filter((x) => x.kind === 'toy')) trainerStep(p, `trainer ${c.code}`);
    const run = won();
    markHelped(p, run);
    expect(run.helped).toBeUndefined();
    expect(finishTurn(p, run, 'play', [])).toBe(true);
    expect(p.chapters[1].done).toBe(true);
  });
  it('a helper marks it for good: no record, no glyph, no mail challenge, and the player is told', () => withHelper(() => {
    const p = newProfile(0);
    const run = won();
    expect(said(trainerStep(p, 'trainer testhelper'))).toContain('do not count');
    markHelped(p, run);
    trainerStep(p, 'trainer off');
    markHelped(p, run); // off again: still marked
    const before = JSON.stringify(p);
    const lines: Line[] = [];
    const met: string[] = [];
    expect(finishTurn(p, run, 'play', lines, met)).toBe(false);
    expect(noteWin(p, run, 'play')).toBe(false);
    expect(glyphTurn(p, run, 'play', lines)).toBe(false);
    expect(JSON.stringify(p)).toBe(before);
    expect(met).toEqual([]);
    expect(lines.map((l) => l.text).join('\n')).toContain('does not count');
  }));
});

describe('the rude narrator', () => {
  it('speaks after a hint or a mistake, and every few turns otherwise', () => {
    const n = newNarrator();
    expect(remark(n, { hint: true, bad: false })!.text).toBe(`(${REMARKS.hint[0]})`);
    expect(remark(n, { hint: false, bad: true })!.text).toBe(`(${REMARKS.bad[0]})`);
    const quiet = newNarrator();
    const turns = Array.from({ length: IDLE_EVERY * 2 }, () => remark(quiet, { hint: false, bad: false }));
    expect(turns.filter(Boolean)).toHaveLength(2);
    expect(turns[IDLE_EVERY - 1]).not.toBeNull();
  });
  it('wraps round instead of running out', () => {
    const n = newNarrator();
    for (let i = 0; i < 50; i++) expect(remark(n, { hint: false, bad: true })!.text).toMatch(/^\(.+\)$/);
  });
});

describe('the magazine (C:\\MAGS\\FLOPPY37.TXT)', () => {
  const mag = () => said(dosStep(['MAGS'], 'type floppy37.txt'));
  it('fits a phone, and prints every rumour beside the one real code', () => {
    for (const l of mag().split('\n')) expect(l.length, l).toBeLessThanOrEqual(38);
    for (const code of Object.keys(RUMOURS)) expect(mag()).toContain(code);
    expect(said(dosStep([], 'dir'))).toMatch(/MAGS\s+<DIR>/);
  });
  it('rumours are never real codes, and answer without finding or switching anything', () => {
    for (const code of Object.keys(RUMOURS)) {
      expect(CHEATS.some((c) => c.code === code), code).toBe(false);
      const p = newProfile(0);
      const r = trainerStep(p, `TRAINER ${code}`)!;
      expect(r.changed).toBeUndefined();
      expect(said(r)).not.toMatch(/does nothing|FOUND/);
      expect(p.cheats).toEqual({ found: [], on: [] });
    }
  });
  it('GOLDFISH only teases on a Tuesday', () => {
    const tue = new Date(2026, 11, 15); // a Tuesday
    const wed = new Date(2026, 11, 16);
    expect(said(trainerStep(newProfile(0), 'trainer goldfish', tue))).toBe('It is Tuesday. Still no fish.');
    expect(said(trainerStep(newProfile(0), 'trainer goldfish', wed))).toBe('Try again on a Tuesday.');
  });
});
