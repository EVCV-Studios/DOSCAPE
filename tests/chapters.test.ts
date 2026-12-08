/// <reference types="node" />
// Play-through checks for every chapter file, plus tests of the chapter checker.
//
// Add a chapter file to chapters/ and these tests pick it up on their own:
// it must pass the checker, be finishable with its `solution:`, have every
// room reachable, and have every item it mentions obtainable.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { validateChapter, assertChapter, ChapterError, TOP_KEYS, MATCH_KEYS, ALL_OPS } from '../src/engine/validate';
import { KINDS } from '../src/engine/kinds';
import { CHAPTER_META, LAST_CHAPTER, chapterOf, getChapter, startChapter } from '../src/engine/chapters';
import { allVariants, variantLetter } from '../src/engine/variants';
import { step, solvePuzzle, stage, isFallbackReply, type State } from '../src/engine/game';
import { reachableRooms, obtainableItems, referencedItems } from '../src/engine/analyse';

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const FILES = import.meta.glob('/chapters/*.yaml', { eager: true, import: 'default' }) as Record<string, Data>;
const ROOT = path.join(__dirname, '..');

describe('the chapter files', () => {
  it('are numbered 1, 2, 3 ... with no gaps, and the menus know every one', () => {
    const numbers = Object.values(FILES).map((d) => d.chapter).sort((a, b) => a - b);
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
    expect(LAST_CHAPTER).toBe(numbers.length);
    expect(CHAPTER_META.map((c) => c.n)).toEqual(numbers);
    for (const c of CHAPTER_META) expect(c).toMatchObject({ title: expect.any(String), blurb: expect.any(String), par: expect.any(Number) });
  });

  for (const [file, data] of Object.entries(FILES)) {
    describe(file, () => {
      it('passes the chapter checker', () => {
        expect(validateChapter(data, file)).toEqual([]);
      });

      it('is plain data: nothing in it can run', () => {
        // Survives a trip through JSON unchanged, so it holds only text, numbers, lists and keyed entries.
        expect(JSON.parse(JSON.stringify(data))).toEqual(data);
        const raw = fs.readFileSync(path.join(ROOT, file.replace(/^\//, '')), 'utf8');
        expect(raw).not.toMatch(/^\s*!!|!<|\bfunction\s*\(|=>\s*[{(]|\beval\s*\(/m);
      });

      // A chapter with `variants:` has one plain chapter per layout. Every layout is played to the
      // end with its own solution, so the checker proves each one can be finished. Layout A is
      // played from a run with no seed (the classic run), the others from a seed that picks them.
      const layouts = allVariants(data);
      layouts.forEach((layout, i) => {
        const name = i === 0 ? '' : ` (layout ${variantLetter(i)})`;
        const solution = layout.solution as (string | { solve: string })[];
        const start = () => startChapter(data.chapter, 0, i === 0 ? undefined : i);
        const play = (s: State, list: (string | { solve: string })[]) => list.forEach((c) => (typeof c === 'string' ? step(s, c, 1000) : solvePuzzle(s, c.solve)));

        it(`can be finished with its own solution${name}`, () => {
          expect(Array.isArray(solution) && solution.length > 0, 'add a solution: list to the chapter').toBe(true);
          const s = start();
          for (const c of solution) {
            if (typeof c === 'string') {
              const lines = step(s, c, 1000);
              const only = lines.length === 1 ? lines[0].text : '';
              expect(isFallbackReply(only), `the game did not understand "${c}" in ${s.room}`).toBe(false);
            } else {
              solvePuzzle(s, c.solve);
            }
          }
          expect(s.mode).toBe('won');
        });

        it(`has hints for every stage along the solution${name}`, () => {
          const ch = chapterOf(start())!;
          const s = start();
          for (const c of solution) {
            const has = ch.hints.some((h) => h.id === stage(s) && h.lines.length > 0);
            expect(has, `no hints for stage "${stage(s)}" in ${s.room}`).toBe(true);
            play(s, [c]);
          }
        });

        it(`has every room reachable from the start${name}`, () => {
          const ch = chapterOf(start())!;
          const reachable = reachableRooms(ch);
          const lost = Object.keys(ch.rooms).filter((r) => !reachable.has(r));
          expect(lost, `rooms the player can never get to: ${lost.join(', ')}`).toEqual([]);
        });

        it(`has every item it mentions obtainable${name}`, () => {
          const ch = chapterOf(start())!;
          const have = obtainableItems(ch);
          const missing = [...referencedItems(ch)].filter((it) => !have.has(it));
          expect(missing, `items the player can never get: ${missing.join(', ')}`).toEqual([]);
        });

        it(`plays back to the same place from a saved game${name}`, () => {
          // Save halfway through the solution, reload from JSON, finish: same ending.
          const half = Math.floor(solution.length / 2);
          const s = start();
          play(s, solution.slice(0, half));
          const reloaded = JSON.parse(JSON.stringify(s)) as State;
          play(reloaded, solution.slice(half));
          expect(reloaded.mode).toBe('won');
        });
      });
    });
  }
});

describe('docs/CHAPTER-FORMAT.md', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'CHAPTER-FORMAT.md'), 'utf8');

  it('describes every top-level key, rule key and action', () => {
    const missing = [...TOP_KEYS.map((k) => k + ':'), ...MATCH_KEYS.map((k) => '`' + k + ':'), ...ALL_OPS.map((k) => '`' + k + ':')].filter((k) => !doc.includes(k));
    expect(missing, 'add these to the docs').toEqual([]);
  });

  it('has a section for every puzzle type', () => {
    const missing = Object.keys(KINDS).filter((k) => !doc.includes('### `' + k + '`'));
    expect(missing, 'add these puzzle types to the docs').toEqual([]);
  });

  it('explains the condition tests', () => {
    for (const part of ['has:', 'room:', 'mode:', 'maze:']) expect(doc).toContain(part);
  });
});

describe('the engine contains no chapter content', () => {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.ts$/.test(e.name) ? [path.join(dir, e.name)] : []));
  const sources = walk(path.join(ROOT, 'src'));

  it('names no chapter-specific room, flag, item or code', () => {
    const hits = sources.filter((f) => /cell_bunk|yard_gate|spoon|ventOpen|SAFE_CODE|BEAM|4369/.test(fs.readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });

  it('never evaluates text as code', () => {
    const hits = sources.filter((f) => /\beval\s*\(|new\s+Function\s*\(|\bFunction\s*\(/.test(fs.readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
});

// ── The checker itself ────────────────────────────────────────────────────

/** A small valid chapter to break in one way at a time. */
const tiny = (): Data => ({
  chapter: 3, title: 'TINY', blurb: 'Small.', par: 10,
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

describe('the chapter checker', () => {
  it('accepts a valid chapter', () => {
    expect(problems(tiny())).toBe('');
  });

  it('reports the file, the place in the file and what is wrong', () => {
    const d = tiny();
    d.rooms.hall.exits.north = 'celar';
    const [issue] = validateChapter(d, 'chapters/ch99.yaml');
    expect(issue).toMatchObject({ file: 'chapters/ch99.yaml', path: 'rooms.hall.exits.north' });
    expect(issue.message).toMatch(/unknown room "celar".*Did you mean "cellar"/);
    expect(() => assertChapter(d, 'chapters/ch99.yaml')).toThrow(ChapterError);
    expect(() => assertChapter(d, 'chapters/ch99.yaml')).toThrow(/chapters\/ch99\.yaml: rooms\.hall\.exits\.north: unknown room "celar"/);
  });

  it('finds every kind of broken reference', () => {
    expect(mutate((d) => { d.rooms.hall.rules[0].do[0] = { give: 'lamp2' }; })).toMatch(/unknown item "lamp2"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { go: 'attic' }; })).toMatch(/unknown room "attic"/);
    expect(mutate((d) => { d.rooms.hall.rules[1].do[0] = { run: 'greeet' }; })).toMatch(/unknown snippet "greeet".*Did you mean "greet"/);
    expect(mutate((d) => { d.rooms.hall.include = ['gloomy']; })).toMatch(/unknown ruleset "gloomy"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].nouns = ['$lampy']; })).toMatch(/no word list called "lampy"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { puzzle: 'nothing' }; })).toMatch(/unknown puzzle "nothing"/);
    expect(mutate((d) => { d.start.room = 'garden'; })).toMatch(/unknown room "garden"/);
  });

  it('catches a mistyped flag (used but never set)', () => {
    expect(mutate((d) => { d.hints[0].if = '!tkaen'; })).toMatch(/flag "tkaen" is used here but never set.*Did you mean "taken"/);
    expect(mutate((d) => { d.hints[0].if = 'has:lamb'; })).toMatch(/unknown item "lamb".*Did you mean "lamp"/);
    expect(mutate((d) => { d.hints[0].if = 'room:hal'; })).toMatch(/unknown room "hal"/);
    expect(mutate((d) => { d.hints[0].if = 'room:zz*'; })).toMatch(/no room id starts with "zz"/);
  });

  it('checks condition syntax', () => {
    expect(mutate((d) => { d.hints[0].if = 'has:'; })).toMatch(/nothing after the colon/);
    expect(mutate((d) => { d.hints[0].if = 'taken &'; })).toMatch(/empty test/);
    expect(mutate((d) => { d.hints[0].if = 'mode:sleeping'; })).toMatch(/mode must be one of/);
    expect(mutate((d) => { d.hints[0].if = 'taken && lamp'; })).toMatch(/empty test|not a valid/);
    expect(mutate((d) => { d.hints[0].if = 'foo(); bar'; })).toMatch(/not a valid flag name/);
    expect(mutate((d) => { d.hints[0].if = 5; })).toMatch(/must be text/);
  });

  it('refuses anything that looks like code, because only known keys are allowed', () => {
    expect(mutate((d) => { d.rooms.hall.rules[0].eval = 'alert(1)'; })).toMatch(/rules\[0\]\.eval|unknown key/);
    expect(mutate((d) => { d.rooms.hall.onEnter = [{ js: 'doIt()' }]; })).toMatch(/unknown action "js"/);
    expect(mutate((d) => { d.script = 'function () {}'; })).toMatch(/script: unknown key/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do.push({ say: 'x', set: 'taken' }); })).toMatch(/has 2 actions/);
  });

  it('catches typos in keys and actions, with a suggestion', () => {
    expect(mutate((d) => { d.rooms.hall.exit = {}; })).toMatch(/rooms\.hall\.exit: unknown key\. Did you mean "exits"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { sya: 'Hi' }; })).toMatch(/unknown action "sya"\. Did you mean "say"/);
    expect(mutate((d) => { d.rooms.hall.rules[0].noun = ['x']; })).toMatch(/unknown key/);
  });

  it('checks the words a rule matches on', () => {
    expect(mutate((d) => { d.rooms.hall.rules[0].nouns = ['Lamp']; })).toMatch(/can never match.*lower case/);
    expect(mutate((d) => { d.rooms.hall.rules[0].nouns = [4369]; })).toMatch(/put numbers in quotes/);
    expect(mutate((d) => { d.rooms.hall.rules[0].verbs = ['move']; })).toMatch(/"move" is understood as "go"/);
    expect(mutate((d) => { d.rooms.hall.rules[1].code = 1234; })).toMatch(/put the code in quotes/);
    expect(mutate((d) => { d.rooms.hall.rules[1].dir = ['sideways']; })).toMatch(/must be one of north/);
    expect(mutate((d) => { d.rooms.hall.exits.sideways = 'cellar'; })).toMatch(/not a direction/);
  });

  it('checks message placeholders', () => {
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { say: 'You said {objt}.' }; })).toMatch(/\{objt\} is not a placeholder/);
    expect(mutate((d) => { d.rooms.hall.rules[0].do[2] = { say: 'You said {obj}, {digits|3}.' }; })).toBe('');
  });

  it('checks the room, hint and header shape', () => {
    expect(mutate((d) => { delete d.rooms.hall.look; })).toMatch(/rooms\.hall\.look: must be a list/);
    expect(mutate((d) => { delete d.rooms.hall.area; })).toMatch(/rooms\.hall\.area: must be text/);
    expect(mutate((d) => { d.hints.push({ id: 'next', lines: ['x'] }); })).toMatch(/"next" is used twice/);
    expect(mutate((d) => { d.hints[0].lines = []; })).toMatch(/must be a list of hints/);
    expect(mutate((d) => { d.par = 'many'; })).toMatch(/par: must be a whole number/);
    expect(mutate((d) => { d.chapter = 0; })).toMatch(/chapter: must be a whole number/);
    expect(mutate((d) => { delete d.hints; })).toMatch(/hints: must be a list/);
    expect(mutate((d) => { d.hints[0].id = 'won'; })).toMatch(/reserved/);
  });

  it('stops a room description from changing the game or looping', () => {
    expect(mutate((d) => { d.rooms.hall.look.push({ go: 'cellar' }); })).toMatch(/not allowed in a look list/);
    expect(mutate((d) => { d.rooms.hall.onEnter = [{ go: 'cellar' }]; })).toMatch(/not allowed in onEnter/);
    expect(mutate((d) => { d.snippets.mover = [{ go: 'cellar' }]; d.rooms.hall.look.push({ run: 'mover' }); })).toMatch(/describe a room but contains "go"/);
    expect(mutate((d) => { d.snippets.a = [{ run: 'b' }]; d.snippets.b = [{ run: 'a' }]; })).toMatch(/runs itself in a loop: a -> b -> a/);
  });

  it('checks every puzzle type', () => {
    expect(mutate((d) => { d.puzzles.p = { type: 'jigsaw' }; })).toMatch(/unknown puzzle type "jigsaw"/);
    expect(mutate((d) => { d.puzzles.p = { type: 'lamps', code: 915, bad_length: 'x', right: [], wrong: [] }; })).toMatch(/put the code in quotes/);
    expect(mutate((d) => { d.puzzles.p = { type: 'lamps', code: '915', bad_length: 'x', right: [{ say: 'y' }], wrong: [{ say: 'z' }], extra: 1 }; })).toMatch(/puzzles\.p\.extra: unknown key/);
    expect(mutate((d) => { d.puzzles.p = { type: 'maze', route: ['up'], junctions: ['j'], step: 's', lost: ['l'], done: [] }; })).toMatch(/"up" is not north, south, east or west/);
    expect(mutate((d) => {
      d.puzzles.p = { type: 'patrol', cycle: ['a', 'b'], start: 2, says: { a: 'A' }, area: ['hall'], watch: { cellar: 'c' }, spotted: [] };
    })).toMatch(/start: must be a whole number that is a position[\s\S]*says\.b: missing[\s\S]*not in `area`/);
    expect(mutate((d) => {
      d.puzzles.q1 = { type: 'terminal-quiz', status: 's', prompt: 'p', start: [], questions: [{ q: 'q', a: ['4'] }], quit: ['quit'], logoff: 'l', correct: 'c', denied: 'd', done: [] };
      d.puzzles.q2 = JSON.parse(JSON.stringify(d.puzzles.q1));
    })).toMatch(/only one terminal-quiz/);
    expect(mutate((d) => {
      const p = { type: 'patrol', cycle: ['a'], start: 0, says: { a: 'A' }, area: ['hall'], watch: {}, spotted: [] };
      d.puzzles.p1 = p;
      d.puzzles.p2 = { ...p };
    })).toMatch(/only one patrol/);
    expect(mutate((d) => {
      d.puzzles.q = { type: 'terminal-quiz', status: 's', prompt: 'p', start: [], questions: [{ q: 'q', a: ['Four'] }], quit: ['quit'], logoff: 'l', correct: 'c', denied: 'd', done: [] };
    })).toMatch(/lower case letters, digits and spaces/);
  });

  it('checks the picture and wiring puzzles', () => {
    const art = ['abcdef', 'abcdef', 'abcdef'];
    const slide = (over: Data) => ({ type: 'slide', title: 'T', art, tile_w: 2, tile_h: 1, done_text: 'D', step_back: 'plate', onSolved: [{ say: 'ok' }], ...over });
    expect(mutate((d) => { d.puzzles.s = slide({}); })).toBe('');
    expect(mutate((d) => { d.puzzles.s = slide({ tile_w: 3 }); })).toMatch(/must be 9 characters wide/);
    expect(mutate((d) => { d.puzzles.s = slide({ art: ['abcdef'] }); })).toMatch(/needs 3 rows/);
    const wires = (tiles: string[]) => ({ type: 'wires', title: 'T', tiles, done_text: 'D', step_back: 'box', onSolved: [{ say: 'ok' }] });
    expect(mutate((d) => { d.puzzles.w = wires(['LL', 'LI']); })).toBe('');
    expect(mutate((d) => { d.puzzles.w = wires(['II', 'II']); })).toMatch(/cannot be solved/);
    expect(mutate((d) => { d.puzzles.w = wires(['LX', 'LL']); })).toMatch(/may only contain I \(straight\) and L \(corner\)/);
    expect(mutate((d) => { d.solution = [{ solve: 'w' }]; d.puzzles.w = wires(['LL', 'LI']); })).toBe('');
    expect(mutate((d) => { d.solution = [{ solve: 'nope' }]; })).toMatch(/not a slide or wires puzzle/);
  });

  it('refuses the same key written twice in the file', async () => {
    const { parse } = await import('yaml');
    expect(() => parse('a: 1\na: 2\n')).toThrow(/Map keys must be unique/);
  });
});
