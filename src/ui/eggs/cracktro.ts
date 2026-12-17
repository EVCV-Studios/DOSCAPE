// The crack intro on screen (src/eggs/cracktro.ts): stars streaming out of the middle, THE NIGHT
// SHIFT's logo over raster bars, a sine-wave scroller and the tune, over the monitor until a key or a
// tap. ENTER, SPACE or a tap start Disk 0 (resolves true); ESC goes back to DOS (false).
// Reduced motion: one still frame of stars, still bars, and the scroller's text set out in full.
// Sound off: the same, silent.

import './eggs.css';
import { LOGO, PRESENTS, SCROLL_TEXT, TUNE, TUNE_RATE, TUNE_ROWS, TUNE_VOICES, scrollerRows } from '../../eggs/cracktro';
import { makeStars, renderStars, rng, stepStars } from '../../eggs/starfield';
import { freq } from '../../eggs/tracker';
import { audio } from '../../sound';

export interface CracktroOpts {
  sound: boolean;
  reduced: boolean;
}

const AHEAD = 0.15;
/** Scroller speed, in characters a second. */
const SCROLL_CPS = 9;

export function showCracktro(host: HTMLElement, o: CracktroOpts): Promise<boolean> {
  return new Promise((resolve) => {
    const box = document.createElement('div');
    box.className = 'eg-crack';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Crack intro by THE NIGHT SHIFT. Press ENTER or tap to start, ESC to go back.');

    const stars = document.createElement('pre');
    stars.className = 'eg-crack-stars';
    stars.setAttribute('aria-hidden', 'true');
    const logo = document.createElement('pre');
    logo.className = 'eg-crack-logo';
    logo.setAttribute('aria-hidden', 'true');
    logo.textContent = LOGO.join('\n');
    const pres = document.createElement('div');
    pres.className = 'eg-crack-pres';
    pres.textContent = PRESENTS;
    const scroll = document.createElement('pre');
    scroll.className = 'eg-crack-scroll';
    scroll.setAttribute('aria-hidden', 'true');
    const read = document.createElement('p');
    read.className = 'eg-crack-read';
    read.textContent = SCROLL_TEXT;
    const foot = document.createElement('div');
    foot.className = 'eg-crack-foot';
    foot.textContent = 'ENTER OR TAP: START    ESC: BACK';

    box.append(stars, logo, pres, scroll, read, foot);
    if (o.reduced) box.classList.add('still');
    host.appendChild(box);

    // How many characters fit across, and rows down, at the screen's own font.
    const probe = document.createElement('span');
    probe.textContent = 'MMMMMMMMMM';
    probe.className = 'eg-crack-probe';
    box.appendChild(probe);
    const cw = probe.getBoundingClientRect().width / 10 || 9;
    const lh = probe.getBoundingClientRect().height || 18;
    probe.remove();
    const cols = Math.max(20, Math.min(80, Math.floor(box.clientWidth / cw) - 1));
    const rows = Math.max(8, Math.floor(box.clientHeight / lh) - 1);

    const rnd = rng(7);
    const field = makeStars(Math.round(cols * rows / 14), rnd);
    let raf = 0;
    let last = performance.now();
    let scrolled = 0;

    const draw = () => {
      stars.textContent = renderStars(field, cols, rows);
      scroll.textContent = scrollerRows(SCROLL_TEXT, scrolled, cols).join('\n');
    };

    function frame(now: number) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      stepStars(field, dt, rnd, 0.45);
      scrolled += dt * SCROLL_CPS;
      draw();
      raf = requestAnimationFrame(frame);
    }

    // The tune: scheduled a little ahead on the audio clock, looping until the intro ends.
    let ctx: AudioContext | null = null;
    let out: GainNode | null = null;
    let timer = 0;
    let start = 0;
    let next = 0;
    if (o.sound) {
      try {
        ctx = audio();
        out = ctx.createGain();
        out.gain.value = 1;
        out.connect(ctx.destination);
        start = ctx.currentTime + 0.1;
      } catch { ctx = null; out = null; }
    }
    const note = (ch: number, n: string, t: number, len: number) => {
      if (!ctx || !out) return;
      const vol = [0.05, 0.11, 0.025][ch] ?? 0.04;
      const g = ctx.createGain();
      g.connect(out);
      const osc = ctx.createOscillator();
      osc.type = TUNE_VOICES[ch];
      osc.frequency.value = freq(n);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
      g.gain.setValueAtTime(vol, t + len * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.connect(g);
      osc.start(t);
      osc.stop(t + len + 0.02);
    };
    const schedule = () => {
      if (!ctx) return;
      while (start + next / TUNE_RATE < ctx.currentTime + AHEAD) {
        const t = Math.max(start + next / TUNE_RATE, ctx.currentTime);
        const r = next % TUNE_ROWS;
        TUNE.forEach((chan, ch) => { const n = chan[r]; if (n) note(ch, n, t, (ch === 0 ? 1.6 : 0.9) / TUNE_RATE); });
        next++;
      }
    };
    if (ctx) { schedule(); timer = window.setInterval(schedule, 40); }

    if (o.reduced) draw();
    else raf = requestAnimationFrame(frame);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(false);
      else if (!['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) finish(true);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onTap = (e: PointerEvent) => { e.stopPropagation(); e.preventDefault(); finish(true); };
    window.addEventListener('keydown', onKey, true);
    box.addEventListener('pointerdown', onTap);
    box.tabIndex = -1;
    box.focus({ preventScroll: true });

    let done = false;
    function finish(go: boolean) {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      clearInterval(timer);
      if (out && ctx) { try { out.gain.setValueAtTime(0, ctx.currentTime); out.disconnect(); } catch { /* gone */ } }
      window.removeEventListener('keydown', onKey, true);
      box.remove();
      resolve(go);
    }
  });
}
