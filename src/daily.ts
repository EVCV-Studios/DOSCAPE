// The DAILY DISK: one short puzzle a day, the same for every player in the world.
//
// There is no server. The puzzle is worked out from the UTC date alone: the day number
// (counted from a fixed epoch) picks which kind of mini-puzzle it is, and a seeded random
// generator, started from the day number, makes its details (the code, the picture, the wiring,
// the route, the number patterns). Two phones on the same UTC day build the same puzzle.
//
// It is built from the game's own puzzle kinds (lamps, slide, wires, maze, terminal-quiz), as a
// small one-room chapter that is checked like any other and played by the same engine. It is
// never listed in the chapter menus.

import { DAILY_CHAPTER, setTransientChapter, startChapter } from './engine/chapters';
import { assertChapter } from './engine/validate';
import { prepareChapter } from './engine/prepare';
import { hashText, makeRng, type Rng } from './engine/rng';
import { wireGrid, wiresSolvable } from './engine/kinds/wires';
import { rankFor, RANKS, type State } from './engine/game';
import { Out, type Chapter, type Line } from './engine/types';
import type { Profile } from './profile';
import { addDays, daysBetween, recordDay, streakOn, utcDate, type DailyResult, type StreakChange } from './streak';

export type { DailyResult };

/** The built-in day #1 of the daily disk. */
const DEFAULT_DAILY_EPOCH = '2026-07-01';

/** A build-time epoch ("YYYY-MM-DD", a real date), or the fallback when it is missing or not valid. */
export function resolveEpoch(raw: unknown, fallback = DEFAULT_DAILY_EPOCH): string {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return fallback;
  const d = new Date(`${raw}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw ? fallback : raw; // rejects 2026-02-30 and the like
}

/**
 * Day #1 of the daily disk: one launch setting. Set VITE_DAILY_EPOCH=YYYY-MM-DD at build time to
 * start the numbering on launch day; otherwise it is the built-in date. Fixed once players have
 * results: changing it after launch would renumber every player's results.
 */
export const DAILY_EPOCH = resolveEpoch(import.meta.env.VITE_DAILY_EPOCH);
/** A daily run's seed is this plus the day number, so the run itself says which day it is. */
export const DAILY_SEED_BASE = 1_000_000;

export type DailyKind = 'lamps' | 'slide' | 'maze' | 'wires' | 'quiz';
/** The kinds take turns, one a day, in this order. */
export const DAILY_KINDS: readonly DailyKind[] = ['lamps', 'slide', 'maze', 'wires', 'quiz'];
export const KIND_NAMES: Record<DailyKind, string> = {
  lamps: 'CODE LOCK', slide: 'SLIDING PICTURE', maze: 'AIR DUCT', wires: 'FUSE BOX', quiz: 'NUMBER RIDDLE',
};

/** The day number of a UTC date ("YYYY-MM-DD"). The epoch is day 1; nothing is ever below 1. */
export const dayNumber = (date: string): number => Math.max(1, daysBetween(DAILY_EPOCH, date) + 1);
/** The UTC date of a day number. */
export const dateOfDay = (day: number): string => addDays(DAILY_EPOCH, day - 1);
/** Today's day number, for a time in milliseconds. */
export const todayNumber = (now: number): number => dayNumber(utcDate(now));
export const dailyKind = (day: number): DailyKind => DAILY_KINDS[(Math.max(1, day) - 1) % DAILY_KINDS.length];
export const dailySeed = (day: number): number => DAILY_SEED_BASE + day;
/** Which day a daily run is, or 0 if the run is not a daily one. */
export const dayOfRun = (s: Pick<State, 'chapter' | 'seed'>): number =>
  s.chapter === DAILY_CHAPTER && typeof s.seed === 'number' && s.seed > DAILY_SEED_BASE ? s.seed - DAILY_SEED_BASE : 0;

// ── Building the puzzle ───────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = Record<string, any>;

interface Parts { puzzles: Data; room: Data; hints: string[]; solution: (string | { solve: string })[]; par: number; what: string }

const DIRS = ['north', 'south', 'east', 'west'];

/** The opening line: today's disk says "Today's puzzle", an archive day names its number and date. */
function introLine(day: number, what: string, isToday: boolean): string {
  return isToday
    ? `Today's puzzle is ${what}. Everyone in the world has the same one.`
    : `Daily disk #${day} (${dateOfDay(day)}) is ${what}. Everyone in the world had the same one.`;
}

function lamps(r: Rng): Parts {
  const code = r.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 4).join('');
  return {
    puzzles: {
      lock: {
        type: 'lamps', code, bad_length: 'The lock has four digits.',
        right: [{ say: 'All four lamps glow solid. The lock springs open.' }, { mode: 'won' }],
        wrong: [{ say: 'The lock stays shut.' }],
      },
    },
    room: {
      look: [
        { title: 'Daily disk: the code lock' },
        { say: 'A steel box with ten buttons and four little lamps. Under the lamps, a plate:' },
        { title: ['   ■ = RIGHT DIGIT, RIGHT PLACE', '   ○ = RIGHT DIGIT, WRONG PLACE', '   · = NOT IN THE CODE'] },
        { dim: '(Type ENTER and four digits, like ENTER 1234. No digit is used twice.)' },
      ],
      rules: [
        { verbs: ['enter'], puzzle: 'lock' },
        { nouns: ['lock', 'box', 'lamps', 'lamp', 'buttons', 'plate'], say: 'Type ENTER and four digits. Each try lights a lamp under every digit.' },
      ],
    },
    hints: [
      'Type ENTER and four digits, like ENTER 1234. A lamp under each digit says how close it is.',
      'No digit is used twice. Use each try to rule digits in or out.',
      `The code is ${code}. Type: ENTER ${code}`,
    ],
    solution: [`enter ${code}`],
    par: 40,
    what: 'a code lock',
  };
}

