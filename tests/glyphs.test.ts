// The glyph hunt: the seal checker, the profile, the win nudge, the files in C:\SEALED, UNSEAL and the pilot glyph in chapter 1.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { validateSeal, sealComplete, sealSetProblems, loadSeals, type Seal, type SealContext } from '../src/engine/sealcheck';
import { SEALS } from '../src/engine/sealbook';
import {
  noteGlyph, glyphMissedLines, glyphCounts, glyphLogText, glyphFiles, sealText, servedSeals, unsealStep, defaultGlyphEnv,
  GLYPH_CHAPTERS_PER_DISK, type GlyphEnv,
} from '../src/engine/glyphs';
import { GLYPH_MISSED_LINE } from '../src/engine/glyphtext';
import { dosStep, reservedFile } from '../src/engine/dos';
import { dosExtras } from '../src/engine/extras';
import { achievements, achieveLogText, shownTitle } from '../src/engine/achievements';
import { fixProfile, newProfile, recordWin, importCode, exportCode, type Profile } from '../src/profile';
import { step, repairRun, type State } from '../src/engine/game';
import { getChapter, startChapter, chapterOf } from '../src/engine/chapters';
import { glyphTurn } from '../src/session';
import { CHAPTERS_PER_DISK } from '../src/diskgate';
import { BRAND } from '../src/brand';

// ── A fake disk of ten glyph chapters, so the whole path is covered before the content exists ──
const MARKS = ['\u263a', '\u263b', '\u2665', '\u2666', '\u2663', '\u2660', '\u2022', '\u25cb', '\u2642', '\u2640'];
const LETTERS = 'ABCDEFGHIJ';
const ORDER = [7, 2, 9, 1, 5, 10, 3, 8, 4, 6];
const WORD = ORDER.map((n) => LETTERS[n - 1]).join('');
const fakeGlyphs = (): SealContext['glyphs'] => Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, { mark: MARKS[i], letter: LETTERS[i] }]));
const fakeSeal = (): Seal => ({ disk: 1, chapters: [1, 10], order: [...ORDER], word: WORD, sealed: ['THIS FILE IS SEALED.', 'Ten marks.'], ending: ['THE SEAL OPENS.', '', 'The end.'] });
const fakeEnv = (glyphs = fakeGlyphs(), seals = [fakeSeal()]): GlyphEnv => ({
  chapters: Array.from({ length: 10 }, (_, i) => ({ n: i + 1, title: `TITLE${i + 1}`, glyph: glyphs[i + 1] })),
  seals,
});
const issues = (d: unknown, glyphs = fakeGlyphs()) => validateSeal(d, 'seals/disk1.yaml', { glyphs }).map((i) => `${i.path}: ${i.message}`).join('\n');
const text = (lines: { text: string }[]) => lines.map((l) => l.text).join('\n');

