// The chapter registry: chapters that arrive later (a downloaded disk) go
// through registerChapter, and the engine must play them with no changes.
// This file registers extra chapters, so it lives apart from the others.

import { describe, it, expect } from 'vitest';
import { registerChapter, startChapter, getChapter, CHAPTER_META, LAST_CHAPTER } from '../src/engine/chapters';
import { ChapterError } from '../src/engine/validate';
import { allVariants } from '../src/engine/variants';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const CH20 = Object.values(import.meta.glob('/chapters/ch20.yaml', { eager: true, import: 'default' }))[0] as Record<string, any>;
import { step, intro, statusFor, promptFor, solvePuzzle, puzzleConfig, newState, type State } from '../src/engine/game';

const text = (lines: { text: string }[]) => lines.map((l) => l.text).join('\n');
const play = (s: State, cmds: string[]) => cmds.map((c) => text(step(s, c, 1000)));

/** A made-up chapter 21 (the first of a later disk), as it would arrive: plain JSON. Different rooms, items, flags and ids from chapters 1 and 2. */
const chapter3 = () => JSON.parse(JSON.stringify({
  chapter: 21, title: 'THE LIBRARY', blurb: 'Quiet, please.', par: 12,
  start: { room: 'lobby', flags: ['badge'], inv: ['torch'] },
  intro: ['The doors lock behind you.', 'Dust hangs in the torchlight.'],
  items: {
    torch: { name: 'a torch', aliases: ['torch', 'flashlight'], desc: 'A heavy torch.' },
    book: { name: 'a red book', aliases: ['book', 'red book'], desc: ['A red book.', 'Page 7 is folded down.'] },
  },
  words: { shelf: ['shelf', 'shelves', 'bookcase'] },
  extra_verbs: ['kick', 'push', 'win'],
  snippets: { shout: [{ alert: ' SHHH! ' }, { gap: true }, { say: 'Echoes: {obj}.' }] },
  rulesets: { dusty: { if: '!cleaned', rules: [{ verbs: ['search'], say: 'Dust everywhere.' }] } },
  puzzles: {
    stacks: {
      type: 'maze', route: ['east', 'east', 'north'], junctions: ['Rows of shelves.', 'More shelves.'],
      step: 'You go {dir}.', lost: ['You wander {dir} and end up where you began.'],
      done: [{ say: 'You find the reading room.' }, { go: 'reading' }],
    },
    catalog: {
      type: 'terminal-quiz', status: 'CATALOG', prompt: 'CAT>',
      start: [{ sys: 'CATALOG ONLINE' }, { gap: true }], questions: [{ q: 'WHAT YEAR?', a: ['1999', 'nineteen'] }],
      quit: ['quit'], logoff: 'BYE.', correct: 'OK.', denied: 'NO.',
      done: [{ set: 'catalogued' }, { mode: 'play' }, { sys: 'DONE.' }],
    },
    vault: {
      type: 'lamps', code: '24', bad_length: 'Two digits.',
      right: [{ set: 'open' }, { say: 'Open.' }], wrong: [{ say: 'Shut.' }],
    },
    guard: {
      type: 'patrol', cycle: ['left', 'right'], start: 1, says: { left: 'Guard left.', right: 'Guard right.' },
      area: ['reading', 'annex'], watch: { annex: 'left' }, spotted: [{ say: 'Caught!' }, { move: 'reading' }],
    },
    jig: {
      type: 'slide', title: ' JIGSAW ', tile_w: 2, tile_h: 1, art: ['aabbcc', 'ddeeff', 'gghhii'], done_text: 'DONE.',
      step_back: 'jigsaw', if: 'room:reading & !jigged', onSolved: [{ set: 'jigged' }, { say: 'The jigsaw is whole.' }],
    },
  },
  rooms: {
    lobby: {
      area: 'LOBBY', include: ['dusty'], onEnter: [{ set: 'visited' }],
      look: [{ title: 'Lobby' }, { say: 'A quiet lobby.' }, { if: 'cleaned', say: 'It is spotless.' }],
      rules: [
        { verbs: ['take'], nouns: ['book'], do: [{ give: 'book' }, { say: 'You take the book.' }] },
        { verbs: ['use'], either: [['$shelf'], ['book']], if: 'has:book', do: [{ set: 'cleaned' }, { say: 'You dust the shelf with the book.' }] },
        { verbs: ['answer'], answers: ['shh', 'quiet'], run: 'shout' },
        { verbs: ['answer'], say: '"{obj}", you whisper.' },
        { verbs: ['enter'], digits: 3, alert: 'Bad: {digits|1}' },
        { verbs: ['enter'], noObj: true, say: 'Enter what?' },
        { verbs: ['kick'], do: [{ clear: 'badge' }, { say: 'Badge gone.' }] },
        { verbs: ['light'], nouns: ['torch'], do: [{ drop: 'torch' }, { say: 'The torch gutters out and is gone.' }] },
        { verbs: ['push'], with: ['book'], say: 'You push it with the book.' },
        { verbs: ['go'], dir: ['up'], go: 'annex' },
      ],
      exits: { east: 'stacks', west: { to: 'reading', if: 'catalogued', else: 'The catalogue has not let you through.' } },
      blocked: 'Shelves.',
    },
    stacks: { area: 'STACKS', onEnter: [{ reset: 'stacks' }], look: [{ title: 'Stacks' }, { show: 'stacks' }],
      rules: [{ dir: ['north', 'east', 'south', 'west'], puzzle: 'stacks' }, { dir: ['back'], if: 'maze:0', go: 'lobby' }, { say: 'No room.' }] },
    reading: {
      area: 'READING ROOM', onEnter: [{ reset: 'guard' }],
      look: [{ title: 'Reading room' }, { say: 'Desks and lamps.' }],
      rules: [
        { nouns: ['catalog', 'computer'], puzzle: 'catalog' },
        { nouns: ['vault'], verbs: ['enter'], puzzle: 'vault' },
        { nouns: ['jigsaw'], puzzle: 'jig' },
        { verbs: ['win'], do: [{ mode: 'won' }] },
      ],
      exits: { up: 'annex', down: 'lobby' },
    },
    annex: { area: 'ANNEX', look: [{ title: 'Annex' }, { say: 'A cold annex.' }], exits: { down: 'reading' }, rules: [{ nouns: ['crate'], say: 'Empty.' }] },
  },
  hints: [
    { id: 'maze', if: 'room:stacks', lines: ['Go east, east, north.'] },
    { id: 'catalog', if: '!catalogued & room:reading', lines: ['Use the catalog.'] },
    { id: 'lobby', lines: ['Look around the lobby.', 'Try the shelf.'] },
  ],
  solution: ['east', 'east', 'east', 'north', 'use catalog', '1999', 'win'],
}));

