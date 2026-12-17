// THE MERIDIAN: a door game on THE KEYHOLE BBS. You are the night porter of a hotel nobody
// stays at, climbing thirteen floors to Room 4, ten turns a night. Pure: no screen, no
// storage, no clock of its own (the caller passes `now`). The state lives in the save.
// See docs/EASTER-EGGS.md.

import type { Line } from '../engine/types';

export const DOOR_NAME = 'THE MERIDIAN';
export const TURNS_PER_NIGHT = 10;
export const TOP_FLOOR = 13;
/** Doors along each corridor. After the last one is the stairwell. */
export const ROOMS = 4;
/** Turns a wrong choice with a guest costs. */
export const WRONG_COST = 2;
/** Turns a can of lamp oil adds. */
export const OIL_TURNS = 3;

export interface DoorState {
  /** The night (UTC date, yyyy-mm-dd) the turns belong to. Empty until the first visit. */
  night: string;
  turns: number;
  floor: number;
  /** Doors opened on this floor, 0 to ROOMS. */
  room: number;
  keys: number;
  /** A guest is waiting for a bow or a slip past (the door they are behind is `room + 1`). */
  pending: boolean;
  /** The highest floor ever reached. */
  best: number;
  /** Nights played. */
  nights: number;
  /** Times Room 4 has been reached. */
  done: number;
}

export const newDoor = (): DoorState => ({
  night: '', turns: TURNS_PER_NIGHT, floor: 1, room: 0, keys: 0, pending: false, best: 1, nights: 0, done: 0,
});

const isRec = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const int = (x: unknown, lo: number, hi: number, def: number) =>
  (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.floor(x))) : def);

/** A door state from a save that may be old or hand-edited: every field clamped to what the game can make. */
export function fixDoor(x: unknown): DoorState {
  const d = newDoor();
  if (!isRec(x)) return d;
  const floor = int(x.floor, 1, TOP_FLOOR, 1);
  return {
    night: typeof x.night === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.night) ? x.night : '',
    turns: int(x.turns, 0, TURNS_PER_NIGHT + OIL_TURNS * ROOMS * 2, d.turns),
    floor,
    room: int(x.room, 0, ROOMS, 0),
    keys: int(x.keys, 0, 99, 0),
    pending: x.pending === true,
    best: int(x.best, floor, TOP_FLOOR, floor),
    nights: int(x.nights, 0, 1e6, 0),
    done: int(x.done, 0, 1e6, 0),
  };
}

// ── The hotel ────────────────────────────────────────────────────────────

/** A guest: what you see, and whether they have noticed you. Noticed: bow. Not: slip past. */
interface Guest { text: string[]; noticed: boolean }

export const GUESTS: Guest[] = [
  { noticed: false, text: ['A man in a dressing gown stands at the window,', 'his back to you, counting the cars below.'] },
  { noticed: true, text: ['A woman sits on the end of the bed, watching the door.', 'She has been expecting room service since 1971.'] },
  { noticed: false, text: ['Someone is asleep in the armchair, snoring', 'like a radiator with opinions.'] },
  { noticed: true, text: ['A small boy holds out a ticket stub.', 'He is looking straight at you.'] },
  { noticed: false, text: ['A bellhop in a uniform thirty years out of date', 'is polishing one shoe. He has not looked up.'] },
  { noticed: true, text: ['An old lady in a fur coat raises one gloved', 'hand to you, as if hailing a taxi.'] },
  { noticed: false, text: ['Two guests argue in whispers, nose to nose.', 'Neither of them has seen the door open.'] },
  { noticed: true, text: ['A portrait of the night manager hangs over the bed.', 'Its eyes have followed you in.'] },
];

const EMPTY: string[] = [
  'An empty room. The bed is made so tightly it hums.',
  'A room full of luggage with no labels.',
  'The television is on. It is showing this room, from the corner.',
  'A tap runs in the bathroom. You turn it off. It turns back on.',
  'An empty room that smells of oranges and pennies.',
  'The curtains are drawn. Behind them is more wallpaper.',
  'A room with every clock stopped at a different time.',
  'Nobody. The ashtray is still warm.',
  'Nobody here. The telephone rings once as you enter, then thinks better of it.',
  'A ballroom, somehow, inside a single bedroom. Nobody is dancing. Yet.',
];