describe('the seal checker', () => {
  it('accepts a complete seal whose word spells the glyphs in order', () => {
    expect(issues(fakeSeal())).toBe('');
    expect(sealComplete([1, 10], fakeGlyphs())).toBe(true);
  });
  it('rejects a word that is not the letters of the glyphs, in order, and says what it should be', () => {
    expect(issues({ ...fakeSeal(), word: 'ABCDEFGHIJ' })).toContain(`word: must be "${WORD}"`);
    expect(issues({ ...fakeSeal(), word: WORD.slice(1) })).toMatch(/word: has 9 letters but the seal covers 10 chapters/);
    expect(issues({ ...fakeSeal(), word: WORD.toLowerCase() })).toMatch(/word: must be capital letters/);
  });
  it('rejects an order that is not each chapter of the range once', () => {
    expect(issues({ ...fakeSeal(), order: [7, 2, 9, 1, 5, 10, 3, 8, 4, 4] })).toMatch(/order: must list each chapter from 1 to 10 exactly once.*missing 6.*repeated: 4/);
    expect(issues({ ...fakeSeal(), order: [7, 2, 9, 1, 5, 10, 3, 8, 4] })).toMatch(/order: must list each chapter/);
    expect(issues({ ...fakeSeal(), order: [7, 2, 9, 1, 5, 10, 3, 8, 4, 11] })).toMatch(/not allowed or repeated: 11/);
    expect(issues({ ...fakeSeal(), order: 'x' })).toMatch(/order: must be a list of chapter numbers/);
  });
  it('rejects a chapter in the range with no glyph only once the seal is complete (until then it says nothing)', () => {
    const g = fakeGlyphs();
    delete g[5];
    expect(sealComplete([1, 10], g)).toBe(false);
    // Incomplete: the word is not checked against the chapters, even a wrong one.
    expect(issues({ ...fakeSeal(), word: 'ZZZZZZZZZZ' }, g)).toBe('');
    // ...but the shape still is.
    expect(issues({ ...fakeSeal(), order: [1, 2] }, g)).toMatch(/order: must list each chapter/);
  });
  it('rejects two glyphs of one disk that share a mark', () => {
    const g = fakeGlyphs();
    g[8] = { mark: MARKS[2], letter: 'H' };
    expect(issues(fakeSeal(), g)).toMatch(new RegExp(`chapters 3 and 8 use the same mark "${MARKS[2]}"`));
  });
  it('checks the shape of the file', () => {
    expect(issues(null)).toMatch(/must be a set of keys/);
    expect(issues({ ...fakeSeal(), extra: 1 })).toMatch(/extra: unknown key/);
    expect(issues({ ...fakeSeal(), disk: 0 })).toMatch(/disk: must be a whole number/);
    expect(issues({ ...fakeSeal(), chapters: [10, 1] })).toMatch(/chapters: must be two chapter numbers/);
    expect(issues({ ...fakeSeal(), chapters: [1, 500] })).toMatch(/chapters: covers 500 chapters/);
    expect(issues({ ...fakeSeal(), sealed: [] })).toMatch(/sealed: must be a list of text lines/);
    expect(issues({ ...fakeSeal(), ending: ['x'.repeat(200)] })).toMatch(/ending\[0\]: is 200 characters long/);
    expect(issues({ ...fakeSeal(), ending: [4] })).toMatch(/ending\[0\]: must be text/);
    const d = fakeSeal() as Partial<Seal>;
    delete d.word;
    expect(issues(d)).toMatch(/word: must be capital letters/);
  });
  it('catches two seals for one disk, or two claiming the same chapter', () => {
    const a = fakeSeal();
    const b = { ...fakeSeal(), disk: 2, chapters: [10, 19] as [number, number] };
    expect(sealSetProblems([{ file: 'a', seal: a }, { file: 'b', seal: { ...a } }])[0].message).toMatch(/disk 1 already has a seal \(a\)/);
    expect(sealSetProblems([{ file: 'a', seal: a }, { file: 'b', seal: b }])[0].message).toMatch(/overlaps the chapters of a/);
    expect(sealSetProblems([{ file: 'a', seal: a }, { file: 'b', seal: { ...b, chapters: [11, 20] } }])).toEqual([]);
  });
  it('loads only the files that pass the shape checks, in disk order', () => {
    const second = { ...fakeSeal(), disk: 2, chapters: [11, 20], order: ORDER.map((n) => n + 10) };
    expect(loadSeals([second, { nonsense: true }, fakeSeal()]).map((s) => s.disk)).toEqual([1, 2]);
  });
});

describe('the seals that ship', () => {
  const dir = path.join(__dirname, '..', 'seals');
  const files = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
  /** Every chapter's glyph, read straight from the chapter files. */
  const glyphs = (): SealContext['glyphs'] => {
    const out: SealContext['glyphs'] = {};
    for (const f of fs.readdirSync(path.join(__dirname, '..', 'chapters'))) {
      const d = parseYaml(fs.readFileSync(path.join(__dirname, '..', 'chapters', f), 'utf8')) as { chapter: number; glyph?: { mark: string; letter: string } };
      if (d.glyph) out[d.chapter] = { mark: d.glyph.mark, letter: d.glyph.letter };
    }
    return out;
  };
  it('there is a seal file for disk 1, and every file passes the checker against the real chapters', () => {
    expect(files).toContain('disk1.yaml');
    for (const f of files) {
      const d = parseYaml(fs.readFileSync(path.join(dir, f), 'utf8'));
      expect(validateSeal(d, f, { glyphs: glyphs() }), f).toEqual([]);
    }
    expect(SEALS.map((s) => s.disk)).toContain(1);
  });
  it('a seal is served only when every chapter of its range has a glyph', () => {
    const g = glyphs();
    for (const s of SEALS) expect(servedSeals().includes(s)).toBe(sealComplete(s.chapters, g));
  });
  it('the number of chapters on a disk is the one the store uses', () => {
    expect(GLYPH_CHAPTERS_PER_DISK).toBe(CHAPTERS_PER_DISK);
  });
});

