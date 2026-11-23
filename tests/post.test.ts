import { describe, it, expect } from 'vitest';
import { postSteps, type PostStep } from '../src/ui/post';
import { BIOS_DEFAULTS, fixProfile } from '../src/profile';

const lines = (steps: PostStep[]) => steps.flatMap((s) => ('line' in s ? s.line.split('\n') : []));

describe('power-on self test', () => {
  it('never draws a line wider than the screen, from phones in split screen to desktops', () => {
    for (let cols = 20; cols <= 120; cols++) {
      for (const bios of [BIOS_DEFAULTS, { quickPost: true, floppySeek: false, bootFromA: true }]) {
        // Boxes must never wrap. Plain text may wrap only on very narrow screens.
        const tooWide = lines(postSteps(cols, bios)).filter((l) => l.length > cols && (cols >= 30 || /^\s*[╔║╟╚┌│└]/.test(l)));
        expect(tooWide, `at ${cols} columns`).toEqual([]);
      }
    }
  });

  it('offers SETUP on the DEL screen', () => {
    const del = postSteps(80, BIOS_DEFAULTS).find((s) => 'line' in s && s.del);
    expect(del && 'line' in del && del.line).toContain('<DEL>');
  });

  it('Quick POST skips the video card screen', () => {
    const slow = lines(postSteps(80, BIOS_DEFAULTS)).join('\n');
    const quick = lines(postSteps(80, { ...BIOS_DEFAULTS, quickPost: true })).join('\n');
    expect(slow).toContain('VGA BIOS');
    expect(quick).not.toContain('VGA BIOS');
  });

  it('Boot Sequence A,C stops at "Non-System disk" until a key is pressed', () => {
    const steps = postSteps(80, { ...BIOS_DEFAULTS, bootFromA: true });
    expect(lines(steps)).toContain('Non-System disk or disk error');
    expect(steps.some((s) => 'waitKey' in s)).toBe(true);
    expect(postSteps(80, BIOS_DEFAULTS).some((s) => 'waitKey' in s)).toBe(false);
  });

  it('old profiles get the BIOS defaults', () => {
    const p = fixProfile({ v: 1, name: 'X', settings: { sound: true } } as never);
    expect(p.settings.bios).toEqual(BIOS_DEFAULTS);
  });
});