function slide(r: Rng): Parts {
  const labels = r.pick(['123456789', 'ABCDEFGHI', '987654321']);
  const art: string[] = [];
  for (let row = 0; row < 3; row++) {
    const tiles = [0, 1, 2].map((c) => labels[row * 3 + c]);
    art.push(tiles.map(() => '┌─────┐').join(''));
    art.push(tiles.map((l) => `│  ${l}  │`).join(''));
    art.push(tiles.map(() => '└─────┘').join(''));
  }
  return {
    puzzles: {
      slide: {
        type: 'slide', title: ' DAILY PICTURE ', tile_w: 7, tile_h: 3, art, done_text: 'CLICK.', step_back: 'plate',
        onSolved: [{ say: 'The last tile clicks home. The picture is whole.' }, { mode: 'won' }],
      },
    },
    room: {
      look: [
        { title: 'Daily disk: the sliding picture' },
        { say: 'A brass plate, cut into nine sliding tiles and all jumbled up. One tile is missing.' },
        { dim: '(Type EXAMINE PLATE to work on it.)' },
      ],
      rules: [{ nouns: ['plate', 'picture', 'tiles', 'tile', 'puzzle', 'brass'], do: [{ say: 'You lean in over the plate.' }, { puzzle: 'slide' }] }],
    },
    hints: [
      'Type EXAMINE PLATE. Tap a tile next to the gap to slide it.',
      `Put the tiles in order, ${labels[0]} to ${labels[8]}, row by row. Finish the top row first, then the middle.`,
      'Type: EXAMINE PLATE',
    ],
    solution: ['examine plate', { solve: 'slide' }],
    par: 40,
    what: 'a sliding picture',
  };
}

function maze(r: Rng): Parts {
  const length = 6 + r.int(3);
  const route = Array.from({ length }, () => r.pick(DIRS));
  return {
    puzzles: {
      duct: {
        type: 'maze', route,
        junctions: route.map((_, i) => `JUNCTION ${i + 1} OF ${length}. The duct runs off in every direction.`),
        step: 'You crawl {dir}. A cold draft brushes your face.',
        lost: ['You crawl {dir}, turning, turning...', '...and find yourself back where you started.'],
        done: [{ say: 'You reach the end of the duct. A grille drops away beneath you.' }, { mode: 'won' }],
      },
    },
    room: {
      onEnter: [{ reset: 'duct' }],
      look: [{ title: 'Daily disk: the air duct' }, { show: 'duct' }, { dim: '(Crawl with N, S, E or W. A wrong turn sends you back to the start.)' }],
      rules: [
        { verbs: ['examine', 'search'], look: true },
        { verbs: ['go'], dir: ['north', 'south', 'east', 'west'], puzzle: 'duct' },
        { verbs: ['go'], say: 'Crawl which way? N, S, E or W.' },
        { say: 'There is no room to do much in here except crawl.' },
      ],
    },
    hints: [
      'Each junction has one way on. A wrong turn sends you back to the start.',
      'The junction number goes up when you pick the right way. Remember each one, and take them in order.',
      `The route is ${route.map((d) => d.toUpperCase()).join(', ')}. Type: ${route.map((d) => d[0].toUpperCase()).join(', ')}`,
    ],
    solution: route.map((d) => `go ${d}`),
    par: length * 4,
    what: 'a crawl through an air duct',
  };
}