describe('the profile keeps glyphs and unsealed disks', () => {
  it('old saves get empty lists', () => {
    expect(fixProfile({ v: 1 } as never).glyphs).toEqual([]);
    expect(fixProfile({ v: 1 } as never).unsealed).toEqual([]);
    expect(newProfile(0)).toMatchObject({ glyphs: [], unsealed: [] });
  });
  it('repairs damaged lists: whole numbers 1 to 9999, no repeats, sorted', () => {
    const p = fixProfile({ v: 1, glyphs: [3, 1, 3, 'x', -1, 1.5, 0, 99999, null, 2, NaN, Infinity], unsealed: [2, 2, 1] } as never);
    expect(p.glyphs).toEqual([1, 2, 3]);
    expect(p.unsealed).toEqual([1, 2]);
    for (const bad of ['x', 5, {}, null, true]) {
      expect(fixProfile({ v: 1, glyphs: bad, unsealed: bad } as never)).toMatchObject({ glyphs: [], unsealed: [] });
    }
    expect(fixProfile({ v: 1, glyphs: Array.from({ length: 5000 }, (_, i) => i + 1) } as never).glyphs).toHaveLength(1000);
  });
  it('survives a save code', () => {
    const p = newProfile(0);
    p.glyphs = [1, 4];
    p.unsealed = [1];
    expect(importCode(exportCode(p, null))!.p).toMatchObject({ glyphs: [1, 4], unsealed: [1] });
  });
});

describe('noting a glyph', () => {
  const env = fakeEnv();
  it('moves a found glyph from the run to the profile, once, in order', () => {
    const p = newProfile(0);
    expect(noteGlyph(p, { chapter: 4, glyph: true }, env)).toBe(true);
    expect(noteGlyph(p, { chapter: 4, glyph: true }, env)).toBe(false);
    expect(noteGlyph(p, { chapter: 2, glyph: true }, env)).toBe(true);
    expect(p.glyphs).toEqual([2, 4]);
  });
  it('does nothing for a run that has not found it, or a chapter with no glyph (the daily disk)', () => {
    const p = newProfile(0);
    expect(noteGlyph(p, { chapter: 4 }, env)).toBe(false);
    expect(noteGlyph(p, { chapter: 4, glyph: undefined }, env)).toBe(false);
    expect(noteGlyph(p, { chapter: 99999, glyph: true }, env)).toBe(false);
    expect(noteGlyph(p, { chapter: 11, glyph: true }, env)).toBe(false);
    expect(p.glyphs).toEqual([]);
  });
  it('treats a run with no chapter number as chapter 1', () => {
    const p = newProfile(0);
    expect(noteGlyph(p, { glyph: true }, env)).toBe(true);
    expect(p.glyphs).toEqual([1]);
  });
  it('counts only the glyphs of chapters that have one', () => {
    const p = newProfile(0);
    p.glyphs = [1, 2, 77];
    expect(glyphCounts(p, env)).toEqual({ found: 2, total: 10 });
  });
});

