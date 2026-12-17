// The helper cheats: CHAPTER SKIP, NIGHT VISION and FROZEN PATROL. What each does in the engine,
// that none of them opens anything for good, and that ENTER stops after a helped win (docs/CHEATS-PLAN.md).

import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { CHEATS, byId, markHelped, trainerStep } from '../../src/eggs/cheats';
import { nightVision, step, intro } from '../../src/engine/game';
import { startChapter, chapterOf, LAST_CHAPTER } from '../../src/engine/chapters';
import { finishTurn, lockedAfterHelp, lockedLine } from '../../src/session';
import { isUnlocked, newProfile } from '../../src/profile';
import type { Line, State } from '../../src/engine/types';

const text = (l: Line[]) => l.map((x) => x.text).join('\n');
const source = (f: string) => readFileSync(f, 'utf8');

describe('the helpers', () => {
  it('are three, all helpers, with short names', () => {
    for (const id of ['skip', 'see', 'freeze']) {
      expect(byId(id)?.kind, id).toBe('helper');
      expect(byId(id)!.name.length, id).toBeLessThanOrEqual(16);
    }
    expect(CHEATS.filter((c) => c.kind === 'helper')).toHaveLength(3);
  });
  it('switching one on says games with it do not count', () => {
    expect(text(trainerStep(newProfile(0), 'trainer carrots')!.lines)).toContain('do not count');
  });
});

describe('NIGHT VISION', () => {
  it('lights chapter 1\'s cell, as the match would', () => {
    const s = startChapter(1, 0, 0);
    expect(text(intro(s))).toContain('pitch black');
    expect(nightVision(s)).toBe(true);
    expect(text(step(s, 'look'))).not.toContain('pitch black');
    expect(nightVision(s)).toBe(false); // already lit
  });
  it('works as a step option, and without it the cell stays dark', () => {
    const dark = startChapter(1, 0, 0);
    expect(text(step(dark, 'look'))).toContain('pitch black');
    const lit = startChapter(1, 0, 0);
    expect(text(step(lit, 'look', 0, { helpers: { see: true } }))).not.toContain('pitch black');
  });
  it('does nothing in a chapter with no dark ruleset', () => {
    for (let n = 2; n <= LAST_CHAPTER; n++) {
      const s = startChapter(n, 0, 0);
      if (chapterOf(s)?.rulesets.dark) continue;
      const before = JSON.stringify(s.flags);
      expect(nightVision(s), `chapter ${n}`).toBe(false);
      expect(JSON.stringify(s.flags)).toBe(before);
    }
  });
});

describe('FROZEN PATROL', () => {
  const yard = (): State => { const s = startChapter(2, 0); s.room = 'office'; step(s, 'open door'); return s; };
  it('chapter 2: frozen, the beam stays put and walking into it is safe', () => {
    const s = yard();
    const beam = s.beam;
    const out = text(step(s, 'n', 0, { helpers: { freeze: true } }));
    expect(out).not.toContain('SPOTTED');
    expect(s.beam).toBe(beam);
  });
  it('without it, the same step is spotted, as always', () => {
    expect(text(step(yard(), 'n'))).toContain('SPOTTED');
  });
});

describe('a helped win opens nothing', () => {
  const won = () => Object.assign(startChapter(1, 1000, 0), { mode: 'won' as const, finishedAt: 5000 });
  it('the next chapter stays locked, and ENTER is told so', () => {
    const p = newProfile(0);
    trainerStep(p, 'trainer statue');
    const run = won();
    markHelped(p, run);
    const lines: Line[] = [];
    expect(finishTurn(p, run, 'play', lines)).toBe(false);
    expect(isUnlocked(p, 2)).toBe(false);
    expect(lockedAfterHelp(p, run)).toBe(true);
    expect(text(lines)).toContain(lockedLine(run));
    expect(lockedLine(run)).toContain('Chapter 2 stays locked');
  });
  it('ENTER goes on when real progress had already opened the next chapter', () => {
    const p = newProfile(0);
    p.chapters[1] = { ...(p.chapters[1] ?? {}), done: true } as never;
    const run = won();
    run.helped = true;
    expect(lockedAfterHelp(p, run)).toBe(false);
  });
  it('an unhelped win is never stopped', () => {
    expect(lockedAfterHelp(newProfile(0), won())).toBe(false);
  });
  it('the screen asks before going on, and Continue in the menu too', () => {
    expect(source('src/main.ts')).toMatch(/if \(lockedAfterHelp\(profile, run\)\)/);
    expect(source('src/ui/pages.ts')).toContain('!lockedAfterHelp(app.profile, s)');
  });
});

describe('CHAPTER SKIP', () => {
  it('opens chapters in the menu only, and still asks for the disk', () => {
    const pages = source('src/ui/pages.ts');
    expect(pages).toContain("const open = g.unlocked || isOn(app.profile, 'skip')");
    // The disk check is untouched: a chapter on a disk not owned still shows as that disk.
    expect(pages).toContain('const noDisk = open && !g.owned');
  });
  it('the helpers reach the engine only outside the daily disk and the weekly challenge', () => {
    const main = source('src/main.ts');
    expect(main).toContain("helpers: { see: cheating('see'), freeze: cheating('freeze') }");
    expect(main).toMatch(/const cheating = \(id: string\) => isOn\(profile, id\) && !\(mode === 'game' && \(weekly \|\| run\?\.chapter === DAILY_CHAPTER\)\)/);
  });
});
