// The silly boot (a trainer toy): what the PC plays instead of its beep, its floppy check and its CD drive.
// All made on the fly, and the tune is our own. The caller checks the sound setting first.

import { audio } from '../sound';

const safe = (f: () => void) => { try { f(); } catch { /* no audio available */ } };

function voice(type: OscillatorType, at: number, dur: number, vol: number, freqs: [number, number][], wobble = 0) {
  const ctx = audio();
  const t = ctx.currentTime + 0.02 + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const b = ctx.createBiquadFilter();
  o.type = type;
  b.type = 'bandpass';
  b.frequency.value = 1100;
  b.Q.value = 0.7;
  o.frequency.setValueAtTime(freqs[0][1], t);
  for (const [s, f] of freqs.slice(1)) o.frequency.exponentialRampToValueAtTime(f, t + s);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.setValueAtTime(vol, t + Math.max(0.03, dur - 0.05));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (wobble) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 7;
    depth.gain.value = wobble;
    lfo.connect(depth).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + dur);
  }
  o.connect(b).connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** A short fanfare on a kazoo, and it misses the last note. */
export function kazoo() {
  safe(() => {
    const tune: [number, number, number][] = [[0, 392, 0.14], [0.17, 392, 0.14], [0.34, 494, 0.14], [0.51, 440, 0.2], [0.75, 587, 0.5]];
    for (const [at, f, dur] of tune) voice('sawtooth', at, dur, 0.06, [[0, f * 0.94], [0.04, f]], f * 0.02);
    voice('sawtooth', 1.3, 0.45, 0.06, [[0, 587], [0.4, 330]], 14);
  });
}

/** The floppy drive: boing, boing. */
export function boing(from = 0) {
  safe(() => {
    for (const at of [0, 0.35]) voice('triangle', from / 1000 + at, 0.3, 0.12, [[0, 180], [0.06, 520], [0.14, 240], [0.22, 420], [0.3, 200]]);
  });
}

/** The CD drive: a slide whistle, up and down again. */
export function slideWhistle(from = 0) {
  safe(() => voice('sine', from / 1000, 1.3, 0.07, [[0, 500], [0.6, 1700], [1.3, 380]], 12));
}