/** What each floor's landing sign says. */
export const FLOOR_NAMES: string[] = [
  '', 'MEZZANINE', 'THE GOOD ROOMS', 'LAUNDRY', 'BRIDAL SUITES', 'STAFF ONLY', 'THE QUIET FLOOR', 'UNDER RENOVATION',
  'THE LONG CORRIDOR', 'CONFERENCE', 'LOST PROPERTY', 'THE CHEAP ROOMS', 'NO SIGN', 'THIRTEEN',
];

type Kind = 'empty' | 'key' | 'oil' | 'guest' | 'guest-key' | 'room4';

/** A small integer hash, the same on every machine, so every porter climbs the same hotel. */
function hash(...n: number[]): number {
  let h = 2166136261;
  for (const v of n) {
    h ^= v + 0x9e37;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= h >>> 13;
  }
  return h >>> 0;
}

/**
 * What is behind door `room` (1 to ROOMS) of `floor`. Every floor has exactly one way to a key, so the
 * stairwell can always be opened. On the top floor the last door is Room 4, and the key is before it.
 */
export function roomKind(floor: number, room: number): Kind {
  if (floor === TOP_FLOOR && room === ROOMS) return 'room4';
  const span = floor === TOP_FLOOR ? ROOMS - 1 : ROOMS;
  const keyRoom = 1 + (hash(floor, 1) % span);
  if (room === keyRoom) return hash(floor, room, 2) % 2 ? 'key' : 'guest-key';
  const x = hash(floor, room, 5) % 10;
  return x < 4 ? 'empty' : x < 8 ? 'guest' : x === 8 ? 'oil' : 'empty';
}

export const guestAt = (floor: number, room: number): Guest => GUESTS[hash(floor, room, 7) % GUESTS.length];
const emptyAt = (floor: number, room: number): string => EMPTY[hash(floor, room, 3) % EMPTY.length];

// ── Playing ──────────────────────────────────────────────────────────────

const out = (text: string, kind: Line['kind'] = 'text'): Line => ({ text, kind });
const blank = out('');
const RULE = out('-'.repeat(60), 'dim');

export interface DoorResult {
  lines: Line[];
  door: DoorState;
  /** Back to the board's list of doors. */
  leave?: boolean;
}

export const utcNight = (now: number) => new Date(now).toISOString().slice(0, 10);

/** "5h 12m" until the next UTC midnight, when the turns come back. */
export function untilNextNight(now: number): string {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  const mins = Math.max(1, Math.ceil((next - now) / 60000));
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
}

/** A new night tops the turns back up. Nothing else changes: the porter is where they left off. */
function ofTonight(d: DoorState, now: number): { door: DoorState; fresh: boolean } {
  const night = utcNight(now);
  if (d.night === night) return { door: d, fresh: false };
  return { door: { ...d, night, turns: TURNS_PER_NIGHT, nights: d.nights + 1 }, fresh: true };
}

export function doorPrompt(d: DoorState): string {
  if (d.pending) return 'GUEST (B,S) > ';
  return `F${d.floor} D${d.room}/${ROOMS} T${d.turns} (O,U,T,I,Q) > `;
}

function status(d: DoorState): Line[] {
  // Short enough for a phone's 40 columns.
  const where = d.room >= ROOMS ? (d.floor === TOP_FLOOR ? 'the end' : 'the stairs') : `door ${d.room + 1}/${ROOMS}`;
  return [out(`Floor ${d.floor}, ${where}. Keys ${d.keys}. Turns ${d.turns}.`, 'sys')];
}

const help = (): Line[] => [
  blank,
  out('  O  Open the next door      (1 turn)'),
  out('  U  Up the stairs           (1 turn and a key)'),
  out('  T  Top porters'),
  out('  I  Instructions'),
  out('  Q  Back to the board'),
  blank,
];

const instructions = (): Line[] => [
  blank, out(`${DOOR_NAME}: INSTRUCTIONS`, 'title'), RULE,
  out('You are the night porter. Every floor has four doors and a'),
  out('locked stairwell. Open the doors, find the stairwell key,'),
  out(`climb. Room 4 is on floor ${TOP_FLOOR}. Nobody has asked why.`),
  blank,
  out(`You get ${TURNS_PER_NIGHT} turns a night. The night turns over at midnight`),
  out('on the board\'s clock, whatever yours says.'),
  blank,
  out('Some rooms have guests. Bow (B) or slip past (S). Get it'),
  out(`wrong and they cost you ${WRONG_COST} turns. The sysop has opinions`),
  out('about manners. They are on the board somewhere.'),
  RULE,
];

