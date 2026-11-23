// The noises of an old PC starting up, made on the fly with Web Audio
// (no sound files): power supply thump, fan, hard disk spin-up and seek
// chatter, the floppy drives' stepper "brrrt", the CD-ROM spinning up.

import { audio } from './sound';

let noiseBuf: AudioBuffer | null = null;
let running: { stop(fadeS: number): void }[] = [];

function noise(ctx: AudioContext) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  return s;
}

function filter(ctx: AudioContext, type: BiquadFilterType, f: number, q = 1) {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}

/** A short burst of filtered noise: a click, tick or thunk. */
function tick(ctx: AudioContext, at: number, f: number, vol: number, ms: number, q = 2) {
  const src = noise(ctx);
  const bp = filter(ctx, 'bandpass', f, q);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(at, Math.random() * 0.5);
  src.stop(at + ms / 1000 + 0.01);
}

/** Something that keeps going (fan, spinning platters) until stopped. */
function keep(nodes: AudioScheduledSourceNode[], gain: GainNode) {
  const h = {
    stop(fadeS: number) {
      const ctx = audio();
      const t = ctx.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + fadeS);
      nodes.forEach((n) => n.stop(t + fadeS + 0.05));
      running = running.filter((r) => r !== h);
    },
  };
  running.push(h);
  return h;
}

const safe = (f: () => void) => { try { f(); } catch { /* no audio */ } };

/** Power switch: a thump, the fan starts, the hard disk spins up. */
export function powerOn() {
  safe(() => {
    const ctx = audio();
    const t = ctx.currentTime;

    // Relay + power supply thump.
    tick(ctx, t, 1800, 0.12, 25, 1);
    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.frequency.setValueAtTime(70, t);
    thump.frequency.exponentialRampToValueAtTime(35, t + 0.25);
    tg.gain.setValueAtTime(0.25, t);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    thump.connect(tg).connect(ctx.destination);
    thump.start(t);
    thump.stop(t + 0.32);

    // Fan: soft rushing air.
    const fan = noise(ctx);
    const fg = ctx.createGain();
    fg.gain.setValueAtTime(0.0001, t);
    fg.gain.exponentialRampToValueAtTime(0.035, t + 1.2);
    fan.connect(filter(ctx, 'lowpass', 420, 0.7)).connect(fg).connect(ctx.destination);
    fan.start(t);
    keep([fan], fg);

    // Hard disk: the motor winds up to speed with a rising hum and whine.
    const motor = ctx.createOscillator();
    motor.type = 'sawtooth';
    motor.frequency.setValueAtTime(8, t + 0.3);
    motor.frequency.exponentialRampToValueAtTime(60, t + 3.5);
    const whine = ctx.createOscillator();
    whine.frequency.setValueAtTime(150, t + 0.3);
    whine.frequency.exponentialRampToValueAtTime(1200, t + 3.5);
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(0.0001, t);
    mg.gain.exponentialRampToValueAtTime(0.05, t + 2);
    mg.gain.exponentialRampToValueAtTime(0.025, t + 5);
    const wg = ctx.createGain();
    wg.gain.value = 0.08;
    motor.connect(filter(ctx, 'lowpass', 300, 1)).connect(mg);
    whine.connect(wg).connect(mg);
    mg.connect(ctx.destination);
    motor.start(t + 0.3);
    whine.start(t + 0.3);
    keep([motor, whine], mg);
  });
}

/** Hard disk seek chatter for `ms` milliseconds. */
export function seek(ms = 600, from = 0) {
  safe(() => {
    const ctx = audio();
    let t = ctx.currentTime + from / 1000;
    const end = t + ms / 1000;
    while (t < end) {
      tick(ctx, t, 2200 + Math.random() * 1600, 0.05 + Math.random() * 0.05, 6 + Math.random() * 8, 3);
      t += 0.02 + Math.random() * (Math.random() < 0.2 ? 0.18 : 0.06);
    }
  });
}

/** A floppy drive checks itself: motor on, head steps out and back. */
export function floppy(from = 0) {
  safe(() => {
    const ctx = audio();
    const t0 = ctx.currentTime + from / 1000;
    // Motor hum.
    const m = noise(ctx);
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(0.0001, t0);
    mg.gain.exponentialRampToValueAtTime(0.03, t0 + 0.1);
    mg.gain.setValueAtTime(0.03, t0 + 0.9);
    mg.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.1);
    m.connect(filter(ctx, 'bandpass', 160, 2)).connect(mg).connect(ctx.destination);
    m.start(t0);
    m.stop(t0 + 1.15);
    // Stepper motor: quick runs of steps out, then back ("brrrt-brrrt").
    for (const [start, steps] of [[0.15, 14], [0.5, 14]] as const) {
      for (let k = 0; k < steps; k++) tick(ctx, t0 + start + k * 0.011, 600, 0.12, 9, 2.5);
    }
  });
}

/** The CD-ROM spins up and down again. */
export function cdrom(from = 0) {
  safe(() => {
    const ctx = audio();
    const t = ctx.currentTime + from / 1000;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(1500, t + 1.4);
    o.frequency.exponentialRampToValueAtTime(400, t + 2.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.02, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    const air = noise(ctx);
    const ag = ctx.createGain();
    ag.gain.setValueAtTime(0.0001, t);
    ag.gain.exponentialRampToValueAtTime(0.03, t + 1);
    ag.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    o.connect(g).connect(ctx.destination);
    air.connect(filter(ctx, 'bandpass', 900, 0.8)).connect(ag).connect(ctx.destination);
    o.start(t); o.stop(t + 2.7);
    air.start(t); air.stop(t + 2.7);
    // The tray clunk as the disc seats.
    tick(ctx, t, 300, 0.12, 40, 1);
  });
}

/** Fade out the fan and disk (e.g. sound turned off, or boot finished). */
export function quiet(fadeS = 1.5) {
  for (const r of [...running]) r.stop(fadeS);
}
