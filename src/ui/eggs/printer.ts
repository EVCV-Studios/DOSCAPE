// The dot-matrix printer on screen. The sheet is drawn once on a canvas (tractor-feed paper: green
// bars, sprocket holes and perforations, text made of round dots) and fed up out of the printer a
// line at a time with the screech. Then it can be shared as a picture or torn off.
// With reduced motion (or instant text) the sheet is there at once. Any key or tap prints the rest.

import './eggs.css';
import { COLS } from '../../eggs/printer';
import { shareImage, type ShareOutcome } from '../share';

export interface PrinterOpts {
  reduced: boolean;
  /** The sheet's lines, already wrapped to COLS (sheet() in src/eggs/printer.ts). */
  lines: string[];
  /** The file name for the shared picture, e.g. doscape-print.png. */
  fileName: string;
  title: string;
  /** Sounds; the caller checks the sound setting. */
  line(ms: number): void;
  tear(): void;
}

const CHAR_W = 8;
const LINE_H = 16;
const STRIP = 22;
const GAP = 12;
const PAD_Y = 16;
/** The picture is drawn this many times bigger than the font, one round dot per font pixel. */
const SCALE = 3;
const LINE_MS = 110;
const BAND = 3;

const PAPER = '#f3f0e6';
const BAR = '#d9e8d2';
const HOLE = '#26282b';
const INK = '#2a2c3c';
const PERF = '#bdb8a8';

/** Draw the whole sheet. Exported for the tests' sake only through its size. */
export function sheetSize(lines: number) {
  return { w: STRIP * 2 + GAP * 2 + COLS * CHAR_W, h: PAD_Y * 2 + lines * LINE_H };
}

function drawSheet(lines: string[], font: string): HTMLCanvasElement {
  const { w, h } = sheetSize(lines.length);
  // The text at font size, to find its pixels.
  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  const s = src.getContext('2d')!;
  s.font = font;
  s.textBaseline = 'top';
  s.fillStyle = '#000';
  const x0 = STRIP + GAP;
  lines.forEach((l, i) => s.fillText(l, x0, PAD_Y + i * LINE_H));
  const px = s.getImageData(0, 0, w, h).data;

  const c = document.createElement('canvas');
  c.width = w * SCALE;
  c.height = h * SCALE;
  const g = c.getContext('2d')!;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, c.width, c.height);
  // Green bars, three lines deep, between the perforations.
  g.fillStyle = BAR;
  for (let y = PAD_Y + BAND * LINE_H, band = 1; y < h; y += BAND * LINE_H, band++) {
    if (band % 2) g.fillRect(STRIP * SCALE, y * SCALE, (w - STRIP * 2) * SCALE, BAND * LINE_H * SCALE);
  }
  // Perforations and sprocket holes down both edges.
  g.strokeStyle = PERF;
  g.lineWidth = SCALE * 0.6;
  g.setLineDash([SCALE * 2, SCALE * 2]);
  for (const x of [STRIP, w - STRIP]) {
    g.beginPath();
    g.moveTo(x * SCALE, 0);
    g.lineTo(x * SCALE, c.height);
    g.stroke();
  }
  g.setLineDash([]);
  g.fillStyle = HOLE;
  for (let y = 12; y < h; y += 24) {
    for (const x of [STRIP / 2, w - STRIP / 2]) {
      g.beginPath();
      g.arc(x * SCALE, y * SCALE, 4.5 * SCALE, 0, Math.PI * 2);
      g.fill();
    }
  }
  // The text: one round dot for each pixel of the font, each line nudged a little, as the head wanders.
  g.fillStyle = INK;
  for (let y = 0; y < h; y++) {
    const row = Math.floor((y - PAD_Y) / LINE_H);
    const nudge = row >= 0 ? (Math.sin(row * 12.9898) * 43758.5453 % 1) * 0.5 : 0;
    for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] < 128) continue;
      g.beginPath();
      g.arc((x + 0.5 + nudge) * SCALE, (y + 0.5) * SCALE, SCALE * 0.58, 0, Math.PI * 2);
      g.fill();
    }
  }
  return c;
}