describe('the nudge under a win screen', () => {
  const env = fakeEnv();
  it('appears when a chapter with a glyph is won and its glyph was never found', () => {
    const p = newProfile(0);
    const lines = glyphMissedLines(p, { chapter: 3, mode: 'won' }, 'play', env);
    expect(lines.map((l) => l.text)).toEqual(['', GLYPH_MISSED_LINE]);
    expect(lines[1].kind).toBe('dim');
    expect(GLYPH_MISSED_LINE).toBe('Something in this chapter was marked. You did not find it.');
  });
  it('is not there when the glyph was found, the chapter is not won, was won already, or has no glyph', () => {
    const p = newProfile(0);
    p.glyphs = [3];
    expect(glyphMissedLines(p, { chapter: 3, mode: 'won' }, 'play', env)).toEqual([]);
    expect(glyphMissedLines(newProfile(0), { chapter: 3, mode: 'play' }, 'play', env)).toEqual([]);
    expect(glyphMissedLines(newProfile(0), { chapter: 3, mode: 'won' }, 'won', env)).toEqual([]);
    expect(glyphMissedLines(newProfile(0), { chapter: 12, mode: 'won' }, 'play', env)).toEqual([]);
    expect(glyphMissedLines(newProfile(0), { chapter: 99999, mode: 'won' }, 'play', env)).toEqual([]);
  });
  it('a glyph found in the run that ends the chapter counts as found (glyphTurn notes it first)', () => {
    // chapter 1 of the real game has a glyph
    const p = newProfile(0);
    const run = startChapter(1, 0);
    for (const c of ['look', 'search', 'light match', 'e', 'examine corner']) step(run, c, 10);
    expect(run.glyph).toBe(true);
    Object.assign(run, { mode: 'won', finishedAt: 20 });
    const lines: { text: string; kind: string }[] = [];
    expect(glyphTurn(p, run, 'play', lines as never)).toBe(true);
    expect(p.glyphs).toEqual([1]);
    expect(lines).toEqual([]);
  });
  it('shows for a real win of a chapter whose glyph was missed, never for a weekly run', () => {
    const p = newProfile(0);
    const run = Object.assign(startChapter(1, 0), { mode: 'won' as const, finishedAt: 20 });
    const lines: { text: string; kind: string }[] = [];
    expect(glyphTurn(p, run, 'play', lines as never, true)).toBe(false);
    expect(lines).toEqual([]);
    expect(glyphTurn(p, run, 'play', lines as never)).toBe(false);
    expect(lines.map((l) => l.text)).toContain(GLYPH_MISSED_LINE);
  });
  it('a glyph found in a weekly run is not kept (the weekly is apart from the story)', () => {
    const p = newProfile(0);
    const run = startChapter(1, 0);
    for (const c of ['look', 'search', 'light match', 'e', 'examine corner']) step(run, c, 10);
    expect(run.glyph).toBe(true);
    expect(glyphTurn(p, run, 'play', [] as never, true)).toBe(false);
    expect(p.glyphs).toEqual([]);
  });
});