describe('adding a chapter that arrives later', () => {
  it('registers valid JSON and the menus see it', () => {
    expect(LAST_CHAPTER).toBe(20);
    const ch = registerChapter(chapter3(), { source: 'disk3/ch21.json' });
    expect(ch.n).toBe(21);
    expect(LAST_CHAPTER).toBe(21);
    expect(CHAPTER_META.map((c) => c.n)).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
    expect(CHAPTER_META[20]).toEqual({ n: 21, title: 'THE LIBRARY', blurb: 'Quiet, please.', par: 12 });
    expect(getChapter(21)?.title).toBe('THE LIBRARY');
  });

  it('starts with the chapter\'s own room, flags and items', () => {
    const s = startChapter(21, 5);
    expect(s).toMatchObject({ room: 'lobby', inv: ['torch'], flags: { badge: true }, chapter: 21, startedAt: 5, mode: 'play', beam: 0 });
    const lines = text(intro(s));
    expect(lines).toContain('CHAPTER 21: THE LIBRARY');
    expect(lines).toContain('The doors lock behind you.');
    expect(lines).toContain('Lobby');
  });

  it('plays it with the generic rules', () => {
    const s = startChapter(21, 0);
    // a ruleset that is on until a flag is set
    expect(text(step(s, 'search'))).toBe('Dust everywhere.');
    // examining something you carry
    expect(text(step(s, 'x flashlight'))).toBe('A heavy torch.');
    expect(text(step(s, 'inventory'))).toContain('a torch');
    // taking, a description given as a list of lines
    expect(text(step(s, 'take red book'))).toBe('You take the book.');
    expect(text(step(s, 'x book'))).toBe('A red book.\nPage 7 is folded down.');
    // answers, placeholders, snippets and blank lines
    expect(text(step(s, 'say shh'))).toBe(' SHHH! \n\nEchoes: shh.');
    expect(text(step(s, 'say loudly'))).toBe('"loudly", you whisper.');
    // digit counts, no object, kinds of line
    expect(step(s, 'enter 1 2 3').map((l) => [l.kind, l.text])).toEqual([['alert', 'Bad: 1 2 3']]);
    expect(text(step(s, 'enter'))).toBe('Enter what?');
    // a second noun with "on" / "with"
    expect(text(step(s, 'push crate with book'))).toBe('You push it with the book.');
    // clearing a flag, dropping an item
    expect(s.flags.badge).toBe(true);
    expect(text(step(s, 'kick the wall'))).toBe('Badge gone.');
    expect(s.flags.badge).toBeUndefined();
    expect(text(step(s, 'light torch'))).toBe('The torch gutters out and is gone.');
    expect(s.inv).toEqual(['book']);
    // either: one word from each group, in either order
    expect(text(step(s, 'use shelf with book'))).toBe('You dust the shelf with the book.');
    expect(s.flags.cleaned).toBe(true);
    expect(text(step(s, 'search'))).not.toBe('Dust everywhere.'); // the ruleset has switched itself off
    expect(text(step(s, 'look'))).toContain('It is spotless.');
    // onEnter runs when you walk in, and an exit can be blocked by a condition
    expect(s.flags.visited).toBeUndefined();
    step(s, 'east');
    step(s, 'back');
    expect(s.room).toBe('lobby');
    expect(s.flags.visited).toBe(true);
    expect(text(step(s, 'west'))).toBe('The catalogue has not let you through.');
    expect(text(step(s, 'north'))).toBe('Shelves.');
  });

  it('runs every puzzle type from data', () => {
    const s = startChapter(21, 0);
    // maze: wrong turn, back out at the start, then the route
    play(s, ['east']);
    expect(s.room).toBe('stacks');
    expect(text(step(s, 'north'))).toContain('You wander north and end up where you began.');
    expect(s.mazeStep).toBe(0);
    play(s, ['east', 'east']);
    expect(s.mazeStep).toBe(2);
    expect(text(step(s, 'north'))).toContain('You find the reading room.');
    expect(s.room).toBe('reading');
    expect(s.beam).toBe(1); // onEnter reset the patrol to its start
    // quiz
    expect(text(step(s, 'use catalog'))).toContain('CATALOG ONLINE');
    expect(s.mode).toBe('quiz');
    expect(promptFor(s)).toBe('CAT>');
    expect(statusFor(s)[0]).toBe('CATALOG');
    expect(text(step(s, 'nope'))).toBe('NO.');
    expect(text(step(s, 'it was nineteen ninety nine'))).toContain('DONE.');
    expect(s.flags.catalogued).toBe(true);
    // lamps
    expect(text(step(s, 'enter 4 vault'))).toContain('Two digits.'); // (the guard also moves: every command in its area ticks it)
    expect(text(step(s, 'enter 42 vault'))).toContain('Shut.');
    expect(text(step(s, 'enter 24 vault'))).toContain('Open.');
    expect(s.flags.open).toBe(true);
    // patrol: every handled command in the area moves the guard; annex is watched at "left"
    s.beam = 1;
    step(s, 'up'); // moves to the annex (beam 1 -> 0 = left): caught
    expect(s.room).toBe('reading');
    // visual puzzle: found by its id, only counts where its condition holds
    expect(puzzleConfig(s, 'jig')).toMatchObject({ type: 'slide', title: ' JIGSAW ' });
    expect(puzzleConfig(s, 'stacks')).toBeUndefined();
    expect(text(step(s, 'x jigsaw'))).toContain('\u0000PUZZLE:jig');
    expect(text(solvePuzzle(s, 'jig'))).toBe('The jigsaw is whole.');
    expect(solvePuzzle(s, 'jig')).toEqual([]);
  });

  it('ends with the chapter\'s own win screen (and chapter 20, the end of disk 2, now points to it)', () => {
    const s = startChapter(21, 0);
    const last = play(s, chapter3().solution).pop()!;
    expect(s.mode).toBe('won');
    expect(last).toContain('YOU ESCAPED');
    // Chapter 20 is no longer the last one: its win screen now offers chapter 21.
    const t = startChapter(20, 0);
    let out = '';
    for (const c of allVariants(CH20)[0].solution as (string | { solve: string })[]) out = text(typeof c === 'string' ? step(t, c, 1000) : solvePuzzle(t, c.solve));
    expect(t.mode).toBe('won');
    expect(out).toContain('END OF DISK 2');
    expect(out).toContain('Press ENTER for CHAPTER 21: THE LIBRARY.');
  });

  it('a chapter can change its win screen', () => {
    const d = chapter3();
    d.chapter = 22;
    d.win = { title: '*** SILENCE AT LAST ***', lines: ['The doors unlock.'], area: 'THE STREET' };
    registerChapter(d);
    const s = startChapter(22, 0);
    const out = play(s, d.solution).pop()!;
    expect(out).toContain('*** SILENCE AT LAST ***\nThe doors unlock.');
    expect(statusFor(s)).toEqual(['THE STREET', `MOVES ${s.moves}`]);
  });
});

