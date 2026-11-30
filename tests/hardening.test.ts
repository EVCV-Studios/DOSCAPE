// Hardening for chapters that arrive from outside the app (downloaded disks):
// loops, reserved names, size limits, how a puzzle ends a chapter, quizzes,
// damaged saves, repeated chapter numbers, verbs and hint ids.
//
// This file registers extra chapters, so it lives apart from the others (each
// test file has its own copy of the chapter registry).

import { describe, it, expect } from 'vitest';
import { validateChapter } from '../src/engine/validate';
import { registerChapter, startChapter, getChapter, CHAPTER_META } from '../src/engine/chapters';
import { ChapterError } from '../src/engine/validate';
import { prepareChapter } from '../src/engine/prepare';
import { makeCtx, handleRoom } from '../src/engine/interp';
import { holds, parseCond } from '../src/engine/conditions';
import { parse } from '../src/engine/parser';
import { step, intro, statusFor, solvePuzzle, repairRun, newState, stage, type State } from '../src/engine/game';
import { Out } from '../src/engine/types';
import { newProfile } from '../src/profile';
import { noteWin } from '../src/session';
import { LIMITS } from '../src/engine/limits';

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** A small valid chapter to break in one way at a time. */
const tiny = (): Data => ({
  chapter: 93, title: 'TINY', blurb: 'Small.', par: 10,
  start: { room: 'hall' },
  intro: ['You are in a hall.'],
  items: { lamp: { name: 'a lamp', aliases: ['lamp'], desc: 'A lamp.' } },
  words: { lampish: ['lamp', 'light'] },
  snippets: { greet: [{ say: 'Hello.' }] },
  rulesets: { gloom: { if: '!taken', rules: [{ verbs: ['wait'], say: 'It is dim.' }] } },
  puzzles: {},
  rooms: {
    hall: {
      area: 'HALL', include: ['gloom'],
      look: [{ title: 'Hall' }, { say: 'A bare hall.' }],
      rules: [
        { nouns: ['$lampish'], verbs: ['take'], do: [{ give: 'lamp' }, { set: 'taken' }, { say: 'Taken.' }] },
        { verbs: ['enter'], code: '1234', do: [{ run: 'greet' }, { mode: 'won' }] },
      ],
      exits: { north: 'cellar' },
    },
    cellar: { area: 'CELLAR', look: [{ say: 'Damp.' }], exits: { south: 'hall' } },
  },
  hints: [{ id: 'start', if: '!taken', lines: ['Look around.'] }, { id: 'next', lines: ['Enter the code.'] }],
  solution: ['take lamp', 'enter 1234'],
});

const problems = (d: Data) => validateChapter(d, 'tiny.yaml').map((i) => `${i.path}: ${i.message}`).join('\n');
const mutate = (fn: (d: Data) => void): string => { const d = tiny(); fn(d); return problems(d); };
const text = (lines: { text: string }[]) => lines.map((l) => l.text).join('\n');
/** Add an own property literally called `name` (what JSON.parse gives for a key like "__proto__"). */
const own = (obj: object, name: string, value: unknown) => Object.defineProperty(obj, name, { value, enumerable: true, writable: true, configurable: true });

// ── 1. Ruleset include cycles ─────────────────────────────────────────────

describe('rulesets that include each other', () => {
  const loopy = () => {
    const d = tiny();
    d.rulesets.a = { rules: [{ include: 'b' }, { say: 'a' }] };
    d.rulesets.b = { rules: [{ include: 'a' }, { say: 'b' }] };
    d.rooms.hall.include = ['a'];
    return d;
  };

  it('are rejected by the checker, with the loop spelled out', () => {
    expect(problems(loopy())).toMatch(/rulesets\.\w: includes itself in a loop: (a -> b -> a|b -> a -> b)/);
    expect(mutate((d) => { d.rulesets.me = { rules: [{ include: 'me' }, { say: 'x' }] }; })).toMatch(/rulesets\.me: includes itself in a loop: me -> me/);
  });

  it('may still share a ruleset between several rooms and rulesets (no loop)', () => {
    expect(mutate((d) => {
      d.rulesets.shared = { rules: [{ verbs: ['wait'], say: 'x' }] };
      d.rulesets.one = { rules: [{ include: 'shared' }] };
      d.rulesets.two = { rules: [{ include: 'shared' }, { include: 'one' }] };
    })).toBe('');
  });

  it('cannot run away at runtime either: the engine stops at a fixed depth and says so', () => {
    // Skip the checker on purpose: the engine must hold up even if a loop got through.
    const ch = prepareChapter(loopy());
    const s: State = { ...newState(0), room: 'hall', chapter: 93 };
    const out = new Out();
    let handled = false;
    expect(() => { handled = handleRoom(makeCtx(s, parse('dance'), out, ch, () => {})); }).not.toThrow();
    expect(handled).toBe(true);
    expect(text(out.lines)).toContain('CHAPTER ERROR');
    expect(out.lines.filter((l) => l.text.startsWith('CHAPTER ERROR'))).toHaveLength(1);
  });
});

