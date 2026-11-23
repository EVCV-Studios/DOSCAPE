// What the golden tests play: scripted runs, plus "sweeps" that throw a long
// list of commands at many prepared game states.
//
// IMPORTANT: this file only describes input. The expected output lives in
// tests/golden/*.json, which was recorded from the original hand-written
// engine. Do not regenerate those files after the engine refactor.

import { newState, type State } from '../../src/engine/game';
import { startChapter } from '../../src/engine/chapters';
import type { Cmd } from './harness';

const S = (id: string): Cmd => ({ solve: id });

// ── The intended solutions (same as tests/walkthrough.test.ts) ───────────

const TO_DUCT: Cmd[] = [
  'look', 'search', 'light match', 'w', 'examine scratches', 'say footsteps', 'read note',
  'n', 'search bunk', 'e', 'examine bucket', 'n', 'use spoon on vent', 'up',
];
const TO_CONTROL: Cmd[] = [...TO_DUCT, 'n', 'e', 'e', 's', 'e', 'n'];
export const CH1_OPTIMAL: Cmd[] = [
  ...TO_CONTROL,
  'w', 'examine clock', 'use computer', '4', 'three', '6',
  'e', 'e', 'enter 4369', 'e', 'examine plate', S('slide'), 'say coin',
];
const TO_POWER: Cmd[] = [
  'down', 'e', 'open fuse box', 'n', 'take rag', 'e', 'open fuse box', 'examine wires', S('wires'),
];
const TO_YARD: Cmd[] = [
  ...TO_POWER,
  'w', 'up', 'up', 'open door', 'e', 'look out window', 'w', 'w', 'search desk', 'examine painting',
  'enter 135', 'enter 915', 'e', 'n',
];
export const CH2_OPTIMAL: Cmd[] = [...TO_YARD, 'wait', 'n', 'n', 'n', 'unlock gate'];

/** Ask for hints five times before every command: every stage, until it runs out. */
const withHints = (cmds: Cmd[]): Cmd[] => cmds.flatMap((c) => ['hint', 'hint', 'hint', 'hint', 'hint', c]);

export const CH1_HINTS = withHints(CH1_OPTIMAL);
// Chapter 2 again, but with a detour into the yard before the key (stage yard-nokey).
export const CH2_HINTS = withHints([
  ...TO_POWER,
  'w', 'up', 'up', 'open door', 'n', 'look', 'wait', 'hint', 's', 'look',
  'w', 'w', 'search desk', 'examine painting', 'enter 135', 'enter 915', 'e', 'n',
  'wait', 'n', 'n', 'n', 'unlock gate',
]);

// ── Every object word in the game, tried in every spot ───────────────────

export const WORDS = [
  'match', 'matches', 'matchbook', 'matchbox', 'spoon', 'teaspoon', 'note', 'paper', 'slip', 'rag', 'cloth', 'key', 'tag',
  'door', 'steel door', 'candle', 'ledge',
  'bunk', 'bed', 'mattress', 'pillow', 'vent', 'grille', 'grill', 'screws', 'screw', 'duct', 'opening', 'above', 'wall', 'something', 'up',
  'bucket', 'bottom', 'pail',
  'scratches', 'scratch', 'marks', 'riddle', 'tally', 'writing', 'gap', 'hole', 'brick',
  'equipment', 'monitors', 'dust',
  'clock', 'desk', 'drawer', 'drawers', 'computer', 'terminal', 'screen', 'pc', 'machine', 'monitor', 'keyboard',
  'keypad', 'pad', 'buttons', 'panel', 'blast door',
  'plate', 'picture', 'tiles', 'tile', 'puzzle', 'brass', 'stairs', 'speaker',
  'bulb', 'light', 'steps', 'button', 'lock', 'release', 'glass', 'window', 'frosted', 'office',
  'pipes', 'pipe',
  'hook', 'furnace', 'fire',
  'cable', 'box', 'fuse', 'fusebox', 'cover', 'wires', 'wiring', 'wire', 'ticking', 'relay',
  'lamp', 'carpet', 'bar', 'exit',
  'sticky', 'painting', 'frame', 'lighthouse', 'safe', 'lamps', 'dial',
  'yard', 'outside', 'searchlight', 'beam', 'fence', 'tower', 'bars',
  'inside', 'crates', 'crate', 'boxes', 'truck', 'van', 'cab', 'gate', 'padlock', 'chain',
  'north', 'south', 'east', 'west', 'down', 'back',
  'banana', 'steel', 'blast',
];