describe('C:\\SEALED on the DOS drive', () => {
  const env = fakeEnv();
  const found = (n: number[]) => { const p = newProfile(0); p.name = 'ADA'; p.glyphs = n; return p; };
  const dos = (p: Profile, cmd: string, cwd: string[] = [], e = env) => text(dosStep(cwd, cmd, new Date(), dosExtras(p, undefined, undefined, e)).lines);

  it('GLYPHS.LOG lists only the glyphs found, with the count for the disk', () => {
    const log = glyphLogText(found([1, 2, 3]), env);
    expect(log).toContain(`${BRAND.net} GLYPH LOG`);
    expect(log).toContain('USER: ADA');
    expect(log).toContain(`${MARKS[0]} = A   (CHAPTER 1: TITLE1)`);
    expect(log).toContain('3 OF 10 FOUND');
    expect(log.join('\n')).not.toContain('TITLE4');
    expect(log.join('\n')).not.toContain(` = ${LETTERS[3]} `);
    expect(glyphLogText(found([]), env)).toContain('0 OF 10 FOUND');
  });
  it('a chapter that is not unlocked never shows its title', () => {
    // chapter 5 found in a profile that has not finished chapter 4
    const log = glyphLogText(found([5]), env).join('\n');
    expect(log).toContain(`${MARKS[4]} = E   (CHAPTER 5: ??????)`);
    expect(log).not.toContain('TITLE5');
    const p = found([5]);
    p.chapters[4] = { plays: 1, done: true, bestTimeMs: 1, bestMoves: 1, fewestHints: 0, bestRank: 'GHOST' };
    expect(glyphLogText(p, env).join('\n')).toContain('CHAPTER 5: TITLE5');
  });
  it('the folder and files show up in DIR and TYPE', () => {
    const p = found([1]);
    expect(dos(p, 'dir')).toMatch(/SEALED\s+<DIR>/);
    const listing = dos(p, 'dir', ['SEALED']);
    expect(listing).toMatch(/GLYPHS\s+LOG/);
    expect(listing).toMatch(/DISK1\s+SEA/);
    expect(listing).not.toMatch(/DISK1\s+END/);
    expect(dos(p, 'type glyphs.log', ['SEALED'])).toContain(`${MARKS[0]} = A`);
    expect(dos(p, 'type c:\\sealed\\glyphs.log')).toContain('1 OF 10 FOUND');
  });
  it('DISK1.SEA shows the sealed text, the marks in the seal order, and how to open it', () => {
    const shown = dos(found([]), 'type disk1.sea', ['SEALED']).split('\n');
    expect(shown.slice(0, 2)).toEqual(['THIS FILE IS SEALED.', 'Ten marks.']);
    const row = shown.find((l) => l.includes(MARKS[6]))!;
    expect(row.split(/\s+/)).toEqual(ORDER.map((n) => MARKS[n - 1]));
    expect(shown.join('\n')).toMatch(/UNSEAL followed by the word/);
    expect(sealText(fakeSeal(), env)).toEqual([...fakeSeal().sealed, '', ORDER.map((n) => MARKS[n - 1]).join('   '), '', 'Type UNSEAL followed by the word.']);
  });
  it('shows nothing of the folder until some chapter has a glyph, and no sealed file until the seal is complete', () => {
    const none = fakeEnv({}, [fakeSeal()]);
    expect(dos(found([]), 'dir', [], none)).not.toMatch(/SEALED/);
    const g = fakeGlyphs();
    delete g[9];
    const part = fakeEnv(g, [fakeSeal()]);
    expect(dos(found([1]), 'dir', ['SEALED'], part)).toMatch(/GLYPHS\s+LOG/);
    expect(dos(found([1]), 'dir', ['SEALED'], part)).not.toMatch(/DISK1/);
    expect(servedSeals(part)).toEqual([]);
    expect(glyphFiles(found([]), none)).toEqual([]);
  });
  it('a damaged profile never breaks the prompt', () => {
    const p = newProfile(0);
    (p as unknown as Record<string, unknown>).glyphs = 'junk';
    (p as unknown as Record<string, unknown>).unsealed = { a: 1 };
    expect(() => dos(p, 'dir', ['SEALED'])).not.toThrow();
    expect(dos(p, 'dir', ['SEALED'])).toMatch(/GLYPHS\s+LOG/);
  });
  it('UNSEAL cannot be the name of a hunt file, and the folder is taken', () => {
    expect(reservedFile([], 'UNSEAL.COM')).toMatch(/DOS command/);
    expect(reservedFile(['SEALED'], 'NOTES.TXT')).toBe('C:\\SEALED holds the glyph files');
    expect(reservedFile([], 'sealed')).toBe('C:\\SEALED is the folder of the glyph files');
    expect(reservedFile([], 'SEALED.TXT')).toBeNull();
  });
  it('UNSEAL is not in HELP (the command is a discovery)', () => {
    expect(dos(found([]), 'help')).not.toMatch(/UNSEAL/i);
  });
});