// ── 2. Reserved names and prototype confusion ─────────────────────────────

describe('names the language reserves', () => {
  const NAMES = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'prototype'];

  for (const name of NAMES) {
    it(`"${name}" cannot be an id, a flag, a word list or a puzzle type`, () => {
      const msg = (fn: (d: Data) => void) => mutate(fn);
      const room = { area: 'X', look: [{ say: 'x' }] };
      expect(msg((d) => { own(d.rooms, name, room); })).toMatch(new RegExp(`room id "${name}" .*reserved`));
      expect(msg((d) => { own(d.items, name, { name: 'n', aliases: ['x'], desc: 'd' }); })).toMatch(new RegExp(`item id "${name}" .*reserved`));
      expect(msg((d) => { own(d.snippets, name, [{ say: 'x' }]); })).toMatch(new RegExp(`snippet id "${name}" .*reserved`));
      expect(msg((d) => { own(d.rulesets, name, { rules: [{ say: 'x' }] }); })).toMatch(new RegExp(`ruleset id "${name}" .*reserved`));
      expect(msg((d) => { own(d.words, name, ['x']); })).toMatch(new RegExp(`word list id "${name}" .*reserved`));
      expect(msg((d) => { own(d.puzzles, name, { type: 'maze' }); })).toMatch(new RegExp(`puzzle id "${name}" .*reserved`));
      expect(msg((d) => { d.rooms.hall.onEnter = [{ set: name }]; })).toMatch(/reserved word of the language and cannot be a flag name/);
      expect(msg((d) => { d.hints[0].if = name; })).toMatch(/not a valid flag name/);
      expect(msg((d) => { d.puzzles.p = { type: name }; })).toMatch(/unknown puzzle type/);
    });
  }

  it('are never found as something that is not there', () => {
    // `in` and plain-object lookups would find inherited members: all of these must say "unknown".
    expect(mutate((d) => { d.rooms.hall.rules[0].do[0] = { run: 'constructor' }; })).toMatch(/unknown snippet "constructor"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[0] = { puzzle: 'toString' }; })).toMatch(/unknown puzzle "toString"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].nouns = ['$hasOwnProperty']; })).toMatch(/no word list called "hasOwnProperty"/);
    expect(mutate((d) => { d.rooms.hall.include = ['valueOf']; })).toMatch(/unknown ruleset "valueOf"/);
    expect(mutate((d) => { d.rooms.hall.exits.north = 'constructor'; })).toMatch(/unknown room "constructor"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[0] = { give: 'toString' }; })).toMatch(/unknown item "toString"/);
    expect(mutate((d) => { d.hints[0].if = 'has:constructor'; })).toMatch(/not a valid item id/);
    expect(mutate((d) => { d.hints[0].if = 'room:constructor'; })).toMatch(/not a valid room id/);
    expect(mutate((d) => { d.solution = [{ solve: 'constructor' }]; })).toMatch(/not a slide or wires puzzle/);
  });

  it('chapter tables have no prototype, so a lookup of an inherited name finds nothing', () => {
    const ch = getChapter(1)!;
    for (const table of [ch.rooms, ch.items, ch.snippets, ch.rulesets, ch.puzzles]) {
      expect(Object.getPrototypeOf(table)).toBeNull();
      expect((table as Record<string, unknown>)['constructor']).toBeUndefined();
      expect((table as Record<string, unknown>)['toString']).toBeUndefined();
    }
    for (const room of Object.values(ch.rooms)) expect(Object.getPrototypeOf(room.exits)).toBeNull();
  });

  it('a flag that was never set is not "set" just because the name is inherited', () => {
    const s = newState(0);
    const flag = (name: string) => [[{ not: false, kind: 'flag' as const, value: name }]];
    for (const name of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) expect(holds(flag(name), s), name).toBe(false);
    expect(typeof parseCond('constructor')).toBe('string'); // and the language will not even parse it
    s.flags.lit = true;
    expect(holds(parseCond('lit') as never, s)).toBe(true);
  });

  it('words the player types that look like inherited names are just unknown words', () => {
    for (const w of ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf']) {
      const cmd = parse(w);
      expect(typeof cmd.verb, w).toBe('string');
      expect(typeof cmd.obj, w).toBe('string');
      const go = parse(`go ${w}`);
      expect(typeof go.obj, w).toBe('string');
    }
    const s = newState(0);
    for (const w of ['constructor', 'go constructor', 'use toString on __proto__', 'x hasOwnProperty', 'say valueOf', 'enter constructor', 'solve toString']) {
      expect(() => step(s, w), w).not.toThrow();
      expect(() => step(startChapter(2, 0), w), w).not.toThrow();
    }
  });
});

// ── 3. Resource limits ────────────────────────────────────────────────────

