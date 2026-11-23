// PC-speaker style blips, made on the fly (no audio files).
let ctx: AudioContext | null = null;

type Kind = 'key' | 'enter' | 'error' | 'title' | 'post';
const SOUNDS: Record<Kind, { f: number; ms: number; type: OscillatorType; vol: number }> = {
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

export function beep(kind: Kind) {
  try {
    const ctx = audio();
    const s = SOUNDS[kind];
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