/** Verbs the rooms react to (the parser maps synonyms before the rooms see them). */
const VERBS = ['examine', 'search', 'take', 'open', 'use', 'go', 'answer', 'enter', 'light', 'look', 'wait', 'push', 'unlock'];

const TOOLS = ['spoon', 'rag', 'key', 'matches', 'note', 'finger', 'teaspoon'];
const TARGETS = [
  'vent', 'screws', 'grille', 'fuse', 'box', 'cover', 'wires', 'panel', 'gate', 'padlock', 'lock', 'door', 'safe', 'painting', 'desk',
  'computer', 'keypad', 'plate', 'bunk', 'pillow', 'wall', 'brick', 'furnace', 'hook', 'crates', 'truck', 'lamp', 'stairs', 'window', 'banana',
];

const CODES = [
  '4369', '6539', '4 3 6 9', '1234', '0', '', '915', '135', '951', '195', '159', '519', '591', '91', '9150', '1', '12', '123456', 'code',
  '9 1 5', 'abc', '4369 4369', '999', '111', '333', '555', '357', '715', '913', '579', '759', '975', '317', '937', '951x', 'is 915', 'it is 4369',
  '0000', '4368', '4370', '436', '43690', '915 ', '9-1-5',
];
const SAYS = [
  'footsteps', 'footstep', 'steps', 'step', 'foot steps', 'footprints', 'footprint', 'foot prints', 'coin', 'coins', 'penny', 'quarter',
  'dime', 'nickel', 'pound', 'cent', 'banana', '', 'is footsteps', 'it is coin', 'the coin', 'a coin please', 'sand', 'snow', 'head', 'tail',
];
const GLOBALS = [
  'help', '?', 'commands', 'hint', 'clue', 'inventory', 'i', 'inv', 'quit', 'exit', 'xyzzy', 'plugh', 'dir', 'ls', 'wait', 'z', 'look', 'l',
  'look around', 'restart', 'restart no', 'restart yes', 'sound', 'sound off', 'sound on', 'cls', 'credits', 'version', 'x', 'examine', 'take',
  'dance', 'jump', 'kick door', 'close door', 'open', 'use', 'search', 'feel around', 'search floor', 'turn on computer', 'log on', 'pick up spoon',
  'n', 's', 'e', 'w', 'u', 'd', 'out', 'back', 'north', 'south', 'east', 'west', 'up', 'down', 'go', 'go into door', 'climb into vent',
  'look at wall', 'look under pillow', 'look in bucket', 'get rag', 'grab key', 'read note', 'inspect clock', 'move wall', 'walk north', 'crawl east',
  'type in 915', 'press 4369', 'dial 4369', 'punch in 135', 'speak coin', 'shout footsteps', 'yell', 'whisper steps', 'guess coin', 'solve it',
];

export const SWEEP_CMDS: string[] = [
  ...VERBS.flatMap((v) => ['', ...WORDS].map((w) => `${v} ${w}`.trim())),
  ...TOOLS.flatMap((a) => TARGETS.flatMap((b) => [`use ${a} on ${b}`, `open ${b} with ${a}`, `take ${b} with ${a}`, `examine ${b} with ${a}`])),
  ...CODES.map((c) => `enter ${c}`.trimEnd()),
  ...SAYS.map((c) => `say ${c}`.trimEnd()),
  ...GLOBALS,
];

/** Typed while a quiz is running. */
export const QUIZ_CMDS: string[] = [
  '4', 'four', '3', 'three', '6', 'six', '7', '', ' ', 'quit', 'exit', 'logoff', 'log off', 'bye', 'leave', 'QUIT', 'Quit.', 'hint', 'help', 'look',
  'the answer is 4', '4 screws', 'there are four', 'foo 3 bar', 'x4', 'six arrows', '4.', '"four"', 'FOUR', '44', '3:15', '3 o clock', 'restart',
  'restart yes', 'sound off', 'xyzzy', 'inventory', 'dir', 'wait', 'north', 'examine computer', 'enter 4369', 'say coin', 'cls', 'credits',
];