/** The porters' table. The others never change; the player is placed by their best floor. */
export const PORTERS: { handle: string; floor: number; note: string }[] = [
  { handle: 'ROOM4', floor: TOP_FLOOR, note: 'checked in, never checked out' },
  { handle: 'LANTERN', floor: 11, note: 'counts the corridors' },
  { handle: 'MOTHBALL', floor: 7, note: 'stuck in the laundry' },
  { handle: 'NIGHTJAR', floor: 4, note: 'bows to everything' },
];

export function topPorters(d: DoorState, handle: string): Line[] {
  const rows = [...PORTERS.map((p) => ({ ...p, you: false })),
    { handle, floor: d.best, note: d.done ? `reached Room 4 x${d.done}` : `${d.nights} night${d.nights === 1 ? '' : 's'} on shift`, you: true }]
    .sort((a, b) => b.floor - a.floor || Number(a.you) - Number(b.you));
  return [
    blank, out('TOP PORTERS', 'title'), RULE,
    out(' #  HANDLE      FLOOR  ', 'dim'),
    ...rows.map((r, i) => out(`${String(i + 1).padStart(2)}  ${r.handle.slice(0, 10).padEnd(10)}  ${String(r.floor).padStart(5)}  ${r.note}`, r.you ? 'sys' : 'text')),
    RULE,
  ];
}

/** Opening the door from the board's list: the welcome, a new night if it is one, and where the porter stands. */
export function doorEnter(d0: DoorState, now: number): DoorResult {
  const { door: d, fresh } = ofTonight(d0, now);
  const first = d0.night === '';
  const lines: Line[] = [
    blank,
    out(`${DOOR_NAME}`, 'title'),
    out('A door game for THE KEYHOLE. Night porter wanted. No questions.', 'dim'),
    RULE,
  ];
  if (first) lines.push(out('You sign the register. The pen is warm. Your shift starts now.'), out('Type I for instructions.', 'dim'));
  else if (fresh) lines.push(out(`Night ${d.nights}. The lamp is filled. ${TURNS_PER_NIGHT} turns.`));
  else if (d.turns === 0) lines.push(out(`Your lamp is out. The next shift starts in ${untilNextNight(now)}.`, 'dim'));
  else lines.push(out('Back on shift. The corridor waited for you.'));
  if (d.pending) lines.push(blank, ...guestLines(d));
  lines.push(...status(d), ...help());
  return { lines, door: d };
}

function guestLines(d: DoorState): Line[] {
  const g = guestAt(d.floor, d.room + 1);
  return [...g.text.map((t) => out(t)), out('Bow (B) or slip past (S)?', 'sys')];
}

