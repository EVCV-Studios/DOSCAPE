// The whole game: one function that turns a command into output lines.
//
// What a chapter contains (rooms, rules, puzzles, hints) lives in data files
// (chapters/*.yaml) and is played by interp.ts. This file holds only what every
// chapter shares: the built-in commands, hints, the quiz prompt, the win screen.

import { parse, matches } from './parser';
import { BRAND as B } from '../brand';
import { chapterOf, getChapter, startChapter, layoutOf, isSideChapter, DAILY_CHAPTER, DISK0_CHAPTER, LAST_CHAPTER } from './chapters';
import { handleRoom, makeCtx, roomOf, solveVisual } from './interp';
import { holds } from './conditions';
import { quizOf, type VisualPuzzle } from './kinds';
import { quizInput, questionsFor } from './kinds/quiz';
import { fallbackReply } from './replies';
import { Out, type Chapter, type Line, type State } from './types';

export { Out };
export { isFallbackReply } from './replies';
export type { Line, LineKind, Mode, State, Ctx } from './types';

/** A visual puzzle's id (chosen by the chapter, e.g. "slide" or "wires"). */
export type PuzzleId = string;

/** A fresh run of chapter 1. */
export function newState(now = Date.now()): State {
  return startChapter(1, now);
}

const FALLBACK_HINT = ['Look around. Examine everything.'];

/**
 * Optional gate on the final line of a hint stage (the one that says exactly what to type).
 * The engine knows nothing about tokens or shops: the caller passes one in (see src/entitlements.ts)
 * and the engine just asks it. With no gate, every hint is free, as it always was.
 */
export interface HintGate {
  /** Called when a final hint line is about to be shown for the first time. */
  charge(): { ok: true; note?: string } | { ok: false; lines: string[] };
}

/** Extra, optional things a caller can give `step`. */
/**
 * Helper cheats (src/eggs/cheats.ts), passed in by the screen. The engine only does what they say;
 * marking the run as helped, so it does not count, is the caller's job.
 */
export interface Helpers {
  /** NIGHT VISION: dark places are lit (see nightVision). */
  see?: boolean;
  /** FROZEN PATROL: patrols stay where they point. */
  freeze?: boolean;
}

export interface StepOptions { hintGate?: HintGate; helpers?: Helpers }

/**
 * NIGHT VISION. By convention a chapter's darkness is a ruleset called `dark` that switches itself
 * off with a flag (`if: "!lit"`): set that flag, as lighting a match would. True if it changed the run.
 */
export function nightVision(s: State, ch: Chapter | undefined = chapterOf(s)): boolean {
  const cond = ch?.rulesets.dark?.cond;
  const only = cond?.length === 1 && cond[0].length === 1 ? cond[0][0] : undefined;
  if (!only || !only.not || only.kind !== 'flag') return false;
  const flag = String(only.value);
  if (s.flags[flag]) return false;
  s.flags[flag] = true;
  return true;
}

/** Which hint stage the player is in: the first of the chapter's stages whose condition holds. */
export function stage(s: State): string {
  if (s.mode === 'won') return 'won';
  const ch = chapterOf(s);
  return ch?.hints.find((h) => holds(h.cond, s))?.id ?? 'none';
}

/** The hints for a stage (gentlest first). */
export function hintsFor(s: State, id: string): string[] {
  return chapterOf(s)?.hints.find((h) => h.id === id)?.lines ?? FALLBACK_HINT;
}

/**
 * Make a loaded run safe to play: if it points at a room its chapter does not have (a save from
 * a version that has since changed, or a damaged one) it starts over at the chapter's first room,
 * and the parts of a run that must be plain tables and lists are put right. Changes the run itself,
 * once, so everything after it can trust the state. Called when a run is loaded and by step/intro.
 */
export function repairRun(s: State, ch: Chapter | undefined = chapterOf(s)): void {
  const plain = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!plain(s.flags)) s.flags = {};
  if (!plain(s.hintLevel)) s.hintLevel = {};
  if (!Array.isArray(s.inv)) s.inv = [];
  if (s.boards !== undefined && !plain(s.boards)) delete s.boards;
  if (s.seed !== undefined && !Number.isInteger(s.seed)) delete s.seed; // a damaged seed: back to the classic layout
  if (s.glyph !== undefined && s.glyph !== true) delete s.glyph; // a damaged glyph mark: not found yet
  if (ch && !Object.hasOwn(ch.rooms, s.room)) s.room = ch.start.room;
}

