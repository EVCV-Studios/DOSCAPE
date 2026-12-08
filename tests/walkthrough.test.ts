import { describe, it, expect } from 'vitest';
import { newState, step, solvePuzzle } from '../src/engine/game';
import { parse } from '../src/engine/parser';
import { lampFeedback } from '../src/engine/kinds/lamps';
import { wireGrid, wireLive as wireLiveOn } from '../src/engine/kinds/wires';
import { stage } from '../src/engine/game';
import { scrambled } from '../src/ui/wires';
import { startChapter, getChapter } from '../src/engine/chapters';
import type { State } from '../src/engine/game';
import { shuffled, isSolved } from '../src/ui/slide';

// The puzzle settings now live in the chapter files; these read them from there.
const puzzle = (n: number, id: string) => getChapter(n)!.puzzles[id] as unknown as Record<string, unknown>;
const SLIDE_ART = puzzle(1, 'slide').art as string[];
const SAFE_CODE = puzzle(2, 'safe').code as string;
const safeLamps = (guess: string) => lampFeedback(guess, SAFE_CODE);
const WIRES = wireGrid({ tiles: puzzle(2, 'wires').tiles as string[] });
const WIRE_TYPES = WIRES.types;
const wireLive = (rots: number[]) => wireLiveOn(WIRES, rots);
// Does the chapter have hints for the stage this state is in?
const hasHints = (s: State) => !!getChapter(s.chapter ?? 1)?.hints.some((h) => h.id === stage(s) && h.lines.length > 0);

const text = (lines: { text: string }[]) => lines.map((l) => l.text).join('\n');

function play(cmds: string[], s: State = newState(0)) {
  let last = '';
  for (const c of cmds) {
    last = text(c === '#slide' ? solvePuzzle(s, 'slide') : c === '#wires' ? solvePuzzle(s, 'wires') : step(s, c, 1000));
  }
  return { s, last };
}

const TO_DUCT = [
  'look', 'search', 'light match', 'w', 'examine scratches', 'say footsteps', 'read note',
  'n', 'search bunk', 'e', 'examine bucket', 'n', 'use spoon on vent', 'up',
];
const TO_CONTROL = [...TO_DUCT, 'n', 'e', 'e', 's', 'e', 'n'];
const CHAPTER1 = [
  ...TO_CONTROL,
  'w', 'examine clock', 'use computer', '4', 'three', '6',
  'e', 'e', 'enter 4369', 'e', 'examine plate', '#slide', 'say coin',
];
// Chapter 2 starts on the stairwell landing.
const ch2 = () => startChapter(2, 0);
const TO_POWER = [
  'down', 'e', 'open fuse box', 'n', 'take rag', 'e', 'open fuse box', 'examine wires', '#wires',
];
const TO_YARD = [
  ...TO_POWER,
  'w', 'up', 'up', 'open door', 'e', 'look out window', 'w', 'w', 'search desk', 'examine painting',
  'enter 135', 'enter 915', 'e', 'n',
];
const SOLUTION = [...TO_YARD, 'wait', 'n', 'n', 'n', 'unlock gate'];

