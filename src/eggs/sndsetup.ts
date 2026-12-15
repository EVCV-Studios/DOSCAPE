// C:\SOUND\SNDSETUP.EXE: the sound card setup everyone remembers (see "Going fully retro" in docs/CHEATS-PLAN.md).
// Pick an IRQ, then a DMA channel, and a test chord plays. Whatever you pick, the card works perfectly.
// Pure: one typed line in, the lines to print out. While it runs, it owns the DOS prompt, like the BBS.
// Not a cheat or a secret, and it never changes a setting or a save.

import type { Line } from '../engine/types';
import { BRAND } from '../brand';

export const IRQS: readonly number[] = [2, 5, 7, 10];
export const DMAS: readonly number[] = [0, 1, 3];
/** The setting every manual printed. */
export const TEXTBOOK = { irq: 5, dma: 1 } as const;

export interface SndState { step: 'irq' | 'dma'; irq?: number }

export interface SndResult {
  /** Still asking, or null when setup is over. */
  state: SndState | null;
  lines: Line[];
  /** Play the test chord, then print `after`. */
  test?: true;
  after?: Line[];
}

const out = (text: string, kind: Line['kind'] = 'text'): Line => ({ text, kind });
const card = () => `${BRAND.maker.toUpperCase()}-SOUND 16`;

export function sndStart(): { state: SndState; lines: Line[] } {
  return {
    state: { step: 'irq' },
    lines: [
      out(`${card()} SETUP`, 'sys'),
      out(''),
      out('Port 220 found.'),
      out(''),
      out(`Pick an interrupt (IRQ): ${IRQS.join(', ')}`),
      out('Type Q to give up.', 'dim'),
    ],
  };
}

/** The prompt while setup is asking. */
export const sndPrompt = (s: SndState) => (s.step === 'irq' ? 'IRQ? ' : 'DMA? ');

/** One line typed while setup is asking. `soundOn`: the game's sound setting, so the verdict can admit nobody heard a thing. */
export function sndStep(s: SndState, text: string, soundOn: boolean): SndResult {
  const t = text.trim().toUpperCase();
  if (t === 'Q' || t === 'QUIT' || t === 'EXIT') return { state: null, lines: [out('Setup cancelled. Nothing was changed.')] };
  if (!t) return { state: s, lines: [] };
  const n = /^\d{1,2}$/.test(t) ? Number(t) : NaN;
  if (s.step === 'irq') {
    if (!IRQS.includes(n)) return { state: s, lines: [out(`Type ${IRQS.slice(0, -1).join(', ')} or ${IRQS[IRQS.length - 1]}. (Or Q.)`)] };
    return { state: { step: 'dma', irq: n }, lines: [out(`Pick a DMA channel: ${DMAS.slice(0, -1).join(', ')} or ${DMAS[DMAS.length - 1]}`)] };
  }
  if (!DMAS.includes(n)) return { state: s, lines: [out(`Type ${DMAS.slice(0, -1).join(', ')} or ${DMAS[DMAS.length - 1]}. (Or Q.)`)] };
  const irq = s.irq ?? TEXTBOOK.irq;
  const textbook = irq === TEXTBOOK.irq && n === TEXTBOOK.dma;
  return {
    state: null,
    lines: [out(''), out(`Testing A220 I${irq} D${n}...`)],
    test: true,
    after: [
      out('Your sound card works perfectly.'),
      ...(soundOn
        ? textbook ? [] : [out('(Any setting works. It always did.)', 'dim')]
        : [out('Sound is off in Settings, so you', 'dim'), out('heard nothing. It works perfectly.', 'dim')]),
    ],
  };
}
