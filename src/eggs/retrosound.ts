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
