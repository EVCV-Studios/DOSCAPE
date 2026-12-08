// PC-speaker style blips, made on the fly (no audio files).
let ctx: AudioContext | null = null;

type Kind = 'key' | 'enter' | 'error' | 'title' | 'post';
type Tone = { f: number; ms: number; type: OscillatorType; vol: number };

/** Keyboard click sets (shop cosmetics). They replace the key and ENTER sounds only. */
const CLICK_SETS: Record<string, Partial<Record<Kind, Tone>>> = {
  modelm: { key: { f: 2600, ms: 22, type: 'square', vol: 0.03 }, enter: { f: 1500, ms: 70, type: 'square', vol: 0.045 } },
  typewriter: { key: { f: 3400, ms: 9, type: 'sawtooth', vol: 0.02 }, enter: { f: 2400, ms: 200, type: 'triangle', vol: 0.05 } },
};

const SOUNDS: Record<Kind, Tone> = {
  key: { f: 1800, ms: 12, type: 'square', vol: 0.015 },
  enter: { f: 880, ms: 40, type: 'square', vol: 0.03 },
  error: { f: 140, ms: 220, type: 'square', vol: 0.05 },
  title: { f: 660, ms: 70, type: 'triangle', vol: 0.05 },
  post: { f: 1000, ms: 160, type: 'square', vol: 0.04 },  // the one-beep 'all OK' at power on
};

/** The shared audio context (made on first use). */
export function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

const DTMF: Record<string, [number, number]> = {
  '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
  '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
  '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
  '0': [941, 1336],
};

export type ModemSound = 'dial-connect' | 'dial-busy' | 'dial-fail';

/**
 * The modem: dial tones, rings and the handshake (about 6.4 s, timed to the connect
 * sequence in src/eggs/bbs.ts), the busy signal, or the plain error beep.
 * Like beep(), the caller checks the sound setting first.
 */
export function modem(kind: ModemSound, digits = '5550193') {
  if (kind === 'dial-fail') { beep('error'); return; }
  try {
    const ctx = audio();
    const t0 = ctx.currentTime + 0.02;
    const tone = (freqs: number[], at: number, dur: number, vol: number, type: OscillatorType = 'sine') => {
      const gain = ctx.createGain();
      const s = t0 + at;
      gain.gain.setValueAtTime(0.0001, s);
      gain.gain.linearRampToValueAtTime(vol, s + 0.005);
      gain.gain.setValueAtTime(vol, s + Math.max(0.006, dur - 0.01));
      gain.gain.linearRampToValueAtTime(0.0001, s + dur);
      gain.connect(ctx.destination);
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f;
        osc.connect(gain);
        osc.start(s);
        osc.stop(s + dur + 0.02);
      }
    };
    if (kind === 'dial-busy') {
      for (let i = 0; i < 3; i++) tone([480, 620], i * 1.0, 0.5, 0.03);
      return;
    }
    // Dial tones: two sines a digit, 70 ms each, from when "DIALING" appears.
    let at = 0.4;
    for (const d of digits) {
      const pair = DTMF[d];
      if (pair) { tone([...pair], at, 0.07, 0.03); at += 0.11; }
    }
    // Two rings, after a gap.
    tone([440, 480], 1.8, 0.4, 0.03);
    tone([440, 480], 3.4, 0.4, 0.03);
    // The handshake: a square wave sweeping 2100 > 1200 > 2400 Hz, with a hiss.
    const hs = t0 + 3.9;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(2100, hs);
    osc.frequency.linearRampToValueAtTime(1200, hs + 0.8);
    osc.frequency.linearRampToValueAtTime(2400, hs + 1.6);
    g.gain.setValueAtTime(0.008, hs);
    g.gain.setValueAtTime(0.008, hs + 2.3);
    g.gain.linearRampToValueAtTime(0.0001, hs + 2.5);
    osc.connect(g).connect(ctx.destination);
    osc.start(hs);
    osc.stop(hs + 2.55);
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2.5), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1800;
    const ng = ctx.createGain();
    ng.gain.value = 0.01;
    noise.connect(band).connect(ng).connect(ctx.destination);
    noise.start(hs);
    noise.stop(hs + 2.5);
  } catch { /* no audio available */ }
}

export function beep(kind: Kind, clicks = 'default') {
  try {
    const ctx = audio();
    const s = CLICK_SETS[clicks]?.[kind] ?? SOUNDS[kind];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = s.type;
    osc.frequency.value = s.f;
    gain.gain.value = s.vol;
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + s.ms / 1000);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + s.ms / 1000);
  } catch { /* no audio available */ }
}
