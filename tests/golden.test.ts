/// <reference types="node" />
// Golden transcripts: the acceptance oracle for the chapter-data engine.
//
// tests/golden/*.json was recorded from the ORIGINAL hand-written engine. These
// tests replay the same scripts and demand identical output: same text, same
// line kinds, same order, same state after every command.
//
// Do NOT regenerate the files after changing the engine; that would defeat the
// purpose. (Regenerating is only for when scenarios change on purpose:
//   GOLDEN=generate npx vitest run tests/golden.test.ts   writes missing files
//   GOLDEN=overwrite npx vitest run tests/golden.test.ts  replaces existing ones)
// Either way tests/golden/MANIFEST.json (sha256 of every golden file) is NOT updated, so
// tests/golden-manifest.test.ts fails until the manifest is edited by hand on purpose.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { newState, type State } from '../src/engine/game';
import { startChapter } from '../src/engine/chapters';
import { transcript, format, sweep, formatSweep, type Transcript, type Sweep } from './golden/harness';
import {
  CH1_OPTIMAL, CH2_OPTIMAL, CH1_HINTS, CH2_HINTS, RESTORED, FIXTURES_CH1, FIXTURES_CH2, SWEEP_CMDS, QUIZ_CMDS,
} from './golden/scenarios';
import { CH1_MESSY, CH2_MESSY } from './golden/messy';

const DIR = path.join(__dirname, 'golden');
const MODE = process.env.GOLDEN ?? '';

/** Load a golden file, or (in generate mode) write it first. */
function golden<T>(name: string, make: () => string): T {
  const file = path.join(DIR, `${name}.json`);
  if ((MODE === 'generate' && !fs.existsSync(file)) || MODE === 'overwrite') {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(file, make());
  }
  if (!fs.existsSync(file)) throw new Error(`Missing golden file ${name}.json. It must come from the original engine.`);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function same(actual: unknown, expected: unknown) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

function checkTranscript(name: string, start: () => State, cmds: Parameters<typeof transcript>[1]) {
  it(`${name} plays exactly as recorded`, () => {
    const actual = transcript(start(), cmds);
    const want = golden<Transcript>(name, () => format(actual));
    expect(actual.init, `${name}: start of run`).toEqual(want.init);
    expect(actual.steps.length).toBe(want.steps.length);
    for (let i = 0; i < want.steps.length; i++) {
      if (!same(actual.steps[i], want.steps[i])) {
        // Show only the first difference, with the command that caused it.
        expect(actual.steps[i], `${name}: step ${i} "${want.steps[i].c}"`).toEqual(want.steps[i]);
      }
    }
    expect(actual.final, `${name}: end of run`).toEqual(want.final);
  });
}

function checkSweep(name: string, fixtures: Record<string, State>) {
  it(`${name}: every command on every prepared state matches`, () => {
    const actual = sweep(fixtures, { main: SWEEP_CMDS, quiz: QUIZ_CMDS }, (f) => (f.startsWith('quiz_') ? 'quiz' : 'main'));
    const want = golden<Sweep>(name, () => formatSweep(actual));
    expect(Object.keys(actual.fixtures)).toEqual(Object.keys(want.fixtures));
    const bad: string[] = [];
    for (const [fname, w] of Object.entries(want.fixtures)) {
      const a = actual.fixtures[fname];
      for (const key of ['list', 'state', 'stage', 'status', 'prompt', 'rank', 'intro0', 'intro1', 'slide', 'wires'] as const) {
        if (!same(a[key], w[key])) bad.push(`${fname}: ${key}\n   want ${JSON.stringify(w[key])}\n   got  ${JSON.stringify(a[key])}`);
      }
      const ar = a.runs.split(','), wr = w.runs.split(',');
      const cmds = want.lists[w.list];
      if (ar.length !== wr.length) bad.push(`${fname}: ${ar.length} runs, wanted ${wr.length}`);
      for (let i = 0; i < wr.length && bad.length < 12; i++) {
        const wt = parseInt(wr[i], 36), at = parseInt(ar[i], 36);
        if (!same(actual.table[at], want.table[wt])) {
          bad.push(`${fname}: "${cmds[i]}"
   want ${JSON.stringify(want.table[wt])}
   got  ${JSON.stringify(actual.table[at])}`);
        }
      }
    }
    expect(bad.slice(0, 12).join('\n'), 'differences').toBe('');
  }, 30_000); // thousands of commands: give slow machines and busy CI runners room
}

describe('golden: scripted runs', () => {
  checkTranscript('ch1-optimal', () => newState(0), CH1_OPTIMAL);
  checkTranscript('ch2-optimal', () => startChapter(2, 0), CH2_OPTIMAL);
  checkTranscript('ch1-messy', () => newState(0), CH1_MESSY);
  checkTranscript('ch2-messy', () => startChapter(2, 0), CH2_MESSY);
  checkTranscript('ch1-hints', () => newState(0), CH1_HINTS);
  checkTranscript('ch2-hints', () => startChapter(2, 0), CH2_HINTS);
});

describe('golden: saves written by the old engine keep working', () => {
  for (const [name, r] of Object.entries(RESTORED)) {
    checkTranscript(`restored-${name}`, () => structuredClone(r.state), r.cmds);
  }
});

describe('golden: sweeps', () => {
  checkSweep('sweep-ch1', FIXTURES_CH1);
  checkSweep('sweep-ch2', FIXTURES_CH2);
});
