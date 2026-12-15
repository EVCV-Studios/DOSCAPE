import { describe, expect, it } from 'vitest';
import { readPower, scandiskDue, scandiskLines, shutdownLines, SAFE_TEXT, SCAN_REST_MS } from '../../src/eggs/power';
import { sndStart, sndStep, sndPrompt, IRQS, DMAS } from '../../src/eggs/sndsetup';
import { dosStep, HELP, RESERVED_COMMANDS } from '../../src/engine/dos';

const PHONE = 38;

describe('the power log', () => {
  it('counts anything missing or damaged as switched off', () => {
    expect(readPower(null)).toEqual({ on: false, scan: null });
    expect(readPower('not json')).toEqual({ on: false, scan: null });
    expect(readPower('{"on":"yes","scan":"x"}')).toEqual({ on: false, scan: null });
    expect(readPower('{"on":true,"scan":5}')).toEqual({ on: true, scan: 5 });
  });

  it('runs SCANDISK only after a start that was never shut down, and not again too soon', () => {
    const now = 10 * SCAN_REST_MS;
    expect(scandiskDue({ on: false, scan: null }, now)).toBe(false);
    expect(scandiskDue({ on: true, scan: null }, now)).toBe(true);
    expect(scandiskDue({ on: true, scan: now - 1000 }, now)).toBe(false);
    expect(scandiskDue({ on: true, scan: now - SCAN_REST_MS }, now)).toBe(true);
    expect(scandiskDue({ on: true, scan: now + 1000 }, now)).toBe(true); // a clock set back never stops it for good
  });
});

describe('SCANDISK and SHUTDOWN text', () => {
  it('fits a phone and finds no problems', () => {
    for (const dirty of [true, false]) {
      const lines = scandiskLines(dirty);
      for (const l of lines) expect(l.text.length, l.text).toBeLessThanOrEqual(PHONE);
      expect(lines.some((l) => l.text.includes('found no problems'))).toBe(true);
      expect(lines.some((l) => l.text.includes('not shut down'))).toBe(dirty);
      expect(lines.some((l) => l.text.includes('real device is fine'))).toBe(dirty);
    }
    for (const l of [...shutdownLines().map((x) => x.text), ...SAFE_TEXT]) expect(l.length).toBeLessThanOrEqual(PHONE);
  });
});

describe('the DOS drive', () => {
  it('runs SCANDISK and SHUTDOWN from any folder', () => {
    for (const cwd of [[], ['GAMES']]) {
      expect(dosStep(cwd, 'scandisk').launch).toBe('scandisk');
      expect(dosStep(cwd, 'SHUTDOWN').launch).toBe('shutdown');
    }
    expect(RESERVED_COMMANDS).toEqual(expect.arrayContaining(['SCANDISK', 'SHUTDOWN']));
    expect(HELP.join('\n')).toMatch(/SHUTDOWN/);
  });

  it('keeps SNDSETUP in C:\\SOUND, to be found', () => {
    expect(dosStep([], 'sndsetup').launch).toBeUndefined();
    expect(dosStep(['SOUND'], 'sndsetup').launch).toBe('sndsetup');
    expect(dosStep([], 'sound\\sndsetup.exe').launch).toBe('sndsetup');
    const readme = dosStep(['SOUND'], 'type readme.txt').lines;
    expect(readme.length).toBeGreaterThan(3);
    for (const l of readme) expect(l.text.length).toBeLessThanOrEqual(PHONE);
  });
});

describe('SNDSETUP', () => {
  it('asks for an IRQ, then a DMA, then says the card works perfectly', () => {
    let { state, lines } = sndStart();
    for (const l of lines) expect(l.text.length).toBeLessThanOrEqual(PHONE);
    expect(sndPrompt(state)).toBe('IRQ? ');
    let r = sndStep(state, '9', true);
    expect(r.state).toEqual(state);
    expect(r.lines[0].text).toMatch(/Type 2, 5, 7 or 10/);
    r = sndStep(state, '7', true);
    state = r.state!;
    expect(sndPrompt(state)).toBe('DMA? ');
    expect(sndStep(state, '2', true).state).toEqual(state);
    r = sndStep(state, '3', true);
    expect(r.state).toBeNull();
    expect(r.test).toBe(true);
    expect(r.lines.map((l) => l.text)).toContain('Testing A220 I7 D3...');
    expect(r.after![0].text).toBe('Your sound card works perfectly.');
  });

  it('works perfectly whatever is picked, and owns up when sound is off', () => {
    for (const irq of IRQS) for (const dma of DMAS) {
      const r = sndStep(sndStep(sndStart().state, String(irq), true).state!, String(dma), true);
      expect(r.after![0].text).toBe('Your sound card works perfectly.');
      expect(r.after!.length).toBe(irq === 5 && dma === 1 ? 1 : 2);
    }
    const off = sndStep({ step: 'dma', irq: 5 }, '1', false);
    expect(off.after!.some((l) => l.text.includes('Sound is off'))).toBe(true);
  });

  it('gives up on Q, and waits on an empty line', () => {
    const s = sndStart().state;
    expect(sndStep(s, '', true)).toEqual({ state: s, lines: [] });
    const q = sndStep(s, 'q', true);
    expect(q.state).toBeNull();
    expect(q.lines[0].text).toMatch(/cancelled/);
  });
});
