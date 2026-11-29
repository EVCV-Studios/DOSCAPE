// Limits and reserved names for chapter files.
//
// Chapters can arrive from outside the app (downloaded disks), so the checker
// refuses anything oversized or odd before the game tries to play it. Every
// limit is far above what a real chapter needs (chapters 1 and 2 use a small
// fraction of each). They are listed in docs/CHAPTER-FORMAT.md.
//
// This file is plain constants: it runs in the build and in the browser.

export const LIMITS = {
  /** The whole chapter, written out as JSON. */
  chapterChars: 1_000_000,
  /** The chapter file as text (YAML), checked by the build before it is even read. */
  fileChars: 2_000_000,

  // Text
  /** One message, description or hint line. */
  text: 2000,
  /** An id (room, item, flag, puzzle, snippet, ruleset, word list, hint). */
  id: 64,
  /** One word a player might type, or a short name in a puzzle. */
  word: 40,
  /** One `if` condition. */
  cond: 500,
  /** One command in `solution`. */
  command: 200,
  /** Spaces in `{digits|N}`. */
  padding: 20,
  /** Blank lines in one `gap`. */
  gap: 20,

  // Counts
  rooms: 500,
  items: 500,
  snippets: 500,
  rulesets: 100,
  puzzles: 100,
  wordLists: 200,
  hints: 200,
  hintLines: 30,
  /** Rules in one room or ruleset. */
  rulesEach: 500,
  /** Rules in the whole chapter. */
  rulesTotal: 5000,
  /** Actions in one list. */
  actions: 200,
  /** Lines in one `say` or description. */
  lines: 200,
  /** Entries in a word list, `verbs`, `start.flags`, and other short lists. */
  list: 200,
  aliases: 50,
  verbs: 20,
  extraVerbs: 50,
  eitherGroups: 5,
  intro: 50,
  startInv: 100,
  startFlags: 500,
  /** Named values in one chapter layout (`variants:`). */
  variantValues: 100,
  solution: 5000,
  /** Digits in a code. */
  code: 12,

  // Puzzles
  slideTileW: 40,
  slideTileH: 20,
  wiresW: 8,
  wiresH: 8,
  /** Search steps spent proving a wiring grid can be solved. */
  wiresSteps: 200_000,
  mazeRoute: 100,
  mazeLost: 20,
  quizQuestions: 50,
  quizAnswers: 20,
  quizQuit: 20,
  patrolCycle: 100,
  patrolRooms: 100,
};

/**
 * Names that mean something special to the language itself ("constructor",
 * "toString", "__proto__" ...). Reading one of them from an ordinary object
 * gives back something inherited rather than what the chapter stored, so no
 * chapter may use them as an id.
 */
export const RESERVED_NAMES: ReadonlySet<string> = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype']);

/** Hint stage ids that the game uses itself. */
export const RESERVED_HINT_IDS: ReadonlySet<string> = new Set([...RESERVED_NAMES, 'won', 'none']);
