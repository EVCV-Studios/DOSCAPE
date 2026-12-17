// Shared types for the engine: what a run looks like (State) and what a
// chapter file looks like once it has been checked and prepared (Chapter).
// Nothing in here runs any code.

import type { Command } from './parser';

// ── A run ────────────────────────────────────────────────────────────────

export type LineKind = 'text' | 'dim' | 'sys' | 'alert' | 'title' | 'echo' | 'big';
export interface Line { text: string; kind: LineKind }

export type Mode = 'play' | 'quiz' | 'won';

/** Everything that is saved. Never rename these fields: old saves depend on them. */
export interface State {
  v: 1;
  /** Id of the room (spot) the player is in. */
  room: string;
  inv: string[];
  flags: Record<string, boolean>;
  mode: Mode;
  /** How far along the maze the player is. */
  mazeStep: number;
  /** Which quiz question is up. */
  quizIndex: number;
  moves: number;
  hints: number;
  hintLevel: Record<string, number>;
  startedAt: number;
  finishedAt: number;
  sound: boolean;
  /** Which chapter this run is (1-based). Older saves have none = 1. */
  chapter?: number;
  /** Patrol position (index into the patrol cycle). */
  beam?: number;
  /**
   * Which layout of the chapter this run plays, and how its puzzles are scrambled. Older saves
   * (and classic runs started without one) have none: that is layout A, exactly as before.
   */
  seed?: number;
  /**
   * Visual puzzles part-done (sliding tile order, wire turns), by puzzle id, so stepping away,
   * a reload or resuming a daily keeps the board. Cleared when the puzzle is solved.
   */
  boards?: Record<string, number[]>;
  /** This run has found its chapter's glyph (the action `glyph: true`). The profile keeps it for good (see src/engine/glyphs.ts). */
  glyph?: true;
  /** A helper cheat was on during this run, so it does not count (see src/eggs/cheats.ts). The engine never reads it. */
  helped?: true;
}

/** Collects the lines a command prints. */
export class Out {
  lines: Line[] = [];
  say(text: string, kind: LineKind = 'text') {
    for (const t of text.split('\n')) this.lines.push({ text: t, kind });
    return this;
  }
  dim(t: string) { return this.say(t, 'dim'); }
  sys(t: string) { return this.say(t, 'sys'); }
  alert(t: string) { return this.say(t, 'alert'); }
  gap() { this.lines.push({ text: '', kind: 'text' }); return this; }
}

// ── A prepared chapter ───────────────────────────────────────────────────
// Chapter files (YAML) are checked by validateChapter and then turned into
// these shapes by prepareChapter, so the interpreter never has to guess.

/** A condition, parsed once: a list of alternatives, each a list of tests that must all hold. */
export type Cond = Atom[][];
export interface Atom {
  not: boolean;
  kind: 'flag' | 'has' | 'room' | 'mode' | 'maze';
  value: string | number;
}

/** One step a rule, look block or snippet performs. */
export interface Action {
  op: string;
  arg: unknown;
  cond?: Cond;
  /** Stop running the rest of this list after this step. */
  stop?: boolean;
}

export interface Rule {
  verbs?: string[];
  nouns?: string[];
  with?: string[];
  /** Every group must match either the first or the second noun. */
  either?: string[][];
  answers?: string[];
  dir?: string[];
  code?: string;
  digits?: number;
  noObj?: boolean;
  cond?: Cond;
  actions: Action[];
}

/** A rule, or "put that ruleset's rules here". */
export type RuleEntry = Rule | { include: string };

export interface Ruleset { cond?: Cond; rules: RuleEntry[] }

export interface Exit { to: string; cond?: Cond; otherwise?: string }

export interface Room {
  area: string;
  look: Action[];
  onEnter: Action[];
  include: string[];
  rules: RuleEntry[];
  exits: Record<string, Exit>;
  blocked?: string;
}

export interface Item { name: string; aliases: string[]; desc: string }

export interface Hint { id: string; cond?: Cond; lines: string[] }

/** A puzzle's settings. `type` picks the engine feature (see kinds/). */
export interface Puzzle { type: string; [key: string]: unknown }

export interface Chapter {
  n: number;
  title: string;
  blurb: string;
  par: number;
  start: { room: string; flags: string[]; inv: string[] };
  intro: string[];
  items: Record<string, Item>;
  snippets: Record<string, Action[]>;
  rulesets: Record<string, Ruleset>;
  rooms: Record<string, Room>;
  hints: Hint[];
  puzzles: Record<string, Puzzle>;
  win: { title?: string; lines: string[]; area?: string };
  solution: (string | { solve: string })[];
  /** The chapter's glyph, if it has one: what the player finds (see "Glyphs and seals" in docs/CHAPTER-FORMAT.md). The test-only `steps` and `after` are not kept. */
  glyph?: { mark: string; letter: string; found: string[] };
  /** Which layout of the chapter file this is (a chapter without `variants:` is one layout, "A"). */
  variant: { index: number; name: string; count: number };
}

/** What puzzle kinds and the interpreter hand to each other while a command runs. */
export interface Ctx {
  s: State;
  cmd: Command;
  out: Out;
  ch: Chapter;
  /** Run a list of actions. */
  run(actions: Action[] | undefined): void;
  /** Describe the room the player is in. */
  look(): void;
  /** Hand out the next hint (used by the quiz). */
  hint(): void;
  /** The FROZEN PATROL helper cheat is on: patrols do not move (src/eggs/cheats.ts). */
  frozen?: boolean;
}