// ── Prepared game states ─────────────────────────────────────────────────

interface Extra {
  flags?: string[];
  inv?: string[];
  mazeStep?: number;
  quiz?: number; // a quiz is running, at this question
  quizDone?: boolean;
  beam?: number;
  won?: boolean;
}

function fx(chapter: number, room: string, e: Extra = {}): State {
  const s = chapter === 1 ? newState(0) : startChapter(chapter, 0);
  s.room = room as never;
  for (const f of e.flags ?? []) s.flags[f] = true;
  s.inv = [...(e.inv ?? [])];
  s.moves = 3;
  if (e.mazeStep !== undefined) s.mazeStep = e.mazeStep;
  if (e.quiz !== undefined) { s.quizIndex = e.quiz; s.mode = 'quiz'; }
  if (e.quizDone) s.quizIndex = 3;
  if (e.beam !== undefined) s.beam = e.beam;
  if (e.won) { s.mode = 'won'; s.finishedAt = 1000; }
  return s;
}

const LIT = ['lit'];
const SEEN_WALL = [...LIT, 'seenWall'];
const BRICK = [...SEEN_WALL, 'brick'];
const SPOON = [...BRICK, 'spoonTaken'];
const VENT = [...SPOON, 'ventOpen'];
const DESK = [...VENT, 'seenDesk'];
const QUIZ_DONE = [...DESK, 'quizDone'];
const DOOR = [...QUIZ_DONE, 'doorOpen'];
const PLATE = [...DOOR, 'plateSolved'];
const ITEMS1 = ['matches', 'note', 'spoon'];

export const FIXTURES_CH1: Record<string, State> = {
  dark_nomatch: fx(1, 'cell'),
  dark_match: fx(1, 'cell', { inv: ['matches'] }),
  cell_lit: fx(1, 'cell', { flags: LIT, inv: ['matches'] }),
  cell_late: fx(1, 'cell', { flags: VENT, inv: ITEMS1 }),
  bunk_a: fx(1, 'cell_bunk', { flags: LIT, inv: ['matches'] }),
  bunk_b: fx(1, 'cell_bunk', { flags: SPOON, inv: ITEMS1 }),
  bunk_c: fx(1, 'cell_bunk', { flags: VENT, inv: ITEMS1 }),
  bunk_d: fx(1, 'cell_bunk', { flags: BRICK, inv: ['matches', 'note'] }),
  corner: fx(1, 'cell_corner', { flags: LIT, inv: ['matches'] }),
  wall_a: fx(1, 'cell_wall', { flags: SEEN_WALL, inv: ['matches'] }),
  wall_b: fx(1, 'cell_wall', { flags: BRICK, inv: ['matches', 'note'] }),
  duct_0: fx(1, 'duct', { flags: VENT, inv: ITEMS1, mazeStep: 0 }),
  duct_3: fx(1, 'duct', { flags: VENT, inv: ITEMS1, mazeStep: 3 }),
  duct_5: fx(1, 'duct', { flags: VENT, inv: ITEMS1, mazeStep: 5 }),
  control: fx(1, 'control', { flags: VENT, inv: ITEMS1, mazeStep: 6 }),
  desk_a: fx(1, 'control_desk', { flags: DESK, inv: ITEMS1, mazeStep: 6 }),
  desk_done: fx(1, 'control_desk', { flags: QUIZ_DONE, inv: ITEMS1, mazeStep: 6, quizDone: true }),
  quiz_0: fx(1, 'control_desk', { flags: DESK, inv: ITEMS1, mazeStep: 6, quiz: 0 }),
  quiz_1: fx(1, 'control_desk', { flags: DESK, inv: ITEMS1, mazeStep: 6, quiz: 1 }),
  quiz_2: fx(1, 'control_desk', { flags: DESK, inv: ITEMS1, mazeStep: 6, quiz: 2 }),
  door_a: fx(1, 'control_door', { flags: QUIZ_DONE, inv: ITEMS1, mazeStep: 6 }),
  door_b: fx(1, 'control_door', { flags: DOOR, inv: ITEMS1, mazeStep: 6 }),
  corridor_a: fx(1, 'corridor', { flags: DOOR, inv: ITEMS1, mazeStep: 6 }),
  corridor_b: fx(1, 'corridor', { flags: PLATE, inv: ITEMS1, mazeStep: 6 }),
  won: fx(1, 'corridor', { flags: [...PLATE, 'exitOpen'], inv: ITEMS1, mazeStep: 6, won: true }),
};

