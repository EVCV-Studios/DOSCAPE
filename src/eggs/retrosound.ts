// Sounds for the retro touches, made on the fly. The caller checks the sound setting first.

import { audio } from '../sound';

const safe = (f: () => void) => { try { f(); } catch { /* no audio available */ } };

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** The relay behind the degauss button: one dry click. */
export function relayClick() {
  safe(() => {
    const ctx = audio();
    const t = ctx.currentTime + 0.01;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 0.03);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    src.connect(hp).connect(g).connect(ctx.destination);
    src.start(t);
  });
}

/** Degauss: the click, a THUNK, then a mains hum that dies away. */
export function degaussHum() {
  safe(() => {
    relayClick();
    const ctx = audio();
    const t = ctx.currentTime + 0.03;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.03, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    lp.connect(g).connect(ctx.destination);
    for (const [f, type] of [[50, 'sine'], [100, 'square'], [150, 'sawtooth']] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f * 1.06, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.3);
      o.connect(lp);
      o.start(t);
      o.stop(t + 1.45);
    }
  });
}

/** Somebody picked up the phone: a burst of crackling line noise. */
export function lineCrackle(seconds = 1.2) {
  safe(() => {
    const ctx = audio();
    const t = ctx.currentTime + 0.01;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, seconds);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1700;
    band.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    // Crackles: the level jumps about.
    for (let s = 0; s < seconds; s += 0.05) g.gain.setValueAtTime(0.01 + Math.random() * 0.06, t + s);
    g.gain.setValueAtTime(0.0001, t + seconds);
    src.connect(band).connect(g).connect(ctx.destination);
    src.start(t);
    src.stop(t + seconds);
  });
}

/** The sound card's test: a quick, slightly buzzy rising chord, like an FM chip saying hello. */
export function testChord() {
  safe(() => {
    const ctx = audio();
    const t = ctx.currentTime + 0.02;
    [261.63, 329.63, 392, 523.25].forEach((f, i) => {
      const at = t + i * 0.12;
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.07, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9 - i * 0.12);
      o.connect(lp).connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + 1);
    });
  });
}

/**
 * One line of a 9-pin dot-matrix printer: the head screeches across (noise chopped into dot strikes),
 * then the platen clunks the paper up a line. `ms` is how long the line takes.
 */
export function printerLine(ms: number) {
  safe(() => {
    const ctx = audio();
    const t = ctx.currentTime + 0.005;
    const run = Math.max(0.04, (ms / 1000) * 0.75);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, run);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, t);
    bp.frequency.linearRampToValueAtTime(2700, t + run);
    bp.Q.value = 3;
    // The dot strikes: a square wave opening and closing the gain about 450 times a second.
    const strikes = ctx.createGain();
    strikes.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 430 + Math.random() * 60;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    const bias = ctx.createConstantSource();
    bias.offset.value = 0.5;
    lfo.connect(depth).connect(strikes.gain);
    bias.connect(strikes.gain);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
    g.gain.setValueAtTime(0.16, t + run - 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + run);
    src.connect(bp).connect(strikes).connect(g).connect(ctx.destination);
    // The line feed: a short low thump.
    const feed = ctx.createOscillator();
    feed.type = 'triangle';
    const ft = t + run + 0.01;
    feed.frequency.setValueAtTime(140, ft);
    feed.frequency.exponentialRampToValueAtTime(70, ft + 0.05);
    const fg = ctx.createGain();
    fg.gain.setValueAtTime(0.12, ft);
    fg.gain.exponentialRampToValueAtTime(0.0001, ft + 0.06);
    feed.connect(fg).connect(ctx.destination);
    for (const n of [src, lfo, bias]) { n.start(t); n.stop(t + run); }
    feed.start(ft);
    feed.stop(ft + 0.07);
  });
}

/** Tearing the sheet off along the perforations. */
export function paperTear() {
  safe(() => {
    const ctx = audio();
    const t = ctx.currentTime + 0.01;
    const len = 0.35;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, len);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(900, t);
    hp.frequency.linearRampToValueAtTime(3000, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(hp).connect(g).connect(ctx.destination);
    src.start(t);
  });
}

/** PIANO KEYS: one short, slightly buzzy note, like a sound card's organ voice. */
export function pianoNote(hz: number) {
  safe(() => {
    const ctx = audio();
    const t = ctx.currentTime + 0.005;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = hz;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(lp).connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.25);
  });
}
