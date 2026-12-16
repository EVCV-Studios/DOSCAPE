// The code wheel on screen: a cardboard wheel over the monitor. The arrow buttons (or the arrow keys,
// or a swipe) turn the inner disc a notch at a time; the three windows show the numbers underneath.
// The labels stay upright while it turns. With reduced motion each turn is a jump.

import './eggs.css';
import { BASE, INNER, OUTER, SIZE, WINDOW_SLOTS, underOf, windowShows } from '../../eggs/codewheel';

export interface WheelOpts {
  reduced: boolean;
  /** A click each notch (the caller checks the sound setting). */
  tick(): void;
}

const NS = 'http://www.w3.org/2000/svg';
const C = 150;
const R_OUTER = 134;
const R_DISC = 118;
const R_ANIMAL = 104;
/** The radius of each window and of its ring of numbers. */
const R_WIN = [86, 66, 46];
const HOLE = 11;
const STEP_DEG = 360 / SIZE;
const TURN_MS = 260;

const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
/** Where a point at this radius and angle (degrees clockwise from the top) is. */
const at = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: C + r * Math.sin(a), y: C - r * Math.cos(a) };
};

let maskIds = 0;

export function showCodeWheel(host: HTMLElement, o: WheelOpts): Promise<void> {
  return new Promise((resolve) => {
    let turn = 0;
    let angle = 0;
    let anim = 0;

    const box = document.createElement('div');
    box.className = 'eg-wheel';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', "Code wheel from the box of Badger's Castle");

    const head = document.createElement('div');
    head.className = 'eg-wheel-head';
    head.textContent = "BADGER'S CASTLE  CODE WHEEL";

    const svg = el('svg', { viewBox: '0 0 300 300', class: 'eg-wheel-svg', 'aria-hidden': 'true' });
    // The base: the outer ring of things, and the three rings of numbers (hidden by the disc but for the windows).
    svg.append(el('circle', { cx: C, cy: C, r: 148, class: 'eg-wh-base' }));
    svg.append(el('circle', { cx: C, cy: C, r: R_DISC + 2, class: 'eg-wh-rim' }));
    OUTER.forEach((name, i) => {
      const p = at(R_OUTER, i * STEP_DEG);
      const t = el('text', { x: p.x, y: p.y, class: 'eg-wh-outer' });
      t.textContent = name;
      svg.append(t);
    });
    BASE.forEach((ring, w) => ring.forEach((n, i) => {
      const p = at(R_WIN[w], i * STEP_DEG);
      const t = el('text', { x: p.x, y: p.y, class: 'eg-wh-num' });
      t.textContent = String(n);
      svg.append(t);
    }));

    // The disc: a circle with three holes cut in it (a mask), its animals and the window numbers 1-3.
    const id = `eg-wh-mask-${++maskIds}`;
    const mask = el('mask', { id, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: 300, height: 300 });
    mask.append(el('rect', { x: 0, y: 0, width: 300, height: 300, fill: 'white' }));
    const holes = R_WIN.map(() => { const h = el('circle', { r: HOLE, fill: 'black' }); mask.append(h); return h; });
    const defs = el('defs');
    defs.append(mask);
    svg.append(defs);
    svg.append(el('circle', { cx: C, cy: C, r: R_DISC, class: 'eg-wh-disc', mask: `url(#${id})` }));
    const rings = R_WIN.map(() => { const h = el('circle', { r: HOLE, class: 'eg-wh-hole' }); svg.append(h); return h; });
    const animals = INNER.map((name) => {
      const t = el('text', { class: 'eg-wh-animal' });
      t.textContent = name;
      svg.append(t);
      return t;
    });
    const winLabels = R_WIN.map((_, w) => {
      const t = el('text', { class: 'eg-wh-winlabel' });
      t.textContent = String(w + 1);
      svg.append(t);
      return t;
    });
    // The pointer on the disc's middle, for show.
    svg.append(el('circle', { cx: C, cy: C, r: 8, class: 'eg-wh-pin' }));

    const draw = (deg: number) => {
      INNER.forEach((_, i) => {
        const p = at(R_ANIMAL, i * STEP_DEG + deg);
        animals[i].setAttribute('x', String(p.x));
        animals[i].setAttribute('y', String(p.y));
      });
      R_WIN.forEach((r, w) => {
        const a = WINDOW_SLOTS[w] * STEP_DEG + deg;
        const p = at(r, a);
        for (const h of [holes[w], rings[w]]) { h.setAttribute('cx', String(p.x)); h.setAttribute('cy', String(p.y)); }
        // The window's number sits just anticlockwise of the hole, clear of its edge.
        const l = at(r, a - ((HOLE + 8) / r) * (180 / Math.PI));
        winLabels[w].setAttribute('x', String(l.x));
        winLabels[w].setAttribute('y', String(l.y));
      });
    };

    // What the windows show, in words, for screen readers (the picture is hidden from them).
    const live = document.createElement('div');
    live.className = 'eg-wheel-read';
    live.setAttribute('aria-live', 'polite');
    const say = () => {
      const unders = INNER.map((a, i) => `${a} under ${OUTER[underOf(i, turn)]}`).join(', ');
      live.textContent = `Window 1 shows ${windowShows(0, turn)}, window 2 ${windowShows(1, turn)}, window 3 ${windowShows(2, turn)}. ${unders}.`;
    };

    const btn = (label: string, aria: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('aria-label', aria);
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      return b;
    };
    const turnBy = (d: number) => {
      turn = (turn + d + SIZE) % SIZE;
      o.tick();
      say();
      // Animate the shortest way to the new notch, from wherever the last turn had got to.
      const target = angle + d * STEP_DEG;
      cancelAnimationFrame(anim);
      if (o.reduced) { angle = target; draw(angle); return; }
      const from = angle;
      const start = performance.now();
      angle = target;
      const frame = (now: number) => {
        const k = Math.min(1, (now - start) / TURN_MS);
        const ease = 1 - (1 - k) ** 3;
        draw(from + (target - from) * ease);
        if (k < 1) anim = requestAnimationFrame(frame);
      };
      anim = requestAnimationFrame(frame);
    };

    const controls = document.createElement('div');
    controls.className = 'eg-wheel-controls';
    const close = btn('PUT IT BACK', 'Put the wheel back in the box', () => finish());
    controls.append(btn('◄', 'Turn the inner disc anticlockwise', () => turnBy(-1)), close, btn('►', 'Turn the inner disc clockwise', () => turnBy(1)));

    const foot = document.createElement('div');
    foot.className = 'eg-wheel-foot';
    foot.textContent = 'Turn the disc. Read the windows.';

    box.append(head, svg, controls, foot, live);
    host.appendChild(box);
    draw(0);
    say();
    close.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') turnBy(-1);
      else if (e.key === 'ArrowRight') turnBy(1);
      else if (e.key === 'Escape' || e.key === 'Enter') finish();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    // A sideways swipe on the wheel turns it a notch for every 30 pixels.
    let sx: number | null = null;
    const down = (e: PointerEvent) => { sx = e.clientX; };
    const move = (e: PointerEvent) => {
      if (sx === null) return;
      const dx = e.clientX - sx;
      if (Math.abs(dx) >= 30) { turnBy(dx > 0 ? 1 : -1); sx = e.clientX; }
    };
    const up = () => { sx = null; };
    svg.addEventListener('pointerdown', down);
    svg.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', onKey, true);
    box.addEventListener('pointerdown', (e) => e.stopPropagation());

    function finish() {
      cancelAnimationFrame(anim);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerup', up);
      box.remove();
      resolve();
    }
  });
}