/** One line typed inside the door. */
export function doorStep(d0: DoorState, input: string, now: number, handle = 'GUEST'): DoorResult {
  const cmd = input.trim().toUpperCase();
  const { door: d, fresh } = ofTonight(d0, now);
  const lines: Line[] = fresh ? [out(`Midnight. Night ${d.nights}: the lamp is filled. ${TURNS_PER_NIGHT} turns.`, 'sys')] : [];
  const done = (door: DoorState, more: Line[], leave = false): DoorResult => {
    // The last turn of the night: say so now, not on the next try.
    const out2 = door.turns === 0 && d.turns > 0 ? [out(`Your lamp gutters out. That is the night. Back in ${untilNextNight(now)}.`, 'dim')] : [];
    return { lines: [...lines, ...more, ...out2], door, leave };
  };

  if (cmd === 'Q') return done(d, [blank, out('You hang the lamp on its hook.', 'dim')], true);
  if (cmd === 'T') return done(d, topPorters(d, handle));
  if (cmd === 'I') return done(d, instructions());
  if (cmd === '' || cmd === '?' || cmd === 'H') return done(d, [...(d.pending ? guestLines(d) : []), ...status(d), ...help()]);

  if (d.pending) {
    if (cmd !== 'B' && cmd !== 'S') return done(d, [out('The guest is waiting. Bow (B) or slip past (S)?', 'alert')]);
    const door = d.room + 1;
    const g = guestAt(d.floor, door);
    const right = (cmd === 'B') === g.noticed;
    const key = roomKind(d.floor, door) === 'guest-key';
    const next: DoorState = { ...d, pending: false, room: door };
    const said: Line[] = [];
    if (right) {
      said.push(out(cmd === 'B' ? 'You bow. They nod, satisfied.' : 'You slip past. Nobody stirs.'));
      if (key) {
        next.keys++;
        said.push(out(cmd === 'B' ? 'They press a brass key into your hand.' : 'A brass key lies on the dresser. You take it.', 'sys'));
      }
    } else {
      next.turns = Math.max(0, d.turns - WRONG_COST);
      said.push(out(cmd === 'B'
        ? 'You bow. They turn round, startled, and talk at you for two hours.'
        : '"Not even a good evening?" They follow you down the hall, complaining.', 'alert'));
      if (key) {
        next.keys++;
        said.push(out('In the end they give you a brass key, just to be rid of you.', 'sys'));
      }
    }
    return done(next, [...said, ...status(next)]);
  }

  if (cmd === 'B' || cmd === 'S') return done(d, [out('Nobody here to bow to. You bow anyway. It helps.', 'dim')]);

  if (cmd !== 'O' && cmd !== 'U') return done(d, [out('?? Type ? for help.', 'alert')]);

  if (d.turns <= 0) {
    return done(d, [out(`Your lamp is out. The next shift starts in ${untilNextNight(now)}.`, 'dim'), out('Type Q to go back to the board.', 'dim')]);
  }

  if (cmd === 'U') {
    if (d.room < ROOMS) return done(d, [out('The stairwell is at the end of the corridor. Open the doors first.', 'dim')]);
    if (d.floor === TOP_FLOOR) return done(d, [out('There are no more stairs. There is only the last door.', 'dim')]);
    if (d.keys < 1) return done(d, [out('The stairwell door is locked. Somewhere on this floor is a key.', 'alert')]);
    const floor = d.floor + 1;
    const next: DoorState = { ...d, turns: d.turns - 1, keys: d.keys - 1, floor, room: 0, best: Math.max(d.best, floor) };
    return done(next, [
      out(`You climb. The key stays in the lock behind you.`),
      out(`FLOOR ${floor}: ${FLOOR_NAMES[floor]}`, 'title'),
      ...status(next),
    ]);
  }

  // O: the next door.
  if (d.room >= ROOMS) {
    return done(d, [out(d.floor === TOP_FLOOR ? 'You have opened every door. Even that one.' : 'No more doors on this floor. Take the stairs (U).', 'dim')]);
  }
  const room = d.room + 1;
  const kind = roomKind(d.floor, room);
  const spent: DoorState = { ...d, turns: d.turns - 1 };
  const head = out(`You open door ${room}.`, 'dim');
  switch (kind) {
    case 'room4': {
      if (d.keys < 1) return done(d, [out('The last door has a brass plate: 4. It is locked. You need a key.', 'alert')]);
      const next: DoorState = { ...spent, keys: 0, floor: 1, room: 0, best: TOP_FLOOR, done: d.done + 1 };
      return done(next, [
        head, blank,
        out('ROOM 4', 'title'),
        out('The bed is made. On the pillow is a matchbook from this hotel.'),
        out('One match left. A card beside it, in the night manager\'s hand:'),
        blank,
        out('    "Thank you for your stay. Your shift is over.', 'sys'),
        out('     Somebody has to start the next one."', 'sys'),
        blank,
        out('You strike the match. When it goes out, you are in the lobby,'),
        out('signing the register. The pen is warm. On the line above yours,'),
        out('in the same hand as the card: "TRAINER SERVICELIFT. For the stairs."'),
        blank,
        out('Your name goes up on TOP PORTERS. A new shift starts on floor 1.', 'sys'),
      ]);
    }
    case 'key':
      return done({ ...spent, room, keys: d.keys + 1 }, [head, out(emptyAt(d.floor, room)), out('On the bedside table: a brass key. You take it.', 'sys'), ...status({ ...spent, room, keys: d.keys + 1 })]);
    case 'oil': {
      const next = { ...spent, room, turns: spent.turns + OIL_TURNS };
      return done(next, [head, out(`A can of lamp oil under the sink. Your lamp burns brighter: ${OIL_TURNS} more turns.`, 'sys'), ...status(next)]);
    }
    case 'guest':
    case 'guest-key': {
      const next = { ...spent, pending: true };
      return done(next, [head, ...guestLines(next)]);
    }
    case 'empty': {
      const next = { ...spent, room };
      return done(next, [head, out(emptyAt(d.floor, room)), ...status(next)]);
    }
  }
}
