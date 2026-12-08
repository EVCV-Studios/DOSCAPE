// Plays the modem's connect sequence (DIALING, RING, CONNECT 2400) one line at
// a time, so the BBS answers like a real modem instead of all at once. The
// board itself is pure (src/eggs/bbs.ts); this is only the pacing.

import type { Line } from '../../engine/types';
import type { TimedLine } from '../../eggs/bbs';

export interface PlayOpts {
  /** Print one line on the terminal. */
  print(line: Line): void;
  /** Skip the pauses (speed setting "instant", reduced motion, or a key press). */
  instant?: boolean;
  /** Return true to cut the wait short (the player pressed a key). */
  aborted?(): boolean;
}

/** Wait `ms`, but come back at once when `aborted()` turns true (checked every 40 ms). */
async function pause(ms: number, aborted?: () => boolean): Promise<void> {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (aborted?.()) return;
    await new Promise<void>((r) => window.setTimeout(r, Math.min(40, Math.max(0, end - performance.now()))));
  }
}

/** Resolves when every line is printed. A key or tap (aborted) prints the rest at once. */
export async function playTimed(seq: TimedLine[], o: PlayOpts): Promise<void> {
  for (const t of seq) {
    if (!o.instant && !o.aborted?.()) await pause(t.ms, o.aborted);
    o.print({ text: t.text, kind: t.kind ?? 'text' });
  }
}