// Chapter 2 starts with these chapter 1 flags already set (see startChapter).
const POWER = ['seenFuse', 'ragTaken', 'fuseOpen', 'powerOn'];
const OFFICE = [...POWER, 'officeSeen'];
const SAFE = [...OFFICE, 'safeSeen'];
const OPEN_SAFE = [...SAFE, 'safeOpen'];
const NO_KEY = ['rag'];
const WITH_KEY = ['rag', 'key'];

export const FIXTURES_CH2: Record<string, State> = {
  stairs: fx(2, 'stairs'),
  top_a: fx(2, 'stairs_top'),
  top_b: fx(2, 'stairs_top', { flags: POWER, inv: NO_KEY }),
  top_c: fx(2, 'stairs_top', { flags: OFFICE, inv: NO_KEY }),
  boiler: fx(2, 'boiler'),
  furnace_a: fx(2, 'boiler_furnace'),
  furnace_b: fx(2, 'boiler_furnace', { flags: ['ragTaken'], inv: NO_KEY }),
  fuse_a: fx(2, 'boiler_fuse', { flags: ['seenFuse'] }),
  fuse_b: fx(2, 'boiler_fuse', { flags: ['seenFuse', 'ragTaken'], inv: NO_KEY }),
  fuse_c: fx(2, 'boiler_fuse', { flags: ['seenFuse', 'ragTaken', 'fuseOpen'], inv: NO_KEY }),
  fuse_d: fx(2, 'boiler_fuse', { flags: POWER, inv: NO_KEY }),
  corridor: fx(2, 'corridor'),
  control_door: fx(2, 'control_door'),
  control: fx(2, 'control'),
  desk_old: fx(2, 'control_desk'),
  office_a: fx(2, 'office', { flags: OFFICE, inv: NO_KEY }),
  office_b: fx(2, 'office', { flags: OPEN_SAFE, inv: WITH_KEY }),
  desk_a: fx(2, 'office_desk', { flags: OFFICE, inv: NO_KEY }),
  desk_b: fx(2, 'office_desk', { flags: SAFE, inv: NO_KEY }),
  desk_c: fx(2, 'office_desk', { flags: OPEN_SAFE, inv: WITH_KEY }),
  window: fx(2, 'office_window', { flags: OFFICE, inv: NO_KEY }),
  ...Object.fromEntries([0, 1, 2, 3, 4].flatMap((b) => [
    [`yard_door_b${b}`, fx(2, 'yard_door', { flags: OPEN_SAFE, inv: WITH_KEY, beam: b })],
    [`yard_crates_b${b}`, fx(2, 'yard_crates', { flags: OPEN_SAFE, inv: WITH_KEY, beam: b })],
    [`yard_truck_b${b}`, fx(2, 'yard_truck', { flags: OPEN_SAFE, inv: WITH_KEY, beam: b })],
    [`yard_gate_b${b}`, fx(2, 'yard_gate', { flags: OPEN_SAFE, inv: WITH_KEY, beam: b })],
  ])),
  yard_door_nokey: fx(2, 'yard_door', { flags: OFFICE, inv: NO_KEY, beam: 4 }),
  yard_gate_nokey: fx(2, 'yard_gate', { flags: OFFICE, inv: NO_KEY, beam: 4 }),
  yard_gate_nokey_b1: fx(2, 'yard_gate', { flags: OFFICE, inv: NO_KEY, beam: 1 }),
  won: fx(2, 'yard_gate', { flags: OPEN_SAFE, inv: WITH_KEY, beam: 4, won: true }),
};