describe('a chapter that cannot be trusted', () => {
  it('is refused with a readable list of problems, and nothing changes', () => {
    const before = LAST_CHAPTER;
    const bad = chapter3();
    bad.chapter = 95;
    bad.rooms.lobby.exits.east = 'nowhere';
    bad.rooms.lobby.rules.push({ eval: 'alert(1)', say: 'x' });
    expect(() => registerChapter(bad, { source: 'disk9/ch95.json' })).toThrow(ChapterError);
    try { registerChapter(bad, { source: 'disk9/ch95.json' }); } catch (e) {
      expect((e as ChapterError).message).toContain('disk9/ch95.json: rooms.lobby.exits.east: unknown room "nowhere"');
      expect((e as ChapterError).issues.length).toBeGreaterThanOrEqual(2);
    }
    expect(LAST_CHAPTER).toBe(before);
    expect(getChapter(95)).toBeUndefined();
  });
});

describe('runs the engine has to cope with', () => {
  it('a save from a chapter that is not installed says so instead of crashing', () => {
    const s = newState(0);
    s.chapter = 77;
    expect(text(step(s, 'look'))).toBe('THIS CHAPTER IS NOT INSTALLED.');
    expect(text(intro(s))).toContain('NOT INSTALLED');
    expect(statusFor(s)[0]).toBe('?');
  });

  it('a save that points at a room the chapter does not have starts over at its first room', () => {
    const s = newState(0);
    s.room = 'a_room_that_was_removed';
    expect(statusFor(s)[0]).toBe('CELL');
    expect(text(step(s, 'look'))).toContain('pitch black');
  });

  it('typed words that match inherited object keys are just unknown words', () => {
    const s = startChapter(21, 0);
    expect(() => play(s, ['go constructor', 'go __proto__', 'go toString', 'solve hasOwnProperty'])).not.toThrow();
    expect(solvePuzzle(s, 'constructor')).toEqual([]);
  });
});
