/// <reference types="node" />
// Seeded chapter layouts ("variants"): the random number generator, the values and flags in a
// chapter file, which layout a run plays, saves, and proof that every layout of the real
// chapters can be finished.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeRng, rngFor, hashText } from '../src/engine/rng';
import { variantIndex, variantLetter, resolveVariant, allVariants, variantProblems, stripSolutions } from '../src/engine/variants';
import { validateChapter } from '../src/engine/validate';
import { registerChapter, startChapter, continuationSeed, chapterOf, layoutsOf, layoutOf, getChapter } from '../src/engine/chapters';
import { step, solvePuzzle, intro, repairRun, rankFor, type State } from '../src/engine/game';
import { transcript, format, type Cmd, type Transcript } from './golden/harness';

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const ROOT = path.join(__dirname, '..');
const FILES = import.meta.glob('/chapters/*.yaml', { eager: true, import: 'default' }) as Record<string, Data>;
const CHAPTERS = Object.values(FILES).sort((a, b) => a.chapter - b.chapter);

// ── The random number generator ──────────────────────────────────────────

describe('rng', () => {
  const take = (seed: number, n = 8) => { const r = makeRng(seed); return Array.from({ length: n }, () => r.next()); };

  it('gives the same numbers for the same seed, every time', () => {
    expect(take(12345)).toEqual(take(12345));
    expect(take(1)).toEqual(take(1));
  });

  it('gives different numbers for different seeds', () => {
    expect(take(1)).not.toEqual(take(2));
    expect(take(0)).not.toEqual(take(1));
  });

  it('is pinned to known values (so a change to the generator is noticed: it would change every saved layout)', () => {
    expect(take(1, 3).map((x) => Math.round(x * 1e6))).toEqual([627_074, 2_736, 527_447]);
  });

  it('stays in range', () => {
    const r = makeRng(99);
    for (let i = 0; i < 2000; i++) {
      const x = r.next();
      expect(x >= 0 && x < 1).toBe(true);
      const n = r.int(7);
      expect(Number.isInteger(n) && n >= 0 && n < 7).toBe(true);
    }
  });

  it('shuffles into a permutation, the same way for the same seed, without touching the input', () => {
    const list = [1, 2, 3, 4, 5, 6, 7, 8];
    const a = makeRng(5).shuffle(list);
    expect([...a].sort((x, y) => x - y)).toEqual(list);
    expect(makeRng(5).shuffle(list)).toEqual(a);
    expect(list).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(makeRng(6).shuffle(list)).not.toEqual(a);
  });

  it('gives each named thing in a run its own stream', () => {
    expect(rngFor(7, 'wires').next()).toBe(rngFor(7, 'wires').next());
    expect(rngFor(7, 'wires').next()).not.toBe(rngFor(7, 'slide').next());
    expect(hashText('a')).not.toBe(hashText('b'));
  });

  it('is never replaced by Math.random inside the engine', () => {
    const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.ts$/.test(e.name) ? [path.join(dir, e.name)] : []));
    const hits = walk(path.join(ROOT, 'src', 'engine')).filter((f) => /Math\.random/.test(fs.readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
});

// ── Values, flags and layouts in a chapter file ──────────────────────────

/** A small chapter with two layouts, to break in one way at a time. */
const small = (): Data => ({
  chapter: 97, title: 'LAYOUTS', blurb: 'Two ways.', par: 10,
  start: { room: 'hall' },
  intro: ['You are in a hall.'],
  items: { key: { name: 'a key', aliases: ['key'], desc: 'A key.' } },
  puzzles: {
    lock: { type: 'lamps', code: '{code}', bad_length: 'Three digits.', right: [{ set: 'open' }, { say: 'Open.' }], wrong: [{ say: 'No.' }] },
    grid: { type: 'wires', title: ' W ', tiles: '{tiles}', done_text: 'OK', step_back: 'box', onSolved: [{ set: 'powered' }] },
  },
  rooms: {
    hall: {
      area: 'HALL',
      look: [{ title: 'Hall' }, { say: 'The code is on the wall: {code}.' }],
      rules: [
        { verbs: ['search'], if: 'keyUnderRug & !has:key', do: [{ give: 'key' }, { say: 'Under the rug.' }] },
        { verbs: ['search'], if: '!keyUnderRug & !has:key', do: [{ give: 'key' }, { say: 'On the shelf.' }] },
        { verbs: ['enter'], puzzle: 'lock' },
        { nouns: ['box'], do: [{ puzzle: 'grid' }] },
        { verbs: ['answer'], if: 'open & powered', do: [{ mode: 'won' }] },
      ],
    },
  },
  hints: [{ id: 'all', lines: ['The code is {code}.'] }],
  variants: {
    A: { values: { code: '123', tiles: ['LLIL', 'LLII', 'LILL'], steps: ['search'] } },
    B: { values: { code: '947', tiles: ['IIIL', 'LLLI', 'LLLL'], steps: ['search', 'search'] }, flags: ['keyUnderRug'] },
  },
  solution: ['{steps}', 'enter {code}', 'box', { solve: 'grid' }, 'say now'],
});

describe('variant values', () => {
  it('fill in text, a code, a list that stands alone, and commands in a solution', () => {
    const b = resolveVariant(small(), 1);
    expect(b.puzzles.lock.code).toBe('947');
    expect(b.puzzles.grid.tiles).toEqual(['IIIL', 'LLLI', 'LLLL']);
    expect(b.rooms.hall.look[1].say).toBe('The code is on the wall: 947.');
    expect(b.hints[0].lines).toEqual(['The code is 947.']);
    expect(b.solution).toEqual(['search', 'search', 'enter 947', 'box', { solve: 'grid' }, 'say now']);
    expect(b.variants).toBeUndefined();
  });

  it('start layout B with its flags on, and A with none', () => {
    expect(resolveVariant(small(), 0).start.flags).toBeUndefined();
    expect(resolveVariant(small(), 1).start.flags).toEqual(['keyUnderRug']);
  });

  it('give a layout its own solution when it has one', () => {
    const d = small();
    d.variants.B.solution = ['search', 'enter {code}'];
    expect(resolveVariant(d, 1).solution).toEqual(['search', 'enter 947']);
    expect(resolveVariant(d, 0).solution).toEqual(['search', 'enter 123', 'box', { solve: 'grid' }, 'say now']);
  });

  it('pass the checker, which checks every layout', () => {
    expect(validateChapter(small(), 'small.yaml')).toEqual([]);
    expect(allVariants(small())).toHaveLength(2);
  });

  it('are checked per layout: a wiring grid that cannot be solved in layout B is reported', () => {
    const d = small();
    d.variants.B.values.tiles = ['IIII', 'IIII', 'IIII']; // all straight: power can never turn the corner down to the lock
    const issues = validateChapter(d, 'small.yaml').map((i) => i.message);
    expect(issues.some((m) => /cannot be solved/.test(m) && /layout B/.test(m))).toBe(true);
  });

  it('are checked per layout: a bad code in layout B is reported', () => {
    const d = small();
    d.variants.B.values.code = 'abc';
    expect(validateChapter(d, 'small.yaml').some((i) => /layout B/.test(i.message) && /code/.test(i.path))).toBe(true);
  });

  it('reject a layout that forgets a value, and a value nothing uses', () => {
    const d = small();
    delete d.variants.B.values.code;
    expect(variantProblems(d).map((p) => p.message).join('\n')).toMatch(/missing "code"/);
    const e = small();
    e.variants.A.values.spare = 'x';
    e.variants.B.values.spare = 'y';
    expect(variantProblems(e).map((p) => p.message).join('\n')).toMatch(/"spare" is never used/);
  });

  it('reject a wrong set of layouts, reserved names, and a list inside a sentence', () => {
    const one = small();
    delete one.variants.B;
    expect(variantProblems(one).map((p) => p.message).join('\n')).toMatch(/2 to 4/);
    const wrong = small();
    wrong.variants.C = wrong.variants.B;
    delete wrong.variants.B;
    expect(variantProblems(wrong).map((p) => p.message).join('\n')).toMatch(/named A, B/);
    const reserved = small();
    reserved.variants.A.values.obj = 'x';
    reserved.variants.B.values.obj = 'y';
    expect(variantProblems(reserved).map((p) => p.message).join('\n')).toMatch(/game's own placeholders/);
    const inSentence = small();
    inSentence.rooms.hall.look[1].say = 'The tiles are {tiles}.';
    expect(validateChapter(inSentence, 'small.yaml').map((i) => i.message).join('\n')).toMatch(/is a list, so it must be the whole text/);
    const number = small();
    number.variants.A.values.code = 123.5;
    expect(variantProblems(number).map((p) => p.message).join('\n')).toMatch(/must be text, a whole number or a list/);
  });

  it('leave a chapter without variants exactly as it was', () => {
    const d = small();
    delete d.variants;
    d.start.flags = ['keyUnderRug'];
    d.puzzles.lock.code = '123';
    d.puzzles.grid.tiles = ['LLIL', 'LLII', 'LILL'];
    d.rooms.hall.look[1].say = 'The code is on the wall.';
    d.hints[0].lines = ['A hint.'];
    d.solution = ['enter 123'];
    expect(validateChapter(d, 'plain.yaml')).toEqual([]);
    expect(allVariants(d)).toEqual([d]);
  });
});

describe('which layout a run plays', () => {
  it('is A for no seed, seed 0, and old saves', () => {
    for (const n of [1, 2, 3, 4]) {
      expect(variantIndex(undefined, n)).toBe(0);
      expect(variantIndex(0, n)).toBe(0);
    }
    expect(variantIndex(5, 1)).toBe(0);
    expect(variantIndex(1.5, 3)).toBe(0);
    expect(variantLetter(0)).toBe('A');
    expect(variantLetter(2)).toBe('C');
  });

  it('is picked from the seed: every layout can come up', () => {
    const picked = new Set(Array.from({ length: 30 }, (_, i) => variantIndex(i + 1, 3)));
    expect([...picked].sort()).toEqual([0, 1, 2]);
    expect(variantIndex(-7, 3)).toBe(variantIndex(7, 3));
  });

  it('is saved in the run and survives a save and a load', () => {
    const ch = registerChapter(small(), { source: 'small.yaml', replace: true });
    expect(layoutsOf(ch.n)).toHaveLength(2);
    const b = startChapter(97, 0, 1);
    expect(b.seed).toBe(1);
    expect(layoutOf(b)).toBe('B');
    expect(b.flags.keyUnderRug).toBe(true);
    const a = startChapter(97, 0);
    expect('seed' in a).toBe(false);
    expect(layoutOf(a)).toBe('A');
    expect(a.flags.keyUnderRug).toBeUndefined();

    step(b, 'search', 1000);
    const reloaded = JSON.parse(JSON.stringify(b)) as State;
    expect(reloaded.seed).toBe(1);
    expect(layoutOf(reloaded)).toBe('B');
    expect(chapterOf(reloaded)).toBe(chapterOf(b));
    expect(step(reloaded, 'enter 947', 1000).map((l) => l.text)).toContain('Open.');
    expect(step(startChapter(97, 0, 1), 'search', 1000).map((l) => l.text)).toContain('Under the rug.');
    expect(step(startChapter(97, 0), 'search', 1000).map((l) => l.text)).toContain('On the shelf.');
  });

  it('keeps the layout when RESTART is confirmed, and the wrong clue never shows', () => {
    registerChapter(small(), { source: 'small.yaml', replace: true });
    const s = startChapter(97, 0, 1);
    step(s, 'search', 1000);
    step(s, 'restart yes', 1000);
    expect(s.chapter).toBe(97);
    expect(s.seed).toBe(1);
    expect(s.flags.keyUnderRug).toBe(true);
    expect(s.moves).toBe(0);
    expect(intro(s).map((l) => l.text).join('\n')).toContain('947');
    expect(intro(s).map((l) => l.text).join('\n')).not.toContain('123');
  });

  it('puts a damaged seed right (back to layout A) and never throws', () => {
    const s = startChapter(1, 0, 2);
    (s as { seed: unknown }).seed = 'banana';
    repairRun(s);
    expect('seed' in s).toBe(false);
    expect(layoutOf(s)).toBe('A');
  });

  it('shows the layout on the win screen only for runs that have a seed', () => {
    const win = (seed?: number) => {
      const s = startChapter(97, 0, seed);
      const out: string[] = [];
      const play = (c: string) => out.push(...step(s, c, 1000).map((l) => l.text));
      play('search'); play(seed === 1 ? 'enter 947' : 'enter 123'); play('box'); solvePuzzle(s, 'grid', 1000);
      out.push(...step(s, 'say hi', 1000).map((l) => l.text));
      return out;
    };
    registerChapter(small(), { source: 'small.yaml', replace: true });
    expect(win(1).join('\n')).toContain('LAYOUT ....... B');
    expect(win(0).join('\n')).toContain('LAYOUT ....... A (CLASSIC)');
    expect(win(undefined).join('\n')).not.toContain('LAYOUT');
    expect(rankFor(startChapter(97, 0, 1))).toBe('GHOST');
  });
});

// ── The real chapters ────────────────────────────────────────────────────

const seedFor = (i: number) => (i === 0 ? undefined : i);
const run = (n: number, i: number, cmds: (string | { solve: string })[]) => {
  const s = startChapter(n, 0, seedFor(i));
  const lines: [string, string][] = [];
  for (const c of cmds) for (const l of typeof c === 'string' ? step(s, c, 1000) : solvePuzzle(s, c.solve, 1000)) lines.push([l.kind, l.text]);
  return { s, lines };
};

describe('chapters 1 and 2 have real layouts', () => {
  for (const data of CHAPTERS) {
    const n = data.chapter as number;
    const layouts = allVariants(data);

    describe(`chapter ${n}`, () => {
      it('has at least three layouts, A first', () => {
        expect(layouts.length).toBeGreaterThanOrEqual(3);
        expect(layoutsOf(n).map((c) => c.variant.name)).toEqual(['A', 'B', 'C', 'D'].slice(0, layouts.length));
      });

      it('changes where an item is found and at least one code or answer', () => {
        const codes = layouts.map((l) => JSON.stringify([l.puzzles]) + JSON.stringify(l.rooms));
        expect(new Set(codes).size).toBe(layouts.length);
        const flags = layouts.map((l) => (l.start.flags ?? []).filter((f: string) => !data.start.flags?.includes(f)));
        expect(flags[0]).toEqual([]); // layout A switches nothing on
        expect(flags.slice(1).every((f) => f.length > 0)).toBe(true);
        const v = data.variants as Record<string, { values: Record<string, unknown> }>;
        const code = Object.keys(v.A.values).find((k) => /code/.test(k))!;
        expect(new Set(Object.values(v).map((l) => l.values[code])).size).toBe(layouts.length);
      });

      it('plays layout A with no seed, seed 0 or a seed that picks A exactly as before', () => {
        const sol = layouts[0].solution as (string | { solve: string })[];
        const plain = run(n, 0, sol);
        expect(plain.s.mode).toBe('won');
        expect('seed' in plain.s).toBe(false);
        for (const seed of [0, layouts.length, 2 * layouts.length]) {
          const s = startChapter(n, 0, seed);
          expect(layoutOf(s)).toBe('A');
          const lines: [string, string][] = [];
          for (const c of sol) for (const l of typeof c === 'string' ? step(s, c, 1000) : solvePuzzle(s, c.solve, 1000)) lines.push([l.kind, l.text]);
          if (seed === 0) {
            // The game prints one extra line for a seeded run (the layout), and nothing else differs.
            expect(lines.filter(([, t]) => !t.startsWith('LAYOUT'))).toEqual(plain.lines.filter(([, t]) => !t.startsWith('LAYOUT')));
          }
          expect(s.mode).toBe('won');
        }
      });

      layouts.forEach((layout, i) => {
        it(`can be finished in layout ${variantLetter(i)}, and the clues in it name its own answers`, () => {
          const { s, lines } = run(n, i, layout.solution);
          expect(s.mode).toBe('won');
          expect(layoutOf(s)).toBe(variantLetter(i));
          expect(lines.some(([, t]) => /\{[a-z_0-9]+\}/.test(t)), 'a {placeholder} was shown to the player').toBe(false);
        });

        it(`never shows another layout's code in layout ${variantLetter(i)}`, () => {
          const ch = getChapter(n, i)!;
          const text = JSON.stringify([ch.hints, ch.rooms, ch.snippets, ch.puzzles]);
          const v = data.variants as Record<string, { values: Record<string, unknown> }>;
          for (const [name, other] of Object.entries(v)) {
            if (name === variantLetter(i)) continue;
            for (const [key, val] of Object.entries(other.values)) {
              if (typeof val !== 'string' || !/code/.test(key) || val.length < 3) continue;
              if (Object.values(v[variantLetter(i)].values).includes(val)) continue;
              expect(text.includes(val), `layout ${variantLetter(i)} mentions ${key} of layout ${name}`).toBe(false);
            }
          }
        });
      });
    });
  }

  it('ships without a walkthrough: the released data loses every solution and the values only they used, and still checks out', () => {
    for (const data of CHAPTERS) {
      const release = structuredClone(data);
      stripSolutions(release);
      expect(release.solution).toBeUndefined();
      // A glyph's steps are answers too: its mark, letter and found lines ship, the steps and where they go do not.
      if (data.glyph) {
        expect(release.glyph).toEqual({ mark: data.glyph.mark, letter: data.glyph.letter, found: data.glyph.found });
        expect(JSON.stringify(release)).not.toContain(JSON.stringify(data.glyph.steps));
      }
      expect(JSON.stringify(release)).not.toMatch(/fetch_|route_cmds|beam_waits/);
      expect(validateChapter(release, 'release.yaml')).toEqual([]);
      expect(allVariants(release)).toHaveLength(allVariants(data).length);
    }
  });

  it('asks the chapter 1 quiz in a fixed order in every layout, so its last hint (screws, clock, arrows) matches', () => {
    const asked = (seed: number) => {
      const s = startChapter(1, 0, seed);
      const out: string[] = [];
      for (const c of ['x', 'search', 'light match']) step(s, c, 1000);
      s.room = 'control_desk';
      out.push(...step(s, 'use computer', 1000).map((l) => l.text));
      return out.filter((t) => /^Q\d\/3/.test(t));
    };
    const orders = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const q = asked(seed);
      expect(q).toHaveLength(1);
      expect(q[0]).toMatch(/^Q1\/3/);
      orders.add(q[0]);
    }
    expect(asked(2)).toEqual(asked(2));
    expect(orders.size).toBe(1);
    // Classic runs ask them as written.
    expect(asked(0)[0]).toMatch(/SCREWS/);
  });
});

// ── Chapter 2 carries chapter 1's layout on ─────────────────────────────

describe('chapter 2 follows chapter 1\'s layout', () => {
  const v = (n: number) => CHAPTERS.find((c) => c.chapter === n)!.variants as Record<string, { values: Record<string, unknown> }>;
  const CARRIED = ['screws', 'clock_hour', 'code'];

  it('has, for each layout, the same carried-over facts as chapter 1\'s same layout', () => {
    const one = v(1), two = v(2);
    expect(Object.keys(two)).toEqual(Object.keys(one));
    for (const letter of Object.keys(one)) {
      for (const k of CARRIED) expect(two[letter].values[k], `${k} in layout ${letter}`).toBe(one[letter].values[k]);
    }
  });

  it('shows those facts in the carried-over rooms (clock, override digits, keypad hint) in every layout', () => {
    const one = v(1);
    Object.keys(one).forEach((letter, i) => {
      const ch = getChapter(2, i)!;
      expect(ch.variant.name).toBe(letter);
      const { screws, clock_hour, code } = one[letter].values as Record<string, string>;
      const text = JSON.stringify([ch.rooms, ch.snippets, ch.hints]);
      expect(text).toContain(`frozen at ${clock_hour}:15`);
      expect(text).toContain(`OVERRIDE DIGITS:  ${screws} - ${clock_hour} - 6`);
      expect(text).toContain(`ENTER ${code}`);
    });
  });

  it('continues with the same layout letter, a fresh seed, and CLASSIC stays CLASSIC', () => {
    for (const seed of [1, 2, 3, 4, 5, 999_999_997, 1_234_567_890]) {
      for (const rand of [0, 0.25, 0.5, 0.999999]) {
        const next = continuationSeed({ chapter: 1, seed }, 2, rand);
        expect(next).toBeGreaterThan(0);
        expect(Number.isInteger(next)).toBe(true);
        expect(next % 3).toBe(seed % 3);
        expect(layoutOf({ chapter: 2, seed: next })).toBe(layoutOf({ chapter: 1, seed }));
      }
    }
    expect(continuationSeed({ chapter: 1, seed: 7 }, 2, 0.1)).not.toBe(continuationSeed({ chapter: 1, seed: 7 }, 2, 0.9));
    expect(continuationSeed({ chapter: 1, seed: 0 }, 2, 0.5)).toBe(0);
    expect(continuationSeed({ chapter: 1 }, 2, 0.5)).toBe(0); // an old save
    expect(layoutOf({ chapter: 2, seed: continuationSeed({ chapter: 1, seed: 0 }, 2, 0.5) })).toBe('A');
  });
});

// ── Golden walkthroughs of the new layouts ───────────────────────────────
// Recorded from this engine (layout A's are the older tests/golden/*.json files). Regenerate on purpose with
//   GOLDEN=overwrite npx vitest run tests/variants.test.ts
// and read the diff: it must only ever change when a layout was changed on purpose.

const GOLDEN_DIR = path.join(__dirname, 'golden', 'variants');
const MODE = process.env.GOLDEN ?? '';
const hinted = (cmds: Cmd[]): Cmd[] => cmds.flatMap((c) => ['hint', 'hint', c]);

describe('golden: the other layouts play exactly as recorded', () => {
  for (const data of CHAPTERS) {
    const n = data.chapter as number;
    allVariants(data).forEach((layout, i) => {
      if (i === 0) return;
      const name = `ch${n}-${variantLetter(i)}`;
      it(`${name} (seed ${i}) plays exactly as recorded`, () => {
        const t = transcript(startChapter(n, 0, i), hinted(layout.solution as Cmd[]));
        const file = path.join(GOLDEN_DIR, `${name}.json`);
        if ((MODE === 'generate' && !fs.existsSync(file)) || MODE === 'overwrite') {
          fs.mkdirSync(GOLDEN_DIR, { recursive: true });
          fs.writeFileSync(file, format(t));
        }
        expect(fs.existsSync(file), `missing ${name}.json: run GOLDEN=generate npx vitest run tests/variants.test.ts`).toBe(true);
        const want = JSON.parse(fs.readFileSync(file, 'utf8')) as Transcript;
        expect(t.init).toEqual(want.init);
        expect(t.steps.length).toBe(want.steps.length);
        for (let k = 0; k < want.steps.length; k++) {
          if (JSON.stringify(t.steps[k]) !== JSON.stringify(want.steps[k])) expect(t.steps[k], `${name}: step ${k} "${want.steps[k].c}"`).toEqual(want.steps[k]);
        }
        expect(t.final).toEqual(want.final);
        expect(t.final.state.mode).toBe('won');
      });
    });
  }
});