describe('limits for chapters from outside', () => {
  const long = (n: number) => 'x'.repeat(n);

  it('refuse a chapter that is too big in total, before reading any of it', () => {
    const d = tiny();
    d.rooms.hall.look = Array.from({ length: LIMITS.lines }, () => ({ say: long(LIMITS.text) }));
    // Every list and text is within its own limit, but together they are over the total size.
    for (let i = 0; i < 4; i++) d.snippets['big' + i] = Array.from({ length: LIMITS.actions }, () => ({ say: [long(LIMITS.text)] }));
    const msgs = validateChapter(d, 'huge.yaml');
    expect(msgs).toHaveLength(1);
    expect(msgs[0].message).toMatch(/characters of data; the limit is 1000000/);
  });

  it('refuse data that is not plain (looping references)', () => {
    const d = tiny();
    d.rooms.hall.self = d.rooms.hall;
    expect(problems(d)).toMatch(/must be plain data/);
  });

  it('limit the length of text, ids, words, conditions and commands', () => {
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { say: long(LIMITS.text + 1) }; })).toMatch(/is 2001 characters long; the limit is 2000/);
    expect(mutate((d) => { d.items[long(LIMITS.id + 1)] = { name: 'n', aliases: ['x'], desc: 'd' }; })).toMatch(/at most 64 characters/);
    expect(mutate((d) => { d.rooms.hall.rules[0].nouns = [long(LIMITS.word + 1)]; })).toMatch(/limit is 40/);
    expect(mutate((d) => { d.hints[0].if = 'taken' + ' | taken'.repeat(100); })).toMatch(/at most 500 characters/);
    expect(mutate((d) => { d.solution = [long(LIMITS.command + 1)]; })).toMatch(/the limit is 200/);
  });

  it('limit the length of lists', () => {
    expect(mutate((d) => { d.rooms.hall.rules[0].do = Array.from({ length: LIMITS.actions + 1 }, () => ({ set: 'taken' })); })).toMatch(/has 201 actions; the limit is 200/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { say: Array.from({ length: LIMITS.lines + 1 }, () => 'x') }; })).toMatch(/has 201 lines; the limit is 200/);
    expect(mutate((d) => { d.rooms.hall.rules[0].nouns = Array.from({ length: LIMITS.list + 1 }, () => 'x'); })).toMatch(/has 201 words; the limit is 200/);
    expect(mutate((d) => { d.items.lamp.aliases = Array.from({ length: LIMITS.aliases + 1 }, (_, i) => 'a' + i); })).toMatch(/has 51 words; the limit is 50/);
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = Array.from({ length: LIMITS.verbs + 1 }, () => 'take'); })).toMatch(/has 21 entries; the limit is 20/);
    expect(mutate((d) => { d.hints[0].lines = Array.from({ length: LIMITS.hintLines + 1 }, () => 'x'); })).toMatch(/has 31 hints; the limit is 30/);
    expect(mutate((d) => { d.hints = Array.from({ length: LIMITS.hints + 1 }, (_, i) => ({ id: 'h' + i, lines: ['x'] })); })).toMatch(/has 201 hint stages; the limit is 200/);
    expect(mutate((d) => { d.intro = Array.from({ length: LIMITS.intro + 1 }, () => 'x'); })).toMatch(/has 51 lines; the limit is 50/);
    expect(mutate((d) => { d.solution = Array.from({ length: LIMITS.solution + 1 }, () => 'look'); })).toMatch(/has 5001 commands; the limit is 5000/);
    expect(mutate((d) => { d.start.flags = Array.from({ length: LIMITS.startFlags + 1 }, (_, i) => 'f' + i); })).toMatch(/has 501 flags; the limit is 500/);
  });

  it('limit how many rooms, items, snippets, rulesets, puzzles and word lists there are', () => {
    const many = (n: number, make: (i: number) => unknown) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['k' + i, make(i)]));
    expect(mutate((d) => { d.rooms = { ...d.rooms, ...many(LIMITS.rooms, () => ({ area: 'A', look: [{ say: 'x' }] })) }; })).toMatch(/rooms: has \d+ rooms; the limit is 500/);
    expect(mutate((d) => { d.items = { ...d.items, ...many(LIMITS.items, () => ({ name: 'n', aliases: ['x'], desc: 'd' })) }; })).toMatch(/items: has \d+ items; the limit is 500/);
    expect(mutate((d) => { d.snippets = many(LIMITS.snippets + 1, () => [{ say: 'x' }]); })).toMatch(/snippets: has 501 snippets; the limit is 500/);
    expect(mutate((d) => { d.rulesets = many(LIMITS.rulesets + 1, () => ({ rules: [{ say: 'x' }] })); })).toMatch(/rulesets: has 101 rulesets; the limit is 100/);
    expect(mutate((d) => { d.words = many(LIMITS.wordLists + 1, () => ['x']); })).toMatch(/words: has 201 word lists; the limit is 200/);
  });

  it('limit rules per room and in the whole chapter', () => {
    expect(mutate((d) => { d.rooms.hall.rules = Array.from({ length: LIMITS.rulesEach + 1 }, () => ({ say: 'x' })); })).toMatch(/has 501 rules; the limit is 500/);
    expect(mutate((d) => {
      for (let r = 0; r < 12; r++) d.rooms['r' + r] = { area: 'A', look: [{ say: 'x' }], rules: Array.from({ length: LIMITS.rulesEach }, () => ({ say: 'x' })) };
    })).toMatch(/more than 5000 rules in all/);
  });

  it('limit gap counts and {digits|N} padding', () => {
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { gap: LIMITS.gap }; })).toBe('');
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { gap: LIMITS.gap + 1 }; })).toMatch(/blank lines, 1 to 20/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { gap: 1_000_000_000 }; })).toMatch(/blank lines, 1 to 20/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { say: `Code {digits|${LIMITS.padding}}` }; })).toBe('');
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { say: 'Code {digits|21}' }; })).toMatch(/\{digits\|21\} is not a placeholder/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { say: 'Code {digits|99999999999}' }; })).toMatch(/is not a placeholder/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { say: 'Code {obj|3}' }; })).toMatch(/is not a placeholder/);
  });

  it('even a huge padding cannot blow up at runtime', () => {
    const ch = prepareChapter({ ...tiny(), rooms: { ...tiny().rooms, hall: { ...tiny().rooms.hall, rules: [{ verbs: ['enter'], say: 'Code {digits|99999999999}' }] } } });
    const s: State = { ...newState(0), room: 'hall', chapter: 93 };
    const out = new Out();
    expect(() => handleRoom(makeCtx(s, parse('enter 1 2 3'), out, ch, () => {}))).not.toThrow();
    expect(text(out.lines).length).toBeLessThan(200);
  });

  it('limit puzzle sizes and lengths', () => {
    const slide = (over: Data) => ({ type: 'slide', title: 'T', art: ['abcdef', 'abcdef', 'abcdef'], tile_w: 2, tile_h: 1, done_text: 'D', step_back: 'p', onSolved: [{ say: 'ok' }], ...over });
    expect(mutate((d) => { d.puzzles.s = slide({ tile_w: LIMITS.slideTileW + 1, art: ['a'] }); })).toMatch(/tile_w: must be a whole number from 1 to 40/);
    expect(mutate((d) => { d.puzzles.s = slide({ tile_h: 1_000_000 }); })).toMatch(/tile_h: must be a whole number from 1 to 20/);
    expect(mutate((d) => { d.puzzles.s = slide({ art: Array.from({ length: 1000 }, () => 'a') }); })).toMatch(/art: has 1000 entries; the limit is 60/);
    expect(mutate((d) => { d.puzzles.s = slide({ art: [long(500), 'a', 'b'] }); })).toMatch(/is 500 characters long; the limit is 120/);

    const wires = (tiles: string[]) => ({ type: 'wires', title: 'T', tiles, done_text: 'D', step_back: 'b', onSolved: [{ say: 'ok' }] });
    expect(mutate((d) => { d.puzzles.w = wires(Array.from({ length: LIMITS.wiresH + 1 }, () => 'LL')); })).toMatch(/tiles: has 9 entries; the limit is 8/);
    expect(mutate((d) => { d.puzzles.w = wires(['L'.repeat(LIMITS.wiresW + 1), 'L'.repeat(LIMITS.wiresW + 1)]); })).toMatch(/is 9 characters long; the limit is 8/);
  });

  it('never spends long proving a wiring grid is solvable (size checked first, search has a step budget)', () => {
    const wires = (tiles: string[]) => ({ type: 'wires', title: 'T', tiles, done_text: 'D', step_back: 'b', onSolved: [{ say: 'ok' }] });
    const started = Date.now();
    // Far too big: refused at once, never searched.
    expect(mutate((d) => { d.puzzles.w = wires(Array.from({ length: 5000 }, () => 'L'.repeat(10))); })).toMatch(/tiles: has 5000 entries; the limit is 8/);
    // The biggest allowed grid, in several shapes: it must come back quickly either way.
    for (const piece of ['L', 'I', 'LI', 'IL']) {
      const rows = Array.from({ length: LIMITS.wiresH }, (_, y) => Array.from({ length: LIMITS.wiresW }, (_, x) => piece[(x + y) % piece.length]).join(''));
      mutate((d) => { d.puzzles.w = wires(rows); });
    }
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('limit maze, quiz and patrol sizes and code lengths', () => {
    const maze = (over: Data) => ({ type: 'maze', route: ['north'], junctions: ['j'], step: 's', lost: ['l'], done: [{ say: 'x' }], ...over });
    expect(mutate((d) => { d.puzzles.m = maze({ route: Array.from({ length: LIMITS.mazeRoute + 1 }, () => 'north') }); })).toMatch(/route: has 101 entries; the limit is 100/);
    expect(mutate((d) => { d.puzzles.m = maze({ lost: Array.from({ length: LIMITS.mazeLost + 1 }, () => 'l') }); })).toMatch(/lost: has 21 entries; the limit is 20/);
    const quiz = (over: Data) => ({ type: 'terminal-quiz', status: 's', prompt: 'p', start: [], questions: [{ q: 'q', a: ['4'] }], quit: ['quit'], logoff: 'l', correct: 'c', denied: 'd', done: [], ...over });
    expect(mutate((d) => { d.puzzles.q = quiz({ questions: Array.from({ length: LIMITS.quizQuestions + 1 }, () => ({ q: 'q', a: ['4'] })) }); })).toMatch(/questions: has 51 questions; the limit is 50/);
    expect(mutate((d) => { d.puzzles.q = quiz({ questions: [{ q: 'q', a: Array.from({ length: LIMITS.quizAnswers + 1 }, () => '4') }] }); })).toMatch(/a: has 21 entries; the limit is 20/);
    expect(mutate((d) => { d.puzzles.q = quiz({ quit: Array.from({ length: LIMITS.quizQuit + 1 }, () => 'quit') }); })).toMatch(/quit: has 21 entries; the limit is 20/);
    const patrol = (over: Data) => ({ type: 'patrol', cycle: ['a'], start: 0, says: { a: 'A' }, area: ['hall'], watch: {}, spotted: [], ...over });
    expect(mutate((d) => { d.puzzles.p = patrol({ cycle: Array.from({ length: LIMITS.patrolCycle + 1 }, () => 'a') }); })).toMatch(/cycle: has 101 entries; the limit is 100/);
    expect(mutate((d) => { d.puzzles.p = patrol({ area: Array.from({ length: LIMITS.patrolRooms + 1 }, () => 'hall') }); })).toMatch(/area: has 101 rooms; the limit is 100/);
    expect(mutate((d) => { d.puzzles.l = { type: 'lamps', code: '1'.repeat(LIMITS.code + 1), bad_length: 'x', right: [], wrong: [] }; })).toMatch(/has 13 digits; the limit is 12/);
    expect(mutate((d) => { d.rooms.hall.rules[1].code = '1'.repeat(LIMITS.code + 1); })).toMatch(/has 13 digits; the limit is 12/);
  });

  it('the real chapters use well under every limit', () => {
    for (let n = 1; n <= 20; n++) {
      const ch = getChapter(n)!;
      expect(Object.keys(ch.rooms).length).toBeLessThan(LIMITS.rooms / 10);
      expect(JSON.stringify(ch).length).toBeLessThan(LIMITS.chapterChars / 10);
      for (const r of Object.values(ch.rooms)) expect(r.rules.length).toBeLessThan(LIMITS.rulesEach / 10);
    }
  });
});

