// "Messy" runs: a player who gets everything wrong on the way to the end.
// Wrong directions, unknown verbs, every object word examined in every spot,
// wrong answers and codes, the quiz abandoned halfway, the maze reset, the
// yard searchlight, the gate without the key, hints until they run out, and
// every global command. They still finish the chapter in the end.

import type { Cmd } from './harness';
import { WORDS } from './scenarios';

const S = (id: string): Cmd => ({ solve: id });

/** Examine every object word the game knows, one after another. */
const X: Cmd[] = WORDS.map((w) => `examine ${w}`);

/** Exhaust the hints of whatever stage the player is in. */
const HINTS: Cmd[] = ['hint', 'hint', 'hint', 'hint', 'hint'];

const GLOBAL: Cmd[] = [
  'help', '?', 'xyzzy', 'plugh', 'dir', 'ls', 'sound off', 'sound on', 'sound', 'cls', 'credits', 'quit', 'exit',
  'restart', 'restart no', 'dance wildly', 'inventory', 'i', 'wait', 'z',
];

export const CH1_MESSY: Cmd[] = [
  // Dark: nothing works until you find the matches.
  '', '   ', 'look', 'examine wall', 'go north', 'n', 'e', 'w', 's', 'up', 'down', 'back', 'light', 'use', 'take lamp',
  'say hello', 'enter 4369', 'open door', 'wait',
  ...GLOBAL, S('slide'), S('wires'), S('nothing'),
  ...HINTS,
  'search', 'search', 'inventory', 'examine matches', 'examine match', 'x spoon', S('slide'),
  ...HINTS,
  'light match', 'look',
  // The cell by the door.
  ...X, ...HINTS, 'push door', 'kick door', 'open door', 'take candle', 'search door', 'search', 'go door', 'n', 'back',
  'e', 'w', 'w', 's', 'up', 'look', 'inventory', 'x matches',
  // The scratched wall: wrong answers first.
  'w', ...X.slice(0, 0), 'say', 'say water', 'say banana', 'answer 42', 'shout sand', 'examine hole', 'take brick', 'open gap', 'examine brick',
  ...HINTS, ...X, 'say footsteps', 'say footsteps', 'say anything', 'examine scratches', 'examine brick', 'take brick', 'inventory', 'x note', 'read note',
  ...HINTS, 'e', 'n', 'back',
  // The bunk: the spoon is hidden in the pillow; the vent needs it.
  ...X, 'take bunk', 'use bed', 'x pillow', 'search pillow', 'open mattress', 'examine bunk', 'inventory', 'x spoon',
  'use vent', 'take vent', 'up', 'go up', 'examine vent', 'use matches on vent', 'use note on vent', 'use rag on vent', 'take screws with matches',
  ...HINTS, 'e', 'examine bucket', 'take bucket', 'search', 'look', ...X, 'n', 'e', 's', 'search',
  'n', 'use spoon on screws', 'examine vent', 'look', ...HINTS, 'use vent',
  // The duct: wrong turns reset the maze.
  'look', 'examine', 'search', 'take x', 'wait', 'go', 'go nowhere', 'sing', 'up', 'north', 'west', 'north', 'east', 'east', 'down', 'back', 'out',
  'south', 'west', 'north', 'down', 'back', 'south', 'down', 'back', 'up',
  'look', ...HINTS, ...X,
  'north', 'east', 'east', 'south', 'east', 'north',
  // The control room.
  'look', ...X, ...HINTS, 'up', 'go vent', 'go duct', 'examine equipment', 'wait', 'e', 'back',
  'w', 'w', ...X, ...HINTS, 'examine clock', 'open desk', 'x computer', 'use computer', 'hint', '7', 'four', 'quit',
  'use computer', 'hint', 'one', '4', 'hint', 'xyz', 'banana 3 pie', 'help', 'inventory', 'look', 'wait', 'north', 'restart', 'sound off', 'sound on', 'x spoon',
  '6', 'use computer', 'look', 'examine clock', 'e',
  'e', ...X, 'examine keypad', 'use keypad', 'enter 123', 'enter 1234', 'enter', 'enter abc', 'enter 4368', 'enter 6539', 'open door', 'go door', 'go east',
  ...HINTS, 'enter 4 3 6 9', 'enter 4369', 'examine door', 'look', 'open door',
  // The corridor and the last puzzle.
  'look', ...X, ...HINTS, 'say coin', 'say', 'examine speaker', 'examine plate', S('slide'), 'west', 'e', S('slide'), 'examine plate', 'go door',
  ...HINTS, S('wires'), 'say banana', 'say', 'e', 'north', 'inventory', 'look', 'say penny',
  // After the win.
  'look', 'help', 'hint', 'restart', 'sound off', 'sound on', 'credits', 'wait', 'e', 'say coin',
  // Start over: RESTART YES goes back to the start of chapter 1.
  'restart yes', 'look', 'search', 'light match', 'hint',
];

