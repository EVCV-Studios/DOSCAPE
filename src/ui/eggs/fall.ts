// LEAVES.COM: the characters on the text screen come loose and drop to the
// bottom, one by one, then a message sits in the cleared space and the screen
// comes back as it was. Harmless: nothing is changed, only covered for a few
// seconds. Any key or tap ends it early. See fallPlan in src/eggs/fall.ts.

import './eggs.css';
import { fallPlan, layoutMessage, MESSAGE_MS } from '../../eggs/fall';

export interface FallOpts {
  /** What the cleared space says. */
  message: string;
  /** prefers-reduced-motion: no falling, just the message for a few seconds. */
  reduced: boolean;
}

/** The text on the screen, as a plain grid of lines (hard-wrapped to `cols`). */
function screenLines(screenEl: HTMLElement, cols: number, rows: number): string[] {
  const lines: string[] = [];
  const kids = screenEl.children.length ? Array.from(screenEl.children) : [screenEl];
  for (const k of kids) {
    for (const raw of (k.textContent ?? '').split('\n')) {
      let t = raw.replace(/\t/g, '    ');
      if (!t.length) { lines.push(''); continue; }
      while (t.length > cols) { lines.push(t.slice(0, cols)); t = t.slice(cols); }
      lines.push(t);
    }
  }
  return lines.slice(-rows);
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

export async function runFall(screenEl: HTMLElement, opts: FallOpts): Promise<void> {
  const host = screenEl.parentElement;
  if (!host) return;
  const cs = getComputedStyle(screenEl);
  const padL = parseFloat(cs.paddingLeft) || 0;
  const padT = parseFloat(cs.paddingTop) || 0;
  const padR = parseFloat(cs.paddingRight) || 0;

  // One character cell.
  const probe = document.createElement('span');
  probe.textContent = '0'.repeat(20);
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  screenEl.append(probe);
  const rect = probe.getBoundingClientRect();
  const cw = rect.width / 20 || 8;
  const lh = rect.height || parseFloat(cs.lineHeight) || 16;
  probe.remove();

  const cols = Math.max(10, Math.floor((screenEl.clientWidth - padL - padR) / cw));
  const rows = Math.max(4, Math.floor((screenEl.clientHeight - padT) / lh));
  const lines = screenLines(screenEl, cols, rows);

  const layer = document.createElement('div');
  layer.className = 'eg-fall';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText += `left:${screenEl.offsetLeft}px;top:${screenEl.offsetTop}px;width:${screenEl.offsetWidth}px;height:${screenEl.offsetHeight}px;font:${cs.font};line-height:${lh}px;`;
  host.append(layer);
  const priorVis = screenEl.style.visibility;
  screenEl.style.visibility = 'hidden';

  // A polite live-region note for screen readers, since the visible text is covered. It sits beside the layer,
  // not inside it: the layer is aria-hidden, and a live region inside a hidden tree is never announced.
  const note = document.createElement('div');
  note.className = 'sr-only';
  note.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)';
  note.setAttribute('role', 'status');
  host.append(note);
  // Set the text a moment after the region is in the page, so it is announced as a change.
  window.setTimeout(() => { note.textContent = opts.message.split('\n').join('. '); }, 50);

  let skip = false;
  let wake: () => void = () => {};
  const woke = new Promise<void>((r) => { wake = r; });
  const born = performance.now();
  const onEvent = (e: Event) => {
    if (performance.now() - born < 300) return;
    e.preventDefault();
    e.stopPropagation();
    skip = true;
    wake();
  };
  const evs = ['keydown', 'pointerdown', 'touchstart'] as const;
  for (const t of evs) window.addEventListener(t, onEvent, { capture: true, passive: false });
  /** Wait, but end at once if the player taps. */
  const wait = (ms: number) => Promise.race([sleep(ms), woke]);

  const showMessage = async (pile: number) => {
    const avail = Math.max(3, rows - pile - 1);
    const laid = layoutMessage(opts.message, cols, avail);
    const els = laid.map((l) => {
      const d = document.createElement('div');
      d.className = 'eg-fall-msg';
      d.textContent = ` ${l.text} `;
      d.style.left = `${padL + (l.x - 1) * cw}px`;
      d.style.top = `${padT + l.y * lh}px`;
      layer.append(d);
      return d;
    });
    await sleep(30);
    els.forEach((d) => d.classList.add('show'));
    await wait(MESSAGE_MS);
  };

  try {
    if (opts.reduced) {
      await showMessage(0);
      return;
    }
    const plan = fallPlan(lines, rows);
    const pile = plan.cells.reduce((m, c) => Math.max(m, rows - c.toY), 0);
    const spans = plan.cells.map((c) => {
      const s = document.createElement('span');
      s.className = 'eg-fall-ch';
      s.textContent = c.ch;
      s.style.left = `${padL + c.x * cw}px`;
      s.style.top = `${padT + c.y * lh}px`;
      layer.append(s);
      return s;
    });
    // Two frames so the starting positions are painted before the move begins.
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    plan.cells.forEach((c, i) => {
      if (c.ms <= 0) return;
      const s = spans[i];
      s.style.transition = `transform ${c.ms}ms cubic-bezier(0.55, 0, 1, 0.45) ${c.delay}ms`;
      s.style.transform = `translateY(${(c.toY - c.y) * lh}px)`;
    });
    await wait(plan.totalMs + 150);
    if (!skip) await showMessage(pile);
  } finally {
    for (const t of evs) window.removeEventListener(t, onEvent, { capture: true });
    layer.remove();
    note.remove();
    screenEl.style.visibility = priorVis;
  }
}
