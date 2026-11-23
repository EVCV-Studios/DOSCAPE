// Golden-transcript harness.
//
// It only uses the engine's PUBLIC functions (newState, startChapter, step,
// intro, statusFor, promptFor, solvePuzzle, stage, rankFor), so the very same
// code ran against the old hand-written engine (to make the golden files) and
// runs against the data-driven engine (to prove it plays identically).
//
// Time is fixed (`now` = 1000) and nothing in the engine is random.

import { step, intro, statusFor, promptFor, solvePuzzle, stage, rankFor, type State, type Line } from '../../src/engine/game';

export const NOW = 1000;

/** One thing a script can do. A plain string is a typed command. */
export type Cmd = string | { solve: string } | { intro: true };

export type Rec = [kind: string, text: string];
export const rec = (lines: Line[]): Rec[] => lines.map((l) => [l.kind, l.text]);

/** The state as plain JSON, minus the clock (so runs are comparable). */
export function clean(s: State): Record<string, unknown> {
  const { startedAt: _a, finishedAt, ...rest } = JSON.parse(JSON.stringify(s)) as Record<string, unknown> & { startedAt: number; finishedAt: number };
  return { ...rest, finished: finishedAt > 0 };
}

/** What changed between two cleaned states (new value of every changed top-level key). */
export function delta(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const d: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) d[k] = b[k] ?? null;
  }
  return d;
}

export const statusLine = (s: State) => statusFor(s).join(' | ');

function exec(s: State, c: Cmd): { label: string; lines: Line[] } {
  if (typeof c === 'string') return { label: c, lines: step(s, c, NOW) };
  if ('solve' in c) return { label: `#solve ${c.solve}`, lines: solvePuzzle(s, c.solve as never) };
  return { label: '#intro', lines: intro(s) };
}

export interface Step {
  c: string;
  l: Rec[];
  s: Record<string, unknown>;
  a: string;
  p: string;
}

export interface Transcript {
  init: { state: Record<string, unknown>; status: string; prompt: string; intro: Rec[] };
  steps: Step[];
  final: { state: Record<string, unknown>; stage: string; rank: string };
}

/** Run a script from `s`, recording everything the player could see or save. */
export function transcript(s: State, cmds: Cmd[]): Transcript {
  const init = { state: clean(s), status: statusLine(s), prompt: promptFor(s), intro: rec(intro(s)) };
  let prev = init.state;
  const steps: Step[] = [];
  for (const c of cmds) {
    const { label, lines } = exec(s, c);
    const now = clean(s);
    steps.push({ c: label, l: rec(lines), s: delta(prev, now), a: statusLine(s), p: promptFor(s) });
    prev = now;
  }
  return { init, steps, final: { state: clean(s), stage: stage(s), rank: rankFor(s) } };
}

/** Compact JSON: one line per step, so a diff points at the exact command. */
export function format(t: unknown): string {
  const x = t as Transcript;
  if (!x || !('steps' in x)) return JSON.stringify(t) + '\n';
  const body = x.steps.map((st) => '    ' + JSON.stringify(st)).join(',\n');
  return `{\n  "init": ${JSON.stringify(x.init)},\n  "steps": [\n${body}\n  ],\n  "final": ${JSON.stringify(x.final)}\n}\n`;
}

// ── Sweeps ──────────────────────────────────────────────────────────────
// A sweep runs a long list of commands, each on a fresh copy of a prepared
// state, and stores every distinct result once (a table) plus one table index
// per command. That keeps the file small while still holding the full output.

export interface Sweep {
  lists: Record<string, string[]>;
  table: unknown[];
  fixtures: Record<string, FixtureRec>;
}

export interface FixtureRec {
  list: string; // which command list was used
  state: Record<string, unknown>;
  stage: string;
  status: string;
  prompt: string;
  rank: string;
  intro0: Rec[];
  intro1: Rec[];
  slide: { l: Rec[]; s: Record<string, unknown> };
  wires: { l: Rec[]; s: Record<string, unknown> };
  runs: string; // one table index per command, base 36, comma separated
}

export function sweep(fixtures: Record<string, State>, lists: Record<string, string[]>, pick: (name: string) => string): Sweep {
  const table: unknown[] = [];
  const index = new Map<string, number>();
  const intern = (value: unknown) => {
    const key = JSON.stringify(value);
    let i = index.get(key);
    if (i === undefined) { i = table.length; index.set(key, i); table.push(value); }
    return i;
  };
  const out: Record<string, FixtureRec> = {};
  for (const [name, base] of Object.entries(fixtures)) {
    const list = pick(name);
    const runs: string[] = [];
    for (const c of lists[list]) {
      const s: State = structuredClone(base);
      const before = clean(s);
      const lines = step(s, c, NOW);
      runs.push(intern([rec(lines), delta(before, clean(s))]).toString(36));
    }
    const state = clean(base);
    const solved = (id: string) => {
      const s: State = structuredClone(base);
      const lines = solvePuzzle(s, id as never);
      return { l: rec(lines), s: delta(state, clean(s)) };
    };
    out[name] = {
      list,
      state,
      stage: stage(base),
      status: statusLine(base),
      prompt: promptFor(base),
      rank: rankFor(base),
      intro0: rec(intro({ ...structuredClone(base), moves: 0 })),
      intro1: rec(intro({ ...structuredClone(base), moves: 7 })),
      slide: solved('slide'),
      wires: solved('wires'),
      runs: runs.join(','),
    };
  }
  return { lists, table, fixtures: out };
}

export function formatSweep(sw: Sweep): string {
  const fx = Object.entries(sw.fixtures).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n');
  const table = sw.table.map((t) => '    ' + JSON.stringify(t)).join(',\n');
  const lists = Object.entries(sw.lists).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n');
  return `{
  "lists": {
${lists}
  },
  "table": [
${table}
  ],
  "fixtures": {
${fx}
  }
}
`;
}
