// BLIPTRAK on screen: the song's header and sample names, and the pattern scrolling past the
// highlighted row as it plays. The buttons (or the arrow keys, SPACE and ESC) pick a song, play or
// stop it, and leave. Stopped, UP and DOWN move through the rows, so it can be read with the sound off.
// Notes are scheduled a little ahead on the audio clock; with the sound off the same rows scroll silently.

import './eggs.css';
import { CHANNELS, SONGS, VOICES, freq, headerLines, rowLine, rowsOf, type Song } from '../../eggs/tracker';
import { audio } from '../../sound';

export interface TrackerOpts {
  /** The game's sound setting: off, the pattern still scrolls. */
  sound: boolean;
  /** A click for each button (the caller checks the sound setting). */
  tick(): void;
}

/** Rows shown above and below the playing row. */
const AROUND = 4;
const AHEAD = 0.15;

let noise: AudioBuffer | null = null;

function noiseOf(ctx: AudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

/** One note of one channel, into `out`, at time `t` for `len` seconds. */
function voice(ctx: AudioContext, out: AudioNode, ch: number, note: string, t: number, len: number) {
  const g = ctx.createGain();
  g.connect(out);
  if (VOICES[ch] === 'noise') {
    // Drums: a burst of noise. Low notes are a thud, high ones a hiss.
    const f = freq(note);
    const src = ctx.createBufferSource();
    src.buffer = noiseOf(ctx);
    const filt = ctx.createBiquadFilter();
    filt.type = f < 200 ? 'lowpass' : 'highpass';
    filt.frequency.value = f < 200 ? 180 : Math.min(9000, f * 2);
    const d = f < 200 ? 0.18 : f < 400 ? 0.12 : 0.05;
    g.gain.setValueAtTime(f < 200 ? 0.5 : 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(filt).connect(g);
    src.start(t);
    src.stop(t + d + 0.02);
    return;
  }
  const vol = [0.06, 0.12, 0.025][ch] ?? 0.04;
  const o = ctx.createOscillator();
  o.type = VOICES[ch] as OscillatorType;
  o.frequency.value = freq(note);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.setValueAtTime(vol, t + len * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g);
  o.start(t);
  o.stop(t + len + 0.02);
}

/** How long a note rings: until the channel's next note, at most half a second past a row. */
function lengthOf(s: Song, ch: number, r: number): number {
  const rows = rowsOf(s);
  let n = 1;
  while (n < rows && !s.chans[ch][(r + n) % rows]) n++;
  return Math.min(n / s.rate, n / s.rate * 0.9 + 0.05, 1.2);
}

export function showTracker(host: HTMLElement, o: TrackerOpts): Promise<void> {
  return new Promise((resolve) => {
    let song = 0;
    let row = 0;
    let playing = false;
    // Playing: the clock time row 0 started, the next row to schedule, and the output to cut on stop.
    let start = 0;
    let next = 0;
    let out: GainNode | null = null;
    let ctx: AudioContext | null = null;
    let timer = 0;
    let raf = 0;

    const box = document.createElement('div');
    box.className = 'eg-tracker';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'BLIPTRAK music tracker');

    const head = document.createElement('div');
    head.className = 'eg-tr-head';
    head.textContent = 'BLIPTRAK 1.3';
    const info = document.createElement('pre');
    info.className = 'eg-tr-info';
    const cols = document.createElement('pre');
    cols.className = 'eg-tr-cols';
    cols.textContent = `RW ${Array.from({ length: CHANNELS }, (_, i) => ` CH${i + 1}  `).join('|')}`;
    const grid = document.createElement('pre');
    grid.className = 'eg-tr-grid';
    grid.setAttribute('aria-hidden', 'true');
    const live = document.createElement('div');
    live.className = 'eg-wheel-read';
    live.setAttribute('aria-live', 'polite');
    const foot = document.createElement('div');
    foot.className = 'eg-tr-foot';
    foot.textContent = o.sound ? 'Every note has a name.' : 'Sound is off in Settings. The notes still show.';

    const btn = (label: string, aria: string, act: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('aria-label', aria);
      b.addEventListener('click', () => { o.tick(); act(); });
      return b;
    };
    const play = btn('PLAY', 'Play or stop the song', () => (playing ? stop() : begin()));
    const controls = document.createElement('div');
    controls.className = 'eg-wheel-controls';
    controls.append(
      btn('◄', 'Previous song', () => pick(-1)),
      play,
      btn('►', 'Next song', () => pick(1)),
      btn('EXIT', 'Leave BLIPTRAK', () => finish()),
    );

    box.append(head, info, cols, grid, controls, foot, live);
    host.appendChild(box);

    const cur = () => SONGS[song];

    function draw() {
      const s = cur();
      const rows = rowsOf(s);
      const lines: string[] = [];
      for (let r = row - AROUND; r <= row + AROUND; r++) {
        const real = playing ? (r + rows) % rows : r;
        lines.push(real < 0 || real >= rows ? '' : rowLine(s, real));
      }
      grid.replaceChildren(...lines.map((l, i) => {
        const span = document.createElement('span');
        span.textContent = l;
        if (i === AROUND) span.className = 'eg-tr-now';
        return span;
      }));
    }

    function showSong() {
      const s = cur();
      info.textContent = headerLines(s, song).join('\n');
      row = 0;
      draw();
      live.textContent = `${s.file}, ${s.title}. Samples: ${s.samples.join(', ')}.`;
    }

    const clock = () => (ctx ? ctx.currentTime : performance.now() / 1000);

    function schedule() {
      if (!ctx || !out) return;
      const s = cur();
      const rows = rowsOf(s);
      while (start + next / s.rate < ctx.currentTime + AHEAD) {
        const t = start + next / s.rate;
        const r = next % rows;
        for (let ch = 0; ch < CHANNELS; ch++) {
          const n = s.chans[ch][r];
          if (n) voice(ctx, out, ch, n, Math.max(t, ctx.currentTime), lengthOf(s, ch, r));
        }
        next++;
      }
    }

    function frame() {
      const s = cur();
      const r = Math.max(0, Math.floor((clock() - start) * s.rate)) % rowsOf(s);
      if (r !== row) { row = r; draw(); }
      raf = requestAnimationFrame(frame);
    }

    function begin() {
      ctx = null;
      if (o.sound) {
        try {
          ctx = audio();
          out = ctx.createGain();
          out.gain.value = 1;
          out.connect(ctx.destination);
        } catch { ctx = null; out = null; }
      }
      playing = true;
      start = clock() + 0.05;
      next = 0;
      row = 0;
      play.textContent = 'STOP';
      draw();
      schedule();
      timer = window.setInterval(schedule, 40);
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      if (!playing) return;
      playing = false;
      clearInterval(timer);
      cancelAnimationFrame(raf);
      if (out && ctx) {
        // Cut what is already scheduled.
        try { out.gain.setValueAtTime(0, ctx.currentTime); out.disconnect(); } catch { /* gone */ }
      }
      out = null;
      play.textContent = 'PLAY';
      draw();
    }

    function pick(d: number) {
      const was = playing;
      stop();
      song = (song + d + SONGS.length) % SONGS.length;
      showSong();
      if (was) begin();
    }

    function move(d: number) {
      if (playing) return;
      row = Math.max(0, Math.min(rowsOf(cur()) - 1, row + d));
      draw();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') pick(-1);
      else if (e.key === 'ArrowRight') pick(1);
      else if (e.key === 'ArrowUp') move(-1);
      else if (e.key === 'ArrowDown') move(1);
      else if (e.key === ' ' || e.key === 'Enter') (playing ? stop() : begin());
      else if (e.key === 'Escape') finish();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    // A vertical swipe on the pattern moves through the rows while it is stopped.
    let sy: number | null = null;
    const down = (e: PointerEvent) => { sy = e.clientY; };
    const drag = (e: PointerEvent) => {
      if (sy === null) return;
      const dy = e.clientY - sy;
      if (Math.abs(dy) >= 18) { move(dy > 0 ? -1 : 1); sy = e.clientY; }
    };
    const up = () => { sy = null; };
    grid.addEventListener('pointerdown', down);
    grid.addEventListener('pointermove', drag);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', onKey, true);
    box.addEventListener('pointerdown', (e) => e.stopPropagation());

    showSong();
    play.focus({ preventScroll: true });

    function finish() {
      stop();
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerup', up);
      box.remove();
      resolve();
    }
  });
}