describe('UNSEAL', () => {
  const env = fakeEnv();
  const p0 = () => { const p = newProfile(0); p.glyphs = [1, 2]; return p; };

  it('is not a command until a seal is complete', () => {
    const g = fakeGlyphs();
    delete g[2];
    expect(unsealStep(p0(), `UNSEAL ${WORD}`, fakeEnv(g))).toBeNull();
    expect(unsealStep(p0(), 'dir', env)).toBeNull();
    expect(unsealStep(p0(), 'unsealed', env)).toBeNull();
  });
  it('with no word it prints how to use it', () => {
    const r = unsealStep(p0(), 'unseal', env)!;
    expect(r.lines[0].text).toBe('UNSEAL <word>');
    expect(r.seq).toBeUndefined();
    expect(unsealStep(p0(), 'unseal   ', env)!.lines[0].text).toBe('UNSEAL <word>');
    expect(unsealStep(p0(), 'unseal 123 !!', env)!.lines[0].text).toBe('UNSEAL <word>');
  });
  it('a wrong word is refused with a short dim line, and costs nothing', () => {
    const p = p0();
    const before = JSON.stringify(p);
    for (const w of ['BANANA', WORD.slice(1), `${WORD}X`, WORD.split('').reverse().join('')]) {
      const r = unsealStep(p, `UNSEAL ${w}`, env)!;
      expect(r.lines).toEqual([{ text: 'The seal holds.', kind: 'dim' }]);
      expect(r.seq).toBeUndefined();
    }
    expect(JSON.stringify(p)).toBe(before);
  });
  it('the right word opens it: any case, letters only, even with few glyphs found', () => {
    for (const typed of [WORD, WORD.toLowerCase(), `${WORD.slice(0, 4)} ${WORD.slice(4)}`, `${WORD.slice(0, 3)}-${WORD.slice(3).toLowerCase()}!`]) {
      const p = p0();
      const r = unsealStep(p, `UNSEAL ${typed}`, env)!;
      expect(r.disk, typed).toBe(1);
      expect(r.changed).toBe(true);
      expect(p.unsealed).toEqual([1]);
      const said = r.seq!.map((l) => l.text);
      expect(said[0]).toBe('UNSEALING...');
      expect(said).toContain('THE SEAL OPENS.');
      expect(said.at(-1)).toBe('SAVED AS C:\\SEALED\\DISK1.END');
      expect(r.seq!.every((l) => l.ms > 0)).toBe(true);
    }
  });
  it('afterwards DISK1.END is on the drive, and the same word says it is already open', () => {
    const p = p0();
    expect(glyphFiles(p, env).map((f) => f.name)).toEqual(['GLYPHS.LOG', 'DISK1.SEA']);
    unsealStep(p, `UNSEAL ${WORD}`, env);
    expect(glyphFiles(p, env).map((f) => f.name)).toEqual(['GLYPHS.LOG', 'DISK1.SEA', 'DISK1.END']);
    expect(text(dosStep(['SEALED'], 'type disk1.end', new Date(), dosExtras(p, undefined, undefined, env)).lines)).toBe('THE SEAL OPENS.\n\nThe end.');
    const again = unsealStep(p, `UNSEAL ${WORD}`, env)!;
    expect(again.seq).toBeUndefined();
    expect(again.changed).toBeUndefined();
    expect(again.lines[0].text).toBe('Already open. See C:\\SEALED\\DISK1.END');
    expect(p.unsealed).toEqual([1]);
  });
  it('survives a damaged profile list', () => {
    const p = p0();
    (p as unknown as Record<string, unknown>).unsealed = 'junk';
    expect(unsealStep(p, `UNSEAL ${WORD}`, env)!.disk).toBe(1);
    expect(p.unsealed).toEqual([1]);
  });
});

describe('achievements and PROGRESS for the hunt', () => {
  const on = (p: Profile) => new Set(achievements(p).filter((a) => a.unlocked).map((a) => a.id));
  it('FOUND A GLYPH shows in the log; the disk-wide ones are secrets until earned', () => {
    const p = newProfile(0);
    const list = achievements(p);
    expect(list.find((a) => a.id === 'glyph_first')).toMatchObject({ title: 'FOUND A GLYPH', hidden: false, unlocked: false });
    expect(list.find((a) => a.id === 'glyphs_disk1')).toMatchObject({ title: 'ALL TEN GLYPHS OF DISK 1', hidden: true });
    expect(list.find((a) => a.id === 'unseal_disk1')).toMatchObject({ title: 'OPENED THE SEAL', hidden: true });
    expect(shownTitle(list.find((a) => a.id === 'unseal_disk1')!)).toBe('??????');
    expect(achieveLogText(p).join('\n')).toContain('[ ] FOUND A GLYPH');
    expect(achieveLogText(p).join('\n')).not.toContain('OPENED THE SEAL');
  });
  it('unlock from the profile', () => {
    const p = newProfile(0);
    p.glyphs = [4];
    expect(on(p).has('glyph_first')).toBe(true);
    expect(on(p).has('glyphs_disk1')).toBe(false);
    p.glyphs = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    expect(on(p).has('glyphs_disk1')).toBe(false);
    p.glyphs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(on(p).has('glyphs_disk1')).toBe(true);
    expect(on(p).has('unseal_disk1')).toBe(false);
    p.unsealed = [1];
    expect(on(p).has('unseal_disk1')).toBe(true);
    expect(achieveLogText(p).join('\n')).toContain('[X] OPENED THE SEAL');
  });
  it('a damaged save does not break them', () => {
    const p = newProfile(0);
    (p as unknown as Record<string, unknown>).glyphs = 'junk';
    (p as unknown as Record<string, unknown>).unsealed = null;
    expect(() => achievements(p)).not.toThrow();
  });
});