describe('walkthrough', () => {
  it('finishes chapter 1 with the intended solution', () => {
    const { s, last } = play(CHAPTER1);
    expect(s.mode).toBe('won');
    expect(last).toContain('CHAPTER 1 COMPLETE');
    expect(last).toContain('GHOST');
  });

  it('escapes in chapter 2 with the intended solution', () => {
    const { s, last } = play(SOLUTION, ch2());
    expect(s.mode).toBe('won');
    expect(last).toContain('CHAPTER 2 COMPLETE'); // chapter 3 follows on
    expect(s.hints).toBe(0);
  });

  it('chapter 2 starts on the stairs with chapter 1 doors open', () => {
    const s = ch2();
    expect(s.room).toBe('stairs');
    expect(s.chapter).toBe(2);
    step(s, 'w');
    expect(s.room).toBe('corridor');
  });

  it('starts dark and you cannot do things before the light', () => {
    const { s, last } = play(['examine wall']);
    expect(last).toMatch(/too dark/i);
    expect(s.flags.lit).toBeFalsy();
  });

  it('the first room does not list everything in it', () => {
    const { last } = play(['search', 'light match']);
    expect(last).not.toMatch(/bucket|bunk|scratch|vent/i);
  });

  it('a wrong turn in the duct sends you back to the start of the maze', () => {
    const { s } = play([...TO_DUCT, 'n', 'e', 'w']);
    expect(s.room).toBe('duct');
    expect(s.mazeStep).toBe(0);
  });

  it('the fuse box burns without the rag', () => {
    const { s, last } = play(['down', 'e', 'open fuse box'], ch2());
    expect(last).toMatch(/scorching/i);
    expect(s.flags.fuseOpen).toBeFalsy();
  });

  it('the office door stays shut until the power is on', () => {
    const { s } = play(['up', 'open door'], ch2());
    expect(s.room).toBe('stairs_top');
    const after = play([...TO_POWER, 'w', 'up', 'up', 'open door'], ch2());
    expect(after.s.room).toBe('office');
  });

  it('the safe lamps give per-digit feedback and the code opens it', () => {
    expect(safeLamps('951')).toEqual(['■', '○', '○']);
    expect(safeLamps('137')).toEqual(['○', '·', '·']);
    const { s } = play(TO_YARD.slice(0, -2), ch2());
    expect(s.inv).toContain('key');
  });

  it('dashing into the searchlight gets you spotted and sent back', () => {
    const { s, last } = play([...TO_YARD, 'n'], ch2());
    expect(last).toMatch(/SPOTTED/);
    expect(s.room).toBe('yard_door');
  });

  it('every stage of the game has hints', () => {
    const s = newState(0);
    for (const c of CHAPTER1.slice(0, -1)) {
      expect(hasHints(s), `no hints for stage "${stage(s)}" in ${s.room}`).toBe(true);
      if (c === '#slide') solvePuzzle(s, 'slide'); else step(s, c);
    }
    const t = ch2();
    for (const c of SOLUTION) {
      const s = t;
      expect(hasHints(s), `no hints for stage "${stage(s)}" in ${s.room}`).toBe(true);
      if (c === '#slide' || c === '#wires') solvePuzzle(s, c.slice(1) as 'slide' | 'wires');
      else step(s, c);
    }
  });

  it('examining the plate asks the UI for the sliding puzzle', () => {
    const { last } = play(CHAPTER1.slice(0, CHAPTER1.indexOf('#slide')));
    expect(last).toContain('\u0000PUZZLE:slide');
  });

  it('the coin riddle only works once the picture is solved', () => {
    const s = newState(0);
    for (const c of CHAPTER1.slice(0, CHAPTER1.indexOf('#slide'))) step(s, c);
    step(s, 'say coin');
    expect(s.flags.exitOpen).toBeFalsy();
  });

  it('wrong keypad code is refused', () => {
    const { s } = play([...CHAPTER1.slice(0, CHAPTER1.indexOf('enter 4369')), 'enter 6539']);
    expect(s.flags.doorOpen).toBeFalsy();
  });

  it('wrong quiz answer keeps you on the question; quit logs off', () => {
    const { s } = play([...TO_CONTROL, 'w', 'use computer', '7', 'quit']);
    expect(s.mode).toBe('play');
    expect(s.quizIndex).toBe(0);
  });

  it('quiz answers can be found in the game', () => {
    const vent = play([...TO_DUCT.slice(0, 8), 'examine vent']).last;
    expect(vent).toMatch(/four/);
    const clock = play([...TO_CONTROL, 'w', 'examine clock']).last;
    expect(clock).toContain('3:15');
    const bucket = play(TO_DUCT.slice(0, 11)).last;
    expect(bucket.match(/[\^>v]/g)!.length).toBe(6);
  });

  it('restart needs confirmation', () => {
    const s = newState(0);
    step(s, 'search');
    step(s, 'restart');
    expect(s.inv).toContain('matches');
    step(s, 'restart yes');
    expect(s.inv).toEqual([]);
  });

  it('hints step up and are counted', () => {
    const s = newState(0);
    expect(text(step(s, 'hint'))).toContain('SEARCH');
    expect(text(step(s, 'hint'))).toContain('SEARCH FLOOR');
    expect(s.hints).toBe(2);
  });

  it('accepts natural phrasings', () => {
    const { s } = play(['feel around', 'strike a match', 'go north', 'look under the pillow', 'unscrew the vent', 'climb into the vent']);
    expect(s.room).toBe('duct');
  });
});

describe('sliding puzzle', () => {
  it('art is a clean 21 x 12 grid', () => {
    expect(SLIDE_ART).toHaveLength(12);
    for (const l of SLIDE_ART) expect([...l]).toHaveLength(21);
  });
  it('shuffles into a solvable, unsolved board', () => {
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const b = shuffled(80, rnd);
    expect(isSolved(b)).toBe(false);
    expect([...b].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('wiring puzzle', () => {
  it('the intended rotations carry power to the lock', () => {
    const rots = [2, 1, 0, 2, 0, 3, 0, 1, 0, 0, 0, 0];
    expect(wireLive(rots).solved).toBe(true);
  });
  it('scrambles into an unsolved board', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const r = scrambled(WIRES, rnd);
    expect(r).toHaveLength(WIRE_TYPES.length);
    expect(wireLive(r).solved).toBe(false);
  });
});

describe('parser', () => {
  it('splits use X on Y', () => {
    expect(parse('use the spoon on the vent')).toMatchObject({ verb: 'use', obj: 'spoon', obj2: 'vent' });
  });
  it('maps bare directions and numbers', () => {
    expect(parse('N')).toMatchObject({ verb: 'go', obj: 'north' });
    expect(parse('4369')).toMatchObject({ verb: 'enter', obj: '4369' });
  });
});