export function promptFor(s: State): string {
  const ch = chapterOf(s);
  if (s.mode === 'quiz') return (ch && quizOf(ch)?.prompt) || '>';
  return '>';
}

/** Left and right halves of the inverted status bar. */
export function statusFor(s: State): [string, string] {
  const ch = chapterOf(s);
  const quiz = ch && quizOf(ch);
  const area = s.mode === 'quiz' && quiz ? quiz.status : s.mode === 'won' ? ch?.win.area ?? 'OUTSIDE' : ch ? roomOf(ch, s).area : '?';
  return [area, `MOVES ${s.moves}`];
}

export function intro(s: State): Line[] {
  const out = new Out();
  const ch = chapterOf(s);
  if (!ch) { out.sys('THIS CHAPTER IS NOT INSTALLED.'); return out.lines; }
  repairRun(s, ch);
  const look = () => makeCtx(s, parse('look'), out, ch, () => {}).look();
  if (s.moves > 0) {
    out.sys('SESSION RESTORED.').gap();
    look();
    return out.lines;
  }
  out.sys(isSideChapter(ch.n) ? ch.title : `CHAPTER ${ch.n}: ${ch.title}`).gap();
  for (const line of ch.intro) out.say(line);
  out.gap();
  look();
  out.gap();
  out.dim('(Type HELP if you are new to this.)');
  return out.lines;
}