describe('the pilot glyph in chapter 1', () => {
  const ch = () => getChapter(1)!;
  const AWARD = 'GLYPH FOUND: \u263c = N   (see C:\\SEALED)';
  const lit = () => { const s = startChapter(1, 0); for (const c of ['look', 'search', 'light match']) step(s, c, 10); return s; };

  it('ships its mark, letter and found lines but not its steps', () => {
    expect(ch().glyph).toEqual({ mark: '\u263c', letter: 'N', found: expect.any(Array) });
    expect(ch().glyph!.found.length).toBeGreaterThan(0);
    expect(JSON.stringify(ch().glyph)).not.toMatch(/steps|after|examine corner/);
  });
  it('is found by examining the corner, prints the lines and the award once', () => {
    const s = lit();
    step(s, 'e', 11);
    expect(s.glyph).toBeUndefined();
    const first = step(s, 'examine corner', 12);
    expect(first.map((l) => l.text)).toEqual([...ch().glyph!.found, AWARD]);
    expect(first.at(-1)!.kind).toBe('sys');
    expect(s.glyph).toBe(true);
    const again = step(s, 'search corner', 13).map((l) => l.text);
    expect(again).toEqual(ch().glyph!.found);
  });
  it('is recorded in the run, which survives a save and a reload, and is not kept by RESTART', () => {
    const s = lit();
    step(s, 'e', 11);
    step(s, 'examine corner', 12);
    const reloaded = JSON.parse(JSON.stringify(s)) as State;
    repairRun(reloaded);
    expect(reloaded.glyph).toBe(true);
    expect(step(reloaded, 'examine corner', 14).map((l) => l.text)).not.toContain(AWARD);
    step(s, 'restart yes', 20);
    expect(s.glyph).toBeUndefined();
    expect('glyph' in s).toBe(false);
  });
  it('a damaged glyph mark in a save is dropped by repairRun', () => {
    for (const bad of [false, 'yes', 1, null, {}]) {
      const s = startChapter(1, 0);
      (s as unknown as Record<string, unknown>).glyph = bad;
      repairRun(s);
      expect(s.glyph, JSON.stringify(bad)).toBeUndefined();
    }
  });
  it('does not change the replies to the words the chapter already answered', () => {
    const s = lit();
    step(s, 'e', 11);
    expect(step(s, 'search', 12).map((l) => l.text)).toEqual(['Nothing but the bucket.']);
    expect(step(s, 'examine bucket', 13).map((l) => l.text).join('\n')).toMatch(/Scratched into the bottom/);
    expect(s.glyph).toBeUndefined();
  });
  it('works in the other layouts too', () => {
    for (const seed of [1, 2]) {
      const s = startChapter(1, 0, seed);
      for (const c of ['look', 'search', 'light match', 'e', 'examine corner']) step(s, c, 10);
      expect(s.glyph, `layout ${chapterOf(s)!.variant.name}`).toBe(true);
    }
  });
  it('the default env sees the chapter, and PROGRESS counts it', () => {
    const env = defaultGlyphEnv();
    expect(env.chapters.find((c) => c.n === 1)!.glyph).toEqual({ mark: '\u263c', letter: 'N' });
    const p = newProfile(0);
    expect(glyphCounts(p).found).toBe(0);
    expect(glyphCounts(p).total).toBeGreaterThanOrEqual(1);
    p.glyphs = [1];
    expect(glyphCounts(p).found).toBe(1);
  });
  it('after a win of chapter 1 recorded in the profile, a missed glyph is nudged and a found one is not', () => {
    const p = newProfile(0);
    recordWin(p, Object.assign(startChapter(1, 0), { mode: 'won', moves: 40, hints: 0, finishedAt: 60_000 }));
    expect(glyphMissedLines(p, { chapter: 1, mode: 'won' }, 'play').map((l) => l.text)).toContain(GLYPH_MISSED_LINE);
    p.glyphs = [1];
    expect(glyphMissedLines(p, { chapter: 1, mode: 'won' }, 'play')).toEqual([]);
  });
});