const SAID: Record<ShareOutcome, string> = {
  shared: 'Shared. The printer is very proud.',
  saved: 'Saved as a picture in your downloads.',
  cancelled: 'Not shared. It is still warm.',
  failed: 'Could not share it. Try again?',
};

export function runPrinter(host: HTMLElement, o: PrinterOpts): Promise<void> {
  return new Promise((resolve) => {
    const box = document.createElement('div');
    box.className = 'eg-printer';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', `Printer. ${o.title}`);

    const feed = document.createElement('div');
    feed.className = 'eg-pr-feed';
    const paperWrap = document.createElement('div');
    paperWrap.className = 'eg-pr-paper';
    feed.appendChild(paperWrap);
    const slot = document.createElement('div');
    slot.className = 'eg-pr-slot';
    slot.setAttribute('aria-hidden', 'true');
    slot.textContent = '▪ ONLINE   LPT1   9-PIN';

    // What the sheet says, for screen readers (the picture is hidden from them).
    const text = document.createElement('pre');
    text.className = 'eg-pr-read';
    text.textContent = o.lines.join('\n');

    const status = document.createElement('div');
    status.className = 'eg-pr-status';
    status.setAttribute('aria-live', 'polite');
    status.textContent = 'Printing...';

    const controls = document.createElement('div');
    controls.className = 'eg-pr-controls';
    const button = (label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.disabled = true;
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      controls.appendChild(b);
      return b;
    };
    let sharing = false;
    const shareBtn = button('SHARE', async () => {
      if (sharing || !canvas) return;
      sharing = true;
      status.textContent = 'Sharing...';
      status.textContent = SAID[await shareImage(canvas, o.fileName, o.title)];
      sharing = false;
    });
    const tearBtn = button('TEAR OFF', () => finish());

    box.append(feed, slot, status, controls, text);
    host.appendChild(box);

    let canvas: HTMLCanvasElement | null = null;
    let shown = 0;
    let timer = 0;
    let done = false;
    let closed = false;

    const place = () => {
      if (!canvas) return;
      // Bottom-anchored: the lines not printed yet are still inside the printer, below the slot.
      const cssH = canvas.getBoundingClientRect().height;
      const per = cssH / sheetSize(o.lines.length).h;
      const printed = shown >= o.lines.length ? cssH : (PAD_Y + shown * LINE_H) * per;
      // The printed part's bottom edge sits at the slot (the feed's bottom edge).
      const feedH = feed.clientHeight;
      const natural = Math.max(0, feedH - cssH);
      paperWrap.style.transform = `translateY(${feedH - printed - natural}px)`;
    };
    const end = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      shown = o.lines.length;
      place();
      // Now it can be read: the paper stops being fed and the feed scrolls instead.
      box.classList.add('eg-pr-done');
      paperWrap.style.transform = '';
      feed.scrollTop = feed.scrollHeight;
      status.textContent = 'Done. Share it, or tear it off.';
      shareBtn.disabled = false;
      tearBtn.disabled = false;
      tearBtn.focus({ preventScroll: true });
    };
    const next = () => {
      if (done || closed) return;
      shown++;
      o.line(LINE_MS);
      place();
      if (shown >= o.lines.length) { timer = window.setTimeout(end, LINE_MS); return; }
      timer = window.setTimeout(next, LINE_MS);
    };

    const font = `${LINE_H}px ${getComputedStyle(host).getPropertyValue('--font').trim() || 'monospace'}`;
    void document.fonts.load(font).catch(() => undefined).then(() => {
      if (closed) return;
      canvas = drawSheet(o.lines, font);
      canvas.className = 'eg-pr-sheet';
      canvas.setAttribute('aria-hidden', 'true');
      paperWrap.appendChild(canvas);
      if (o.reduced) { end(); return; }
      place();
      timer = window.setTimeout(next, 250);
    });

    const onKey = (e: KeyboardEvent) => {
      if (done && e.key !== 'Escape' && e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      if (!done) end(); else finish();
    };
    window.addEventListener('keydown', onKey, true);
    box.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (!done && canvas) end(); });

    function finish() {
      if (closed) return;
      closed = true;
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
      o.tear();
      box.remove();
      resolve();
    }
  });
}