// ── 4. A puzzle that ends the chapter ─────────────────────────────────────

describe('a visual puzzle that ends the chapter', () => {
  const art = ['aabbcc', 'ddeeff', 'gghhii'];
  const puzzleChapter = (n: number): Data => ({
    chapter: n, title: 'THE PUZZLE', blurb: 'Solve it.', par: 5,
    start: { room: 'box' }, intro: ['A box.'],
    items: { gem: { name: 'a gem', aliases: ['gem'], desc: 'A gem.' } },
    puzzles: {
      jig: {
        type: 'slide', title: ' JIGSAW ', tile_w: 2, tile_h: 1, art, done_text: 'DONE.', step_back: 'jigsaw',
        if: '!done', onSolved: [{ set: 'done' }, { say: 'The jigsaw is whole.' }, { mode: 'won' }],
      },
    },
    rooms: { box: { area: 'BOX', look: [{ say: 'A puzzle box.' }], rules: [{ nouns: ['jigsaw'], puzzle: 'jig' }, { verbs: ['take'], do: [{ give: 'gem' }] }] } },
    hints: [{ id: 'only', lines: ['Solve the jigsaw.'] }],
    solution: [{ solve: 'jig' }],
  });

  it('records the finish time and shows the win screen, just like a typed command', () => {
    registerChapter(puzzleChapter(91), { source: 'puzzle.json' });
    const s = startChapter(91, 100);
    step(s, 'x jigsaw', 150);
    const lines = text(solvePuzzle(s, 'jig', 5000));
    expect(s.mode).toBe('won');
    expect(s.finishedAt).toBe(5000);
    expect(lines).toContain('The jigsaw is whole.');
    expect(lines).toMatch(/\*\*\* .+ \*\*\*/);
    expect(lines).toMatch(/TIME \.+ 0m 05s/);
    expect(lines).toContain('RANK');
    expect(statusFor(s)[0]).toBe('OUTSIDE');
    // Finished once: solving it again does nothing and keeps the first finish time.
    expect(solvePuzzle(s, 'jig', 9999)).toEqual([]);
    expect(s.finishedAt).toBe(5000);
  });

  it('is recorded in the profile by the same path as a command win', () => {
    registerChapter(puzzleChapter(92), { source: 'puzzle6.json' });
    const profile = newProfile(0);
    const s = startChapter(92, 0);
    const before = s.mode;
    solvePuzzle(s, 'jig', 61_000);
    expect(noteWin(profile, s, before)).toBe(true);
    expect(profile.chapters[92]).toMatchObject({ done: true, bestMoves: 0, bestTimeMs: 61_000 });
    // The same turn counted again (or a run that was already won) is not recorded twice.
    expect(noteWin(profile, s, 'won')).toBe(false);
    expect(profile.chapters[92].plays).toBeGreaterThanOrEqual(1);
  });

  it('is the same function for a typed win: noteWin sees both', () => {
    const profile = newProfile(0);
    const s = startChapter(2, 0);
    s.room = 'yard_gate';
    s.inv = ['key'];
    s.flags.powerOn = true;
    const was = s.mode;
    step(s, 'unlock gate', 3000);
    expect(s.finishedAt).toBe(3000);
    expect(noteWin(profile, s, was)).toBe(true);
    expect(profile.chapters[2].done).toBe(true);
  });
});