export const CH2_MESSY: Cmd[] = [
  // The stairwell. The rooms of chapter 1 are still behind you, to the west.
  'look', ...X, 'go stairs', 'stairs', 'steps', 'go', 'wait', ...GLOBAL, ...HINTS,
  'w', 'look', ...X, ...HINTS, 'say coin', 'say foo', 'say', 'examine speaker', 'examine plate', 'examine door', 'north', 'w',
  'look', ...X, 'enter 1234', 'enter 4369', 'examine keypad', 'examine door', 'open door', 'w', 'w',
  'look', ...X, 'up', 'go vent', 'go duct', 'examine equipment', 'wait', ...HINTS,
  'w', 'look', ...X, 'use computer', 'examine computer', 'examine clock', 'hint',
  'e', 'e', 'e', 'e', 'look', 'hint',
  // Up to the locked door.
  'up', 'look', ...X, 'open door', 'use panel', 'examine panel', 'examine glass', 'go north', 'go office', 'north', 'up', 'press release', 'enter 123', ...HINTS,
  'down', 'north', 'down',
  // The boiler room: the fuse box is too hot to touch.
  'down', 'look', ...X, 'e', 'look', ...X, 'examine box', 'open fuse box', 'take box', 'search wires', 'use rag on box', 'use cover', 'examine cable', 'examine ticking', ...HINTS,
  'north', 'look', ...X, 'examine hook', 'search', 'open furnace', 'examine window', 'go furnace', 'use rag', 'take rag', 'search', 'x rag', 'inventory', 'look',
  'e', 'examine wires', 'use fuse', 'use rag on box', 'open fuse box', 'look', 'use rag on box', S('slide'), 'w', S('wires'), 'e', ...HINTS,
  S('wires'), 'look', 'examine box', 'use fuse', 'take wiring', 'move cover', 'use rag on box', 'open fuse box', 'open box', 'inventory',
  // Power is on: the office.
  'w', 'up', 'up', 'look', 'examine door', 'examine panel', 'examine light', 'use panel', 'down', 'look', ...X, ...HINTS,
  // A dash outside without the key. The beam moves one step per command.
  'north', 'look', 'north', 'north', 'north', 'unlock gate', 'open padlock', 'use key', 'examine gate',
  'wait', 'wait', 'hint', 'dance', 'look', 'xyzzy', 'examine light',
  'north', 'look', 'north', 'wait', 'wait',
  'wait', 'examine beam', ...HINTS, 'go office',
  'north', 'north', 'look', 'hint', 'south', 'look',
  // The office: window, desk, safe.
  'e', 'look', 'wait', 'look out window', 'examine tower', 'examine bars', 'w', 'w', 'look',
  'enter 135', 'enter', 'examine safe', 'examine lamp', 'search drawer', 'examine desk', 'take key',
  ...X, 'examine painting', 'examine safe', 'enter', 'enter 12', 'enter 1234', 'enter 135', 'enter 951', 'enter 159', 'enter 199', 'enter 915 9', 'hint',
  ...HINTS, 'take key', 'examine key', 'enter 915', 'enter 915', 'take key', 'open safe', 'examine safe', 'inventory', 'x key', 'x rag', 'e', 'look', 'search',
  // Out into the yard for real: let the beam pass, then run.
  'north', 'look', 'wait', 'wait', 'examine beam', ...HINTS, 'north', 'north', 'north', 'unlock gate',
  // After the win.
  'look', 'help', 'hint', 'restart', 'credits', 'wait', 'n', 'unlock gate',
  'restart yes', 'look', 'search',
];