function wires(r: Rng): Parts {
  let tiles: string[] = ['LLIL', 'LLII', 'LILL']; // known to work, if the dice are unlucky
  const w = 4 + r.int(2), h = 3 + r.int(2);
  for (let tries = 0; tries < 300; tries++) {
    const grid = Array.from({ length: h }, () => Array.from({ length: w }, () => (r.int(2) ? 'L' : 'I')).join(''));
    if (wiresSolvable(wireGrid({ tiles: grid })) === true) { tiles = grid; break; }
  }
  return {
    puzzles: {
      wires: {
        type: 'wires', title: ' DAILY FUSE BOX ', tiles, done_text: 'POWER RESTORED.', step_back: 'fuse box',
        onSolved: [{ say: 'The last wire turns into place. The lock hums, and opens.' }, { mode: 'won' }],
      },
    },
    room: {
      look: [
        { title: 'Daily disk: the fuse box' },
        { say: 'A grey fuse box hangs open on the wall. The wiring inside is twisted out of place.' },
        { dim: '(Type EXAMINE WIRES to work on it.)' },
      ],
      rules: [{ nouns: ['box', 'fuse', 'wires', 'wire', 'wiring', 'panel', 'lock'], do: [{ say: 'You lean in to the fuse box.' }, { puzzle: 'wires' }] }],
    },
    hints: [
      'Type EXAMINE WIRES. Tap a piece of wire to turn it. Lit wire shows the power getting through.',
      'Power comes in top left and has to reach the lock bottom right. Follow the lit wire and turn the next piece to carry it on.',
      'Type: EXAMINE WIRES',
    ],
    solution: ['examine wires', { solve: 'wires' }],
    par: 40,
    what: 'a fuse box',
  };
}

function quiz(r: Rng): Parts {
  const make = {
    add: () => { const a = 1 + r.int(9), d = 2 + r.int(8); return { shown: [0, 1, 2, 3, 4].map((i) => a + i * d), answer: a + 5 * d }; },
    mul: () => { const a = 1 + r.int(4), m = 2 + r.int(2); const t = [0, 1, 2, 3].map((i) => a * m ** i); return { shown: t, answer: a * m ** 4 }; },
    alt: () => { const a = 1 + r.int(9), p = 1 + r.int(5), q = 6 + r.int(5); return { shown: [a, a + p, a + p + q, a + 2 * p + q, a + 2 * p + 2 * q], answer: a + 3 * p + 2 * q }; },
  };
  const order = r.shuffle(['add', 'mul', 'alt'] as const);
  const sums = order.map((k) => make[k]());
  const questions = sums.map((s, i) => ({ q: `Q${i + 1}/3  WHAT COMES NEXT?   ${s.shown.join('  ')}  ?`, a: [String(s.answer)] }));
  const answers = sums.map((s) => s.answer);
  return {
    puzzles: {
      riddle: {
        type: 'terminal-quiz', status: 'RIDDLE.EXE', prompt: 'RIDDLE>',
        start: [{ sys: 'C:\\> RIDDLE.EXE' }, { sys: 'THREE NUMBER PATTERNS. FIND THE NEXT NUMBER.' }, { dim: '(Type QUIT to log off.)' }, { gap: true }],
        questions, quit: ['quit', 'exit', 'logoff', 'log off', 'bye', 'leave'], logoff: 'LOGGED OFF.',
        correct: '> CORRECT.', denied: '> WRONG. TRY AGAIN.  (Type QUIT to log off.)',
        done: [{ gap: true }, { sys: 'ALL PATTERNS SOLVED.' }, { mode: 'won' }],
      },
    },
    room: {
      look: [
        { title: 'Daily disk: the number riddle' },
        { say: 'An old computer hums on a desk, its screen glowing green.' },
        { dim: '(Type USE COMPUTER.)' },
      ],
      rules: [{ nouns: ['computer', 'terminal', 'screen', 'pc', 'machine', 'monitor', 'keyboard'], puzzle: 'riddle' }],
    },
    hints: [
      'Type USE COMPUTER. Each question is a row of numbers with the next one missing.',
      'Look at how each number changes into the next: the same step each time, doubling or tripling, or two different steps taking turns.',
      `The answers, in order: ${answers.join(', ')}.`,
    ],
    solution: ['use computer', { solve: 'riddle' }],
    par: 20,
    what: 'a number riddle',
  };
}

const BUILDERS: Record<DailyKind, (r: Rng) => Parts> = { lamps, slide, maze, wires, quiz };

/**
 * The daily disk of day `day` as chapter data (the same shape as a chapter file).
 * `isToday` only changes the intro wording; the caller decides it (the engine never reads the clock).
 */
export function dailyData(day: number, isToday = true): Data {
  const kind = dailyKind(day);
  const p = BUILDERS[kind](makeRng(hashText(`doscape-daily-${day}`)));
  return {
    chapter: DAILY_CHAPTER, title: `DAILY DISK #${day}`, blurb: `Today's ${KIND_NAMES[kind].toLowerCase()}.`, par: p.par,
    start: { room: 'desk' },
    intro: [introLine(day, p.what, isToday)],
    puzzles: p.puzzles,
    rooms: { desk: { area: 'DAILY DISK', ...p.room, blocked: 'There is nowhere to go. Just the puzzle.' } },
    hints: [{ id: 'daily', lines: p.hints }],
    win: { title: '*** DAILY DISK SOLVED ***', area: 'DAILY DISK' },
    solution: p.solution,
  };
}