// ── 5. A quiz can never be left stuck ─────────────────────────────────────

describe('a terminal quiz', () => {
  const quizChapter = (n: number, done: unknown[]): Data => ({
    chapter: n, title: 'QUIZ', blurb: 'Questions.', par: 5,
    start: { room: 'desk' }, intro: ['A desk.'],
    puzzles: {
      quiz: {
        type: 'terminal-quiz', status: 'TERM', prompt: 'T>', start: [{ sys: 'HELLO' }], questions: [{ q: 'ONE?', a: ['1'] }, { q: 'TWO?', a: ['2'] }],
        quit: ['quit'], logoff: 'BYE.', correct: 'OK.', denied: 'NO.', done,
      },
    },
    rooms: { desk: { area: 'DESK', look: [{ say: 'A desk with a terminal.' }], rules: [{ nouns: ['terminal'], puzzle: 'quiz' }, { verbs: ['wait'], say: 'You wait.' }] } },
    hints: [{ id: 'only', lines: ['Answer.'] }],
    solution: ['use terminal', '1', '2'],
  });

  it('hands the game back to normal play itself when the last answer is accepted', () => {
    // `done` says nothing about the mode at all.
    registerChapter(quizChapter(97, [{ say: 'Finished.' }]), { source: 'quiz7.json' });
    const s = startChapter(97, 0);
    step(s, 'look');
    expect(text(step(s, 'use terminal'))).toContain('HELLO');
    expect(s.mode).toBe('quiz');
    expect(statusFor(s)[0]).toBe('TERM');
    step(s, '1');
    expect(s.mode).toBe('quiz');
    expect(text(step(s, '2'))).toContain('Finished.');
    expect(s.mode).toBe('play');
    expect(s.quizIndex).toBe(2);
    // Back to normal play: ordinary commands work again.
    expect(text(step(s, 'wait'))).toBe('You wait.');
  });

  it('lets `done` still end the chapter', () => {
    registerChapter(quizChapter(98, [{ mode: 'won' }]), { source: 'quiz8.json' });
    const s = startChapter(98, 0);
    step(s, 'use terminal');
    step(s, '1');
    const lines = text(step(s, '2', 7000));
    expect(s.mode).toBe('won');
    expect(s.finishedAt).toBe(7000);
    expect(lines).toContain('RANK');
  });

  it('a run left with a quiz index past the end is put back in play, not stuck', () => {
    const s = startChapter(97, 0);
    Object.assign(s, { mode: 'quiz', quizIndex: 5 });
    step(s, 'anything');
    expect(s.mode).toBe('play');
    expect(text(step(s, 'wait'))).toBe('You wait.');
  });
});