// ── Saves written by the OLD engine (typed out by hand, not made by code) ─
// The new engine must pick up each of these and carry on exactly the same.

export function oldSave(over: Partial<State> & Record<string, unknown>): State {
  return {
    v: 1, room: 'cell', inv: [], flags: {}, mode: 'play', mazeStep: 0, quizIndex: 0,
    moves: 12, hints: 1, hintLevel: {}, startedAt: 500, finishedAt: 0, sound: true, beam: 0, chapter: 1,
    ...over,
  } as State;
}

export const RESTORED: Record<string, { state: State; cmds: Cmd[] }> = {
  // In the duct after n, e, e: the next right turn is south.
  duct_step3: {
    state: oldSave({ room: 'duct', mazeStep: 3, inv: ['matches', 'note', 'spoon'], hintLevel: { maze: 1 }, hints: 2, flags: { lit: true, seenWall: true, brick: true, spoonTaken: true, ventOpen: true } }),
    cmds: [{ intro: true }, 'look', 'hint', 'e', 'look', 'n', 'e', 'e', 's', 'e', 'n', 'look', 'w', 'examine computer'],
  },
  // Mid-quiz: question 1 of 3 is already answered.
  quiz_1: {
    state: oldSave({ room: 'control_desk', mode: 'quiz', quizIndex: 1, inv: ['matches', 'note', 'spoon'], mazeStep: 6, flags: { lit: true, seenWall: true, brick: true, spoonTaken: true, ventOpen: true, seenDesk: true } }),
    cmds: [{ intro: true }, 'hint', 'nope', 'three', 'six', 'look', 'use computer', 'e', 'e', 'enter 4369', 'e'],
  },
  // In the yard with the searchlight on its third step (the gate).
  yard_beam2: {
    state: oldSave({
      chapter: 2, room: 'yard_truck', beam: 2, moves: 40, hints: 0, inv: ['rag', 'key'],
      flags: { lit: true, brick: true, spoonTaken: true, ventOpen: true, seenWall: true, seenDesk: true, quizDone: true, doorOpen: true, plateSolved: true, exitOpen: true, seenFuse: true, ragTaken: true, fuseOpen: true, powerOn: true, officeSeen: true, safeSeen: true, safeOpen: true },
    }),
    cmds: [{ intro: true }, 'look', 'n', 'look', 'unlock gate'],
  },
  // The same place one step later: the beam is about to land on the truck.
  yard_beam0: {
    state: oldSave({
      chapter: 2, room: 'yard_truck', beam: 0, moves: 41, hints: 0, inv: ['rag', 'key'],
      flags: { lit: true, brick: true, spoonTaken: true, ventOpen: true, seenWall: true, seenDesk: true, quizDone: true, doorOpen: true, plateSolved: true, exitOpen: true, seenFuse: true, ragTaken: true, fuseOpen: true, powerOn: true, officeSeen: true, safeSeen: true, safeOpen: true },
    }),
    cmds: [{ intro: true }, 'look', 'look', 'look', 'look', 'n'],
  },
  // A very old save: no chapter and no beam fields at all.
  no_chapter: {
    state: (() => {
      const s = oldSave({ room: 'cell_wall', inv: ['matches'], flags: { lit: true, seenWall: true }, moves: 5 });
      delete (s as { chapter?: number }).chapter;
      delete (s as { beam?: number }).beam;
      return s;
    })(),
    cmds: [{ intro: true }, 'look', 'say footsteps', 'n', 'search bunk', 'status'],
  },
  // Chapter 2 with the power still off, holding the rag, wires puzzle open.
  fuse_open: {
    state: oldSave({ chapter: 2, room: 'boiler_fuse', moves: 9, inv: ['rag'], hintLevel: { 'fuse-hot': 2, wires: 1 }, hints: 3, flags: { lit: true, brick: true, spoonTaken: true, ventOpen: true, seenWall: true, seenDesk: true, quizDone: true, doorOpen: true, plateSolved: true, exitOpen: true, seenFuse: true, ragTaken: true, fuseOpen: true } }),
    cmds: [{ intro: true }, 'look', 'examine wires', 'hint', S('wires'), 'look', 'w', 'up', 'up', 'open door'],
  },
};