function fmtTime(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`;
}

export const RANKS = ['GHOST', 'LOCKSMITH', 'SURVIVOR', 'LUCKY'] as const;
export type Rank = typeof RANKS[number];

export function rankFor(s: State): Rank {
  const par = getChapter(s.chapter ?? 1)?.par ?? 100;
  if (s.hints === 0 && s.moves <= par) return 'GHOST';
  return s.hints <= 2 ? 'LOCKSMITH' : s.hints <= 5 ? 'SURVIVOR' : 'LUCKY';
}

export { fmtTime };

export function winScreen(s: State, out: Out) {
  const n = s.chapter ?? 1;
  const ch = chapterOf(s);
  const win = ch?.win;
  out.gap();
  if (n === DAILY_CHAPTER) {
    // The daily disk has no next chapter; the screen adds the result card.
    out.say(win?.title ?? '*** DAILY DISK SOLVED ***', 'title');
    out.gap();
    out.sys(`TIME ......... ${fmtTime(s.finishedAt - s.startedAt)}`);
    out.sys(`MOVES ........ ${s.moves}`);
    out.sys(`HINTS USED ... ${s.hints}`);
    return;
  }
  if (n === DISK0_CHAPTER) {
    // The secret level: no rank or record is kept, and it goes back to the DOS prompt it was run from.
    out.say(win?.title ?? '*** DISK 0 ***', 'title');
    for (const line of win?.lines ?? []) out.say(line);
    out.gap();
    out.sys(`TIME ......... ${fmtTime(s.finishedAt - s.startedAt)}`);
    out.sys(`MOVES ........ ${s.moves}`);
    out.sys(`HINTS USED ... ${s.hints}`);
    out.gap();
    out.dim('Press ENTER to go back to DOS.');
    return;
  }
  out.say(win?.title ?? (n >= LAST_CHAPTER ? '*** YOU ESCAPED ***' : `*** CHAPTER ${n} COMPLETE ***`), 'title');
  for (const line of win?.lines ?? []) out.say(line);
  out.gap();
  out.sys(`TIME ......... ${fmtTime(s.finishedAt - s.startedAt)}`);
  out.sys(`MOVES ........ ${s.moves}`);
  out.sys(`HINTS USED ... ${s.hints}`);
  out.sys(`RANK ......... ${rankFor(s)}`);
  // Runs that were started with a seed (random or classic) say which layout they played.
  if (s.seed !== undefined && (ch?.variant.count ?? 1) > 1) out.sys(`LAYOUT ....... ${layoutOf(s)}${s.seed === 0 ? ' (CLASSIC)' : ''}`);
  out.gap();
  out.dim(n < LAST_CHAPTER
    ? `Press ENTER for CHAPTER ${n + 1}: ${getChapter(n + 1)?.title ?? ''}.  (Or type MENU.)`
    : 'More chapters are coming. Press ENTER for the menu.');
}

/** Run one command. Mutates state, returns what to print. */
export function step(s: State, input: string, now = Date.now(), opts: StepOptions = {}): Line[] {
  const out = new Out();
  const cmd = parse(input);
  if (!cmd.verb) return out.lines;

  // These work everywhere, even mid-quiz.
  if (cmd.verb === 'restart') {
    if (cmd.obj !== 'yes' && cmd.obj !== 'y') {
      out.alert('This wipes your progress. Type RESTART YES to confirm.');
      return out.lines;
    }
    // A run with a seed restarts the same chapter and layout; older runs restart chapter 1, as they always did.
    const fresh = s.seed === undefined ? newState(now) : startChapter(s.chapter ?? 1, now, s.seed);
    Object.assign(s, fresh, { sound: s.sound });
    delete s.glyph; // a fresh run has not found its chapter's glyph (the profile keeps the one it found)
    out.sys('MEMORY CLEARED. REBOOTING...').gap();
    out.lines.push(...intro(s));
    return out.lines;
  }
  if (cmd.verb === 'sound') {
    s.sound = cmd.obj === 'on' ? true : cmd.obj === 'off' ? false : !s.sound;
    out.sys(`SOUND ${s.sound ? 'ON' : 'OFF'}.`);
    return out.lines;
  }
  if (cmd.verb === 'cls') return [{ text: '\u0000CLS', kind: 'sys' }];
  if (cmd.verb === 'credits') {
    out.sys(`${B.game} v${B.version} - ${B.tagline}.`);
    out.dim(`Published by ${B.publisher}. (C) ${B.owner}.`);
    out.dim('Screen font: IBM VGA 8x16 from the Oldschool PC Font Pack');
    out.dim('by VileR (int10h.org), CC BY-SA 4.0.');
    return out.lines;
  }

  if (s.mode === 'won') {
    out.dim('This chapter is done. Press ENTER to go on, or type MENU.');
    return out.lines;
  }

  const ch = chapterOf(s);
  if (!ch) { out.sys('THIS CHAPTER IS NOT INSTALLED.'); return out.lines; }
  repairRun(s, ch);

  s.moves++;
  if (opts.helpers?.see) nightVision(s, ch);
  const ctx = makeCtx(s, cmd, out, ch, () => hint(s, out, opts.hintGate));
  if (opts.helpers?.freeze) ctx.frozen = true;

  if (s.mode === 'quiz') {
    const quiz = quizOf(ch);
    if (quiz) {
      quizInput(ctx, quiz);
      finishIfWon(s, out, now); // the last answer may end the chapter
      return out.lines;
    }
    s.mode = 'play'; // a quiz that this chapter does not have: carry on as normal
  }

  switch (cmd.verb) {
    case 'help': help(out); return out.lines;
    case 'hint': hint(s, out, opts.hintGate); return out.lines;
    case 'inventory': inventory(s, ch, out); return out.lines;
    case 'quit': out.say('There is no quitting. There is only escaping.'); out.dim('(Type MENU for the main menu. Your game is saved.)'); return out.lines;
    case 'xyzzy': out.say('A hollow voice says, "Wrong game, friend."'); return out.lines;
    case 'dir':
      out.sys(` Volume in drive C is ${roomOf(ch, s).area}`);
      out.sys(' 0 File(s)   0 bytes free');
      out.dim('(Nice try. This is not that kind of computer. Yet.)');
      return out.lines;
  }

  // Examining something you carry works anywhere.
  if (cmd.verb === 'examine' && cmd.obj) {
    const item = s.inv.find((id) => ch.items[id] && matches(cmd.obj, ch.items[id].aliases));
    if (item) { out.say(ch.items[item].desc); return out.lines; }
  }

  const handled = handleRoom(ctx);
  if (!handled) {
    if (cmd.verb === 'wait') out.say('Time passes. Somewhere, water drips. Nobody comes.');
    else out.say(fallbackReply(ch, cmd, s));
  }
  finishIfWon(s, out, now);
  return out.lines;
}

/**
 * The one place a chapter ends. However the chapter was won (a typed command, or a puzzle that
 * was finished on screen), the finish time is recorded and the win screen is shown, once.
 */
function finishIfWon(s: State, out: Out, now: number) {
  if ((s.mode as string) === 'won' && !s.finishedAt) {
    s.finishedAt = now;
    winScreen(s, out);
  }
}

function help(out: Out) {
  out.sys('HOW TO PLAY');
  out.say('Type short commands, like an old adventure game:');
  out.dim('  LOOK                  describe where you are');
  out.dim('  EXAMINE <thing>       look closely (X for short)');
  out.dim('  SEARCH <thing>        feel around, look under things');
  out.dim('  TAKE / USE / OPEN     use X ON Y works too');
  out.dim('  N  S  E  W  UP  DOWN  walk around - rooms are bigger');
  out.dim('                        than what you can see at first');
  out.dim('  WAIT (Z)              let a moment pass');
  out.dim('  SAY <word>            answer a riddle out loud');
  out.dim('  ENTER <code>          type a code on a keypad');
  out.dim('  INVENTORY (I)         what you are carrying');
  out.dim('  HINT                  a nudge (it costs you rank)');
  out.dim('  SOUND OFF / RESTART / CREDITS');
}

function inventory(s: State, ch: Chapter, out: Out) {
  if (!s.inv.length) { out.say('Your pockets are empty.'); return; }
  out.say('You are carrying:');
  for (const id of s.inv) out.dim(`  ${ch.items[id]?.name ?? id}`);
}

function hint(s: State, out: Out, gate?: HintGate) {
  const st = stage(s);
  const list = hintsFor(s, st);
  const lvl = Object.hasOwn(s.hintLevel, st) ? s.hintLevel[st] : 0;
  if (lvl >= list.length) {
    out.dim(`HINT: ${list[list.length - 1]}`); // a line already shown is free to read again
    return;
  }
  let note: string | undefined;
  if (gate && lvl === list.length - 1 && list !== FALLBACK_HINT) {
    const r = gate.charge();
    if (!r.ok) {
      out.alert(`HINT ${lvl + 1}/${list.length}: LOCKED`);
      for (const l of r.lines) out.dim(l);
      return; // nothing is shown, so nothing is used up
    }
    note = r.note;
  }
  s.hintLevel[st] = lvl + 1;
  s.hints++;
  out.dim(`HINT ${lvl + 1}/${list.length}: ${list[lvl]}`);
  if (note) out.dim(note);
}

/**
 * Called by the UI when a visual puzzle is finished (and by the tests, to answer a whole quiz). If finishing it ends the chapter
 * (`mode: won` in its onSolved), the win is recorded exactly as it is for a typed command.
 */
export function solvePuzzle(s: State, id: PuzzleId, now = Date.now()): Line[] {
  const ch = chapterOf(s);
  if (!ch) return [];
  repairRun(s, ch);
  // `solve: <quiz>` in a chapter's solution: answer every question, in the order this run asks them.
  const quiz = quizOf(ch);
  if (quiz && ch.puzzles[id] === (quiz as unknown) && s.mode === 'quiz') {
    const lines: Line[] = [];
    for (let guard = 0; s.mode === 'quiz' && guard < 200; guard++) {
      const q = questionsFor(quiz, s.seed)[s.quizIndex];
      if (!q) break;
      lines.push(...step(s, q.a[0], now));
    }
    return lines;
  }
  const lines = solveVisual(s, ch, id, () => {});
  const out = new Out();
  out.lines = lines;
  finishIfWon(s, out, now);
  return out.lines;
}

/** A visual puzzle's settings (picture, title, ...) for the screen to draw. */
export function puzzleConfig(s: State, id: PuzzleId): VisualPuzzle | undefined {
  const puzzles = chapterOf(s)?.puzzles;
  const p = puzzles && Object.hasOwn(puzzles, id) ? puzzles[id] : undefined;
  return p && (p.type === 'slide' || p.type === 'wires') ? (p as unknown as VisualPuzzle) : undefined;
}