/** Build and check the daily disk of `day`, and make it playable. */
export function loadDaily(day: number, isToday = true): Chapter {
  const data = dailyData(day, isToday);
  assertChapter(data, `daily #${day}`);
  const ch = prepareChapter(data);
  setTransientChapter(ch);
  return ch;
}

/** A fresh run of the daily disk of `day`. Its puzzles scramble from the day, the same for everyone. */
export function startDaily(day: number, now = Date.now()): State {
  loadDaily(day, day === todayNumber(now));
  return startChapter(DAILY_CHAPTER, now, dailySeed(day));
}

// ── The result ────────────────────────────────────────────────────────────

/** How well it went, as 1 to 4 blocks: no hints is a full bar, and each rank down loses one. */
export function dailyBlocks(run: State): number {
  return 4 - Math.min(3, RANKS.indexOf(rankFor(run)));
}

export const barOf = (blocks: number): string => '█'.repeat(blocks) + '░'.repeat(4 - blocks);

/** mm:ss, like the clock on a DOS program (not mm "m" ss "s", which is the chapter win screen's style). */
export function clock(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

/** The plain-text result to share, e.g. `DOSCAPE DAILY #142  ███░  hints:1  04:12` (nothing in it gives the answer away). */
export function dailyCard(run: State): string {
  const day = dayOfRun(run);
  return `DOSCAPE DAILY #${day}  ${barOf(dailyBlocks(run))}  hints:${run.hints}  ${clock(run.finishedAt - run.startedAt)}`;
}

/**
 * A daily was just finished. The first finish of a day counts: it is kept as the day's score and
 * the streak moves (unless opening the day's mail already counted the day: then the streak just
 * shows). Playing the same day again is allowed but changes nothing.
 * Returns what changed, or null for a replay.
 */
export function recordDaily(p: Profile, run: State): StreakChange | null {
  const day = dayOfRun(run);
  if (!day || p.daily?.day === day) return null;
  if (day !== todayNumber(run.finishedAt)) return null; // an archive day, or yesterday's finished after midnight: practice only
  const date = dateOfDay(day);
  const change = recordDay(p.streak, date);
  if (!change.counted && change.streak.last !== date) return null; // (a day older than the streak's last: never counts)
  p.streak = change.streak;
  p.daily = { day, timeMs: Math.max(0, run.finishedAt - run.startedAt), moves: run.moves, hints: run.hints, blocks: dailyBlocks(run) };
  return change;
}


/**
 * Logging on: opening a mail message on the day it arrived (see logsOn in engine/mailstate.ts).
 * It keeps the same one streak as the daily disk, so a day counts if the player does either.
 * Returns what changed; nothing does if the day was already counted.
 */
export function noteLogon(p: Profile, now: number): StreakChange {
  const change = recordDay(p.streak, utcDate(now));
  if (change.counted) p.streak = change.streak;
  return change;
}

/** The days in a row as of `now` (UTC): 0 once the streak has run out. */
export const streakToday = (p: Profile, now: number): number => streakOn(p.streak, utcDate(now));

/** `STREAK: 5 DAYS` for the boot and menu screens: the days in a row as of `now` (UTC). */
export function streakLine(p: Profile, now: number): string {
  const n = streakOn(p.streak, utcDate(now));
  return `STREAK: ${n} ${n === 1 ? 'DAY' : 'DAYS'}`;
}

/** What the win screen adds after a daily: the result card, the streak, and what to type next. */
export function dailyLines(p: Profile, run: State, change: StreakChange | null): Line[] {
  const out = new Out();
  out.gap();
  out.sys('SHARE YOUR RESULT:');
  out.say(dailyCard(run), 'title');
  out.gap();
  if (change) {
    const n = change.streak.current;
    out.sys(`STREAK: ${n} ${n === 1 ? 'DAY' : 'DAYS'}   BEST: ${change.streak.best}`);
    if (change.usedFreeze) out.sys('A STREAK FREEZE COVERED YOUR MISSED DAY.');
    if (change.earnedFreeze) out.sys(`STREAK FREEZE EARNED. YOU HOLD ${change.streak.freezes}.`);
  } else {
    out.dim(dayOfRun(run) === todayNumber(run.finishedAt)
      ? '(Already finished today: this one does not count for your score or streak.)'
      : '(A past day: practice only, it does not count for your score or streak.)');
  }
  out.gap();
  out.dim('Type COPY to copy the result, or press ENTER for the menu.');
  return out.lines;
}
