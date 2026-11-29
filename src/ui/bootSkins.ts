// Alternate boot screens (a shop cosmetic): the same power-on sequence, but the
// PC announces a different year and processor. Only text changes; the timing and
// the sound are the same, so the boot works exactly as it always did.

import type { PostStep } from './post';

interface Skin { year: string; date: string; speed: string; cpuBox: string }

const SKINS: Record<string, Skin> = {
  pentium: { year: '1995', date: '03/14/95', speed: '90MHz P54C CPU', cpuBox: 'Pentium ' },
  '286': { year: '1988', date: '06/21/88', speed: '12MHz 286 CPU', cpuBox: '80286   ' },
};

/** The power-on steps for boot screen `id` ('default' leaves them alone). */
export function skinSteps(steps: PostStep[], id: string): PostStep[] {
  const k = SKINS[id];
  if (!k) return steps;
  const fix = (t: string) => t
    .replace('(C)1992', `(C)${k.year}`)
    .replace('08/08/93', k.date)
    .replace('11/11/92', k.date)
    .replace('80486DX2', k.cpuBox)
    .replace('66MHz DX2 CPU', k.speed)
    .replace('1985-1992', `1985-${k.year}`);
  return steps.map((s) => ('line' in s ? { ...s, line: fix(s.line) } : s));
}