// ── 6. Damaged saves ──────────────────────────────────────────────────────

describe('a run that points at a room its chapter does not have', () => {
  it('is repaired once, in the state itself, by step', () => {
    const s = startChapter(2, 0);
    s.room = 'a_room_that_was_removed';
    step(s, 'look');
    expect(s.room).toBe('stairs');
    expect(statusFor(s)[0]).toBe('STAIRWELL');
  });

  it('is repaired by intro', () => {
    const s = startChapter(1, 0);
    s.room = 'gone';
    s.moves = 4;
    expect(text(intro(s))).toContain('SESSION RESTORED.');
    expect(s.room).toBe('cell');
  });

  it('is repaired by repairRun (what the screen calls when a save is loaded), including damaged tables', () => {
    const s = JSON.parse('{"v":1,"room":"constructor","inv":"nope","flags":[1,2],"mode":"play","mazeStep":0,"quizIndex":0,"moves":3,"hints":0,"hintLevel":7,"startedAt":0,"finishedAt":0,"sound":true,"chapter":1}') as State;
    repairRun(s);
    expect(s.room).toBe('cell');
    expect(s.inv).toEqual([]);
    expect(s.flags).toEqual({});
    expect(s.hintLevel).toEqual({});
    expect(() => step(s, 'look')).not.toThrow();
  });

  it('leaves a healthy run exactly as it is', () => {
    const s = startChapter(2, 0);
    s.room = 'boiler_fuse';
    s.flags.powerOn = true;
    const before = JSON.stringify(s);
    repairRun(s);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('does nothing to a run whose chapter is not installed (it cannot know a room)', () => {
    const s = newState(0);
    s.chapter = 77;
    s.room = 'anything';
    repairRun(s);
    expect(s.room).toBe('anything');
  });
});

// ── 7. onEnter loops ──────────────────────────────────────────────────────

describe('rooms that send the player round in circles when entered', () => {
  const circular = (): Data => {
    const d = tiny();
    d.snippets.bounce = [{ go: 'cellar' }];
    d.rooms.hall.onEnter = [{ run: 'bounce' }];
    return d;
  };

  it('are rejected when onEnter reaches a go or move through snippets, at any depth', () => {
    expect(problems(circular())).toMatch(/rooms\.hall\.onEnter\[0\]\.run: snippet "bounce" is run from onEnter but contains "go"/);
    expect(mutate((d) => { d.snippets.mv = [{ move: 'cellar' }]; d.rooms.hall.onEnter = [{ run: 'mv' }]; })).toMatch(/contains "move"/);
    expect(mutate((d) => {
      d.snippets.deep = [{ say: 'x' }, { run: 'deeper' }];
      d.snippets.deeper = [{ if: 'taken', go: 'cellar' }];
      d.rooms.hall.onEnter = [{ run: 'deep' }];
    })).toMatch(/snippet "deep" is run from onEnter but contains "go" \(directly or through another snippet\)/);
    expect(mutate((d) => { d.rooms.hall.onEnter = [{ move: 'cellar' }]; })).toMatch(/"move" is not allowed in onEnter/);
    expect(mutate((d) => { d.rooms.cellar.onEnter = [{ go: 'hall' }]; })).toMatch(/"go" is not allowed in onEnter/);
  });

  it('allow onEnter snippets that only change flags, items and text', () => {
    expect(mutate((d) => { d.snippets.note = [{ set: 'taken' }, { say: 'You notice it.' }, { give: 'lamp' }]; d.rooms.hall.onEnter = [{ run: 'note' }]; })).toBe('');
  });

  it('cannot throw out to the screen at runtime: the engine reports and the run stays usable', () => {
    // Go around the checker, as an outside chapter might.
    const d = circular();
    d.snippets.back = [{ go: 'hall' }];
    d.rooms.cellar.onEnter = [{ run: 'back' }];
    const ch = prepareChapter(d);
    const s: State = { ...newState(0), room: 'hall', chapter: 93, moves: 1 };
    const out = new Out();
    s.room = 'hall';
    let handled = false;
    expect(() => { handled = handleRoom(makeCtx(s, parse('north'), out, ch, () => {})); }).not.toThrow();
    expect(handled).toBe(true);
    const errors = out.lines.filter((l) => l.text.startsWith('CHAPTER ERROR'));
    expect(errors).toHaveLength(1);
    expect(errors[0].kind).toBe('sys');
    expect(out.lines.length).toBeLessThan(200);
    // The state is usable: a new command works normally.
    expect(['hall', 'cellar']).toContain(s.room);
    const out2 = new Out();
    s.room = 'hall';
    expect(handleRoom(makeCtx(s, parse('look'), out2, ch, () => {}))).toBe(true);
    expect(text(out2.lines)).toBe('Hall\nA bare hall.');
    expect(out2.lines.some((l) => l.text.startsWith('CHAPTER ERROR'))).toBe(false);
  });
});

// ── 8. Registering a chapter number twice ─────────────────────────────────

describe('registering a chapter number that is already installed', () => {
  it('is refused by default and changes nothing', () => {
    const before = JSON.stringify(CHAPTER_META);
    const other = tiny();
    other.chapter = 1;
    other.title = 'AN IMPOSTOR';
    let error: unknown;
    try { registerChapter(other, { source: 'disk/ch01.json' }); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(ChapterError);
    expect((error as ChapterError).message).toContain('disk/ch01.json: chapter: chapter 1 is already installed');
    expect((error as ChapterError).message).toContain('{ replace: true }');
    expect(getChapter(1)?.title).toBe('THE CELL');
    expect(JSON.stringify(CHAPTER_META)).toBe(before);
  });

  it('is allowed only when asked for on purpose', () => {
    const d = tiny();
    d.chapter = 94;
    registerChapter(d, { source: 'first.json' });
    expect(getChapter(94)?.title).toBe('TINY');
    expect(() => registerChapter({ ...tiny(), chapter: 94, title: 'SECOND' }, { source: 'second.json' })).toThrow(/already installed/);
    expect(getChapter(94)?.title).toBe('TINY');
    registerChapter({ ...tiny(), chapter: 94, title: 'SECOND' }, { source: 'second.json', replace: true });
    expect(getChapter(94)?.title).toBe('SECOND');
    expect(CHAPTER_META.find((c) => c.n === 94)?.title).toBe('SECOND');
  });

  it('still checks the data first when replacing', () => {
    const bad: Data = { ...tiny(), chapter: 94 };
    bad.rooms.hall.exits.north = 'nowhere';
    expect(() => registerChapter(bad, { replace: true })).toThrow(/unknown room "nowhere"/);
    expect(getChapter(94)?.title).toBe('SECOND');
  });
});

// ── 9. Verbs and hint ids ─────────────────────────────────────────────────

describe('verbs in rules', () => {
  it('must be ones the game can produce, in lower case', () => {
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = ['examin']; })).toMatch(/unknown verb "examin"\. Did you mean "examine"\?/);
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = ['tkae']; })).toMatch(/unknown verb "tkae"\. Did you mean "take"\?/);
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = ['Take']; })).toMatch(/"Take" must be lower case.*Use "take"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = ['OPEN']; })).toMatch(/"OPEN" must be lower case.*Use "open"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = ['kick']; })).toMatch(/unknown verb "kick".*extra_verbs/);
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = ['take', 'examine', 'search', 'light', 'use', 'open', 'go', 'answer', 'enter', 'wait', 'look']; })).toBe('');
  });

  it('may not be a synonym or one of the game\'s own commands', () => {
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = ['unlock']; })).toMatch(/"unlock" is understood as "open"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = ['hint']; })).toMatch(/"hint" is handled by the game itself/);
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = ['inventory']; })).toMatch(/handled by the game itself/);
  });

  it('can include extra words the chapter declares', () => {
    expect(mutate((d) => { d.extra_verbs = ['kick']; d.rooms.hall.rules[0].verbs = ['kick']; })).toBe('');
    expect(mutate((d) => { d.extra_verbs = ['Kick']; })).toMatch(/must be one lower case word/);
    expect(mutate((d) => { d.extra_verbs = ['take']; })).toMatch(/already a verb the game knows/);
    expect(mutate((d) => { d.extra_verbs = ['unlock']; })).toMatch(/already understood as "open"/);
    expect(mutate((d) => { d.extra_verbs = ['hint']; })).toMatch(/already a verb the game knows/);
    expect(mutate((d) => { d.extra_verbs = 'kick'; })).toMatch(/must be a list of words/);
    expect(mutate((d) => { d.extra_verbs = Array.from({ length: LIMITS.extraVerbs + 1 }, (_, i) => 'v' + 'a'.repeat(i % 5) + 'b'.repeat(Math.floor(i / 5))); })).toMatch(/has 51 words; the limit is 50/);
  });

  it('and a declared verb really fires when the player types it', () => {
    const d = tiny();
    d.chapter = 96;
    d.extra_verbs = ['kick'];
    d.rooms.hall.rules.unshift({ verbs: ['kick'], nouns: ['door'], say: 'Ouch.' });
    registerChapter(d, { source: 'kick.json' });
    const s = startChapter(96, 0);
    expect(text(step(s, 'kick the door'))).toBe('Ouch.');
  });
});

