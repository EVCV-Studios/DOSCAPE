// The screensaver: a drift of characters streaming out of the middle of the
// screen, drawn over the CRT. Any key or tap stops it. The caller owns the
// idle timer (see idleTracker in src/eggs/idle.ts) and the hint text.

import './eggs.css';
import { makeStars, stepStars, renderStars, stampCentre, rng } from '../../eggs/starfield';
import { SAVER_HINT_EVERY_MS, SAVER_HINT_SHOW_MS } from '../../eggs/idle';

export interface SaverOpts {
  /** One line to show now and then, such as a clue. Left out: no hints. */
  hintLine?: string;
  /** prefers-reduced-motion: draw one still frame, nothing moves. */
  reduced: boolean;
  /** Called once after any key or tap has stopped it. */
  onStop?: () => void;
  /** Milliseconds between hint lines (default 20 s). */
  hintEveryMs?: number;
}

/**
 * Cover `container` (the CRT element, which is position: relative) with the
 * saver. The key or tap that wakes it is swallowed so it does not type
 * into the prompt.
 */
export function startSaver(container: HTMLElement, opts: SaverOpts): { stop(): void } {
  const layer = document.createElement('div');
  layer.className = 'eg-saver';
  layer.setAttribute('role', 'img');
  layer.setAttribute('aria-label', 'Screensaver. Press any key to wake.');
  const pre = document.createElement('pre');
  pre.setAttribute('aria-hidden', 'true');
  layer.append(pre);
  container.append(layer);

  // Measure one character so the field fills the screen.
  const probe = document.createElement('span');
  probe.textContent = '0'.repeat(20);
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  pre.append(probe);
  const cw = probe.getBoundingClientRect().width / 20 || 8;
  const lh = parseFloat(getComputedStyle(pre).lineHeight) || probe.getBoundingClientRect().height || 16;
  probe.remove();
  const size = () => ({
    cols: Math.max(10, Math.floor(layer.clientWidth / cw)),
    rows: Math.max(4, Math.floor(layer.clientHeight / lh)),
  });

  let { cols, rows } = size();
  const rnd = rng(Date.now() & 0xffff);
  const stars = makeStars(Math.min(260, Math.floor((cols * rows) / 7)), rnd);
  let hintOn = false;
  const frame = () => {
    const f = renderStars(stars, cols, rows);
    pre.textContent = hintOn && opts.hintLine ? stampCentre(f, opts.hintLine, cols) : f;
  };

  let raf = 0;
  let hintTimer = 0;
  let hintOff = 0;
  let last = performance.now();
  const loop = (now: number) => {
    // About 16 frames a second is plenty for text, and cheap on phones.
    if (now - last >= 60) {
      stepStars(stars, (now - last) / 1000, rnd);
      last = now;
      frame();
    }
    raf = requestAnimationFrame(loop);
  };

  if (opts.reduced) {
    // Reduced motion: one still frame. Never any movement.
    for (let i = 0; i < 40; i++) stepStars(stars, 0.05, rnd);
    frame();
  } else {
    raf = requestAnimationFrame(loop);
  }

  // The hint line: shown for a few seconds every ~20 s. Under reduced motion
  // it just appears and disappears.
  if (opts.hintLine) {
    const every = opts.hintEveryMs ?? SAVER_HINT_EVERY_MS;
    hintTimer = window.setInterval(() => {
      hintOn = true;
      if (opts.reduced) frame();
      hintOff = window.setTimeout(() => { hintOn = false; if (opts.reduced) frame(); }, SAVER_HINT_SHOW_MS);
    }, every);
  }

  const ro = new ResizeObserver(() => { ({ cols, rows } = size()); if (opts.reduced) frame(); });
  ro.observe(layer);

  // Any key or tap wakes it. Capture phase, so nothing underneath sees it.
  const born = performance.now();
  let stopped = false;
  const wake = (e: Event) => {
    // Ignore the very first moments: the event that started us may still be in flight.
    if (performance.now() - born < 250) return;
    e.preventDefault();
    e.stopPropagation();
    stop();
    opts.onStop?.();
  };
  const evs = ['keydown', 'pointerdown', 'touchstart'] as const;
  for (const t of evs) window.addEventListener(t, wake, { capture: true, passive: false });

  function stop() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    clearInterval(hintTimer);
    clearTimeout(hintOff);
    ro.disconnect();
    for (const t of evs) window.removeEventListener(t, wake, { capture: true });
    layer.remove();
  }

  return { stop };
}
