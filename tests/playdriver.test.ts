// A driver for blind play-testing: plays a chapter from a list of typed commands and writes what a
// player would see to a text file. Does nothing in a normal test run.
//
//   PLAY_CH=5 PLAY_SEED=0 PLAY_FILE=cmds.txt PLAY_OUT=out.txt npx vitest run tests/playdriver.test.ts
//
// PLAY_FILE: one command per line, exactly as a player would type it. A line "#solve <id>" stands for
// solving the on-screen visual puzzle <id> (the slide, wires... boards), which the text screen cannot do.
// PLAY_SEED picks the layout (0 is layout A). The output shows each command, what the game printed,
// the status line, and, when a visual puzzle opens, its type and on-screen settings.

import { it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { startChapter } from '../src/engine/chapters';
import { step, intro, statusFor, solvePuzzle, puzzleConfig, type Line } from '../src/engine/game';

const file = process.env.PLAY_FILE;

it.runIf(!!file)('play-test driver', () => {
  const ch = Number(process.env.PLAY_CH ?? 1);
  const s = startChapter(ch, 1000, Number(process.env.PLAY_SEED ?? 0));
  const out: string[] = [];
  let open = ''; // the visual puzzle the last command put on screen: only it can be "solved"
  const show = (lines: Line[]) => {
    for (const l of lines) {
      const m = /\u0000PUZZLE:(\w[\w-]*)/.exec(l.text);
      if (m) open = m[1];
      if (m) out.push(`[VISUAL PUZZLE "${m[1]}" opens on screen: ${JSON.stringify(puzzleConfig(s, m[1]))}]`);
      else out.push(l.kind === 'text' || l.kind === 'title' ? l.text : `${l.text}`);
    }
  };
  show(intro(s));
  const cmds = readFileSync(file!, 'utf8').split(/\r?\n/).map((c) => c.trim()).filter(Boolean);
  for (const c of cmds) {
    out.push('', `> ${c}`);
    const id = c.startsWith('#solve ') ? c.slice(7).trim() : null;
    if (id !== null && id !== open) out.push(`[DRIVER: puzzle "${id}" is not on screen; open it first]`);
    else if (id !== null) show(solvePuzzle(s, id as never));
    else { open = ''; show(step(s, c, 2000)); }
    out.push(`   [${statusFor(s).join(' | ')}${s.mode === 'won' ? ' | CHAPTER WON' : ''}]`);
  }
  writeFileSync(process.env.PLAY_OUT ?? 'play-out.txt', out.join('\n') + '\n');
});