describe('hint ids', () => {
  it('must be lower case letters, digits and hyphens', () => {
    expect(mutate((d) => { d.hints[1].id = 'fuse-hot-2'; })).toBe('');
    expect(mutate((d) => { d.hints[1].id = 'Fuse'; })).toMatch(/must be lower case letters, digits and hyphens only/);
    expect(mutate((d) => { d.hints[1].id = 'fuse_hot'; })).toMatch(/must be lower case letters, digits and hyphens only/);
    expect(mutate((d) => { d.hints[1].id = 'fuse hot'; })).toMatch(/must be lower case letters, digits and hyphens only/);
    expect(mutate((d) => { d.hints[1].id = '__proto__'; })).toMatch(/must be lower case letters, digits and hyphens only/);
    expect(mutate((d) => { d.hints[1].id = 'x'.repeat(LIMITS.id + 1); })).toMatch(/at most 64 characters/);
  });

  it('may not be reserved', () => {
    for (const id of ['won', 'none', 'constructor', 'prototype']) expect(mutate((d) => { d.hints[1].id = id; }), id).toMatch(/reserved/);
  });

  it('are used by the game: the first matching stage is chosen, and unknown stages fall back', () => {
    const s = startChapter(1, 0);
    expect(stage(s)).toBe('dark');
    s.hintLevel = {};
    expect(text(step(s, 'hint'))).toContain('HINT 1/2');
  });
});
