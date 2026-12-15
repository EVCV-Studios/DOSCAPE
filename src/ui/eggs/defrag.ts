// DEFRAG on screen: a text-mode disk optimiser over the whole monitor. Each step reads the last file
// cluster (r) and writes it into the first gap (W). It takes about twenty seconds, whatever the size.
// Any key or tap stops it. With reduced motion it shows the tidy drive straight away.

import './eggs.css';
import { applyMove, defragVerdict, fragmentation, movesLeft, newDisk, nextMove, type Cell, type Move } from '../../eggs/defrag';

export interface DefragOpts {
  cols: number;
  rows: number;
  reduced: boolean;
  title: string;
  /** Hard disk chatter for this many milliseconds (the caller checks the sound setting). */
  chatter(ms: number): void;
}

const GLYPH: Record<Cell, string> = { used: '■', free: '░', fixed: 'X', bad: 'B' };
const TICK_MS = 70;
const TARGET_MS = 20_000;

export function runDefrag(host: HTMLElement, o: DefragOpts): Promise<void> {
  return new Promise((resolve) => {
    const W = Math.max(20, Math.min(118, o.cols - 2));
    const gridRows = Math.max(3, o.rows - 8);
    const cells = newDisk(W * gridRows, Math.random);
    const before = fragmentation(cells);
    const total = Math.max(1, movesLeft(cells));
    // Moves per step, so the whole job takes about TARGET_MS: two ticks a step (read, then write).
    const per = Math.max(1, Math.ceil((total * 2 * TICK_MS) / TARGET_MS));
    // Rounding `per` up can halve the time, so stretch each tick back towards the target (within reason).
    const tickMs = Math.min(200, Math.max(TICK_MS, Math.round(TARGET_MS / (2 * Math.ceil(total / per)))));
    let done = 0;
    const started = performance.now();

    const box = document.createElement('div');
    box.className = 'eg-defrag';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', `${o.title}. Press any key to stop.`);
    const title = document.createElement('div');
    title.className = 'eg-df-title';
    title.textContent = ` ${o.title}`.padEnd(W + 2);
    const top = document.createElement('div');
    top.textContent = `┌${'─'.repeat(W)}┐`;
    const grid = document.createElement('div');
    grid.className = 'eg-df-grid';
    grid.setAttribute('aria-hidden', 'true');
    const bottom = document.createElement('div');
    bottom.textContent = `└${'─'.repeat(W)}┘`;
    const status = document.createElement('div');
    status.className = 'eg-df-status';
    box.append(title, top, grid, bottom, status);
    host.appendChild(box);

    const rowEls: HTMLDivElement[] = [];
    for (let r = 0; r < gridRows; r++) {
      const row = document.createElement('div');
      row.append('│');
      for (let c = 0; c < W; c++) row.appendChild(document.createElement('span'));
      row.append('│');
      grid.appendChild(row);
      rowEls.push(row);
    }
    const spanAt = (i: number) => rowEls[Math.floor(i / W)].children[i % W] as HTMLSpanElement;
    const paint = (i: number, mark?: 'r' | 'W') => {
      const s = spanAt(i);
      s.textContent = mark ?? GLYPH[cells[i]];
      s.className = mark ? 'eg-df-rw' : `eg-df-${cells[i]}`;
    };
    cells.forEach((_, i) => paint(i));

    const clock = (ms: number) => {
      const s = Math.floor(ms / 1000);
      return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    };
    const barW = Math.max(8, Math.min(30, W - 14));
    const showStatus = (line1: string, at = -1) => {
      const pct = Math.min(100, Math.floor((done / total) * 100));
      const fill = Math.round((pct / 100) * barW);
      status.replaceChildren(...[
        ` ${line1}`,
        ` Cluster ${at >= 0 ? (at + 2).toLocaleString('en-US') : '-'}`.padEnd(20) + `${pct}% complete`,
        ` [${'█'.repeat(fill)}${'░'.repeat(barW - fill)}] ${clock(performance.now() - started)}`,
        ` ■ Used ░ Free r Read W Write X Fixed`,
        finished ? ' Any key or tap to go back.' : ' Any key or tap stops it.',
      ].map((t) => { const d = document.createElement('div'); d.textContent = t; return d; }));
    };

    let stopped = false;
    let finished = false;
    let timer = 0;
    let reading: Move[] = [];
    let ticks = 0;

    const end = () => {
      finished = true;
      window.clearInterval(timer);
      for (const i of reading.flatMap((m) => [m.from, m.to])) paint(i);
      reading = [];
      const lines = defragVerdict(before, stopped);
      const dlg = document.createElement('div');
      dlg.className = 'eg-df-done';
      dlg.setAttribute('role', 'alert');
      const width = Math.min(W - 2, Math.max(...lines.map((l) => l.length), 15) + 4);
      dlg.textContent = [
        `╔${'═'.repeat(width)}╗`,
        ...lines.map((l) => `║${('  ' + l).padEnd(width)}║`),
        `║${''.padEnd(width)}║`,
        `║${'[ Press any key ]'.padStart(Math.floor((width + 17) / 2)).padEnd(width)}║`,
        `╚${'═'.repeat(width)}╝`,
      ].join('\n');
      box.appendChild(dlg);
      showStatus(stopped ? 'Stopped.' : 'Finished condensing.');
      // A short pause first, so the key that stopped it does not close the box too.
      window.setTimeout(() => { closable = true; }, 350);
    };
    let closable = false;

    const step = () => {
      if (stopped) { end(); return; }
      if (reading.length) {
        // Write: each read cluster lands in its gap.
        for (const m of reading) { applyMove(cells, m); paint(m.from); paint(m.to, 'W'); done++; }
        const wrote = reading;
        reading = [];
        // The W turns back into a plain block a tick later (unless that cluster is being read again).
        window.setTimeout(() => { for (const m of wrote) if (!reading.some((r) => r.from === m.to)) paint(m.to); }, tickMs);
        showStatus('Optimizing drive C:', wrote[wrote.length - 1].to);
        return;
      }
      // Read: pick the next moves (each one depends on the last, so plan them on a copy).
      const plan = [...cells];
      for (let k = 0; k < per; k++) {
        const m = nextMove(plan);
        if (!m) break;
        applyMove(plan, m);
        reading.push(m);
      }
      if (!reading.length) { end(); return; }
      for (const m of reading) paint(m.from, 'r');
      if (ticks++ % 8 === 0) o.chatter(500);
      showStatus('Optimizing drive C:', reading[0].from);
    };

    const close = () => {
      removeEventListener('keydown', onKey, true);
      box.remove();
      resolve();
    };
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (finished) { if (closable) close(); } else stopped = true;
    };
    box.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (finished) { if (closable) close(); } else stopped = true;
    });
    addEventListener('keydown', onKey, true);

    if (o.reduced) {
      // No moving blocks: the tidy drive, straight away.
      for (let m = nextMove(cells); m; m = nextMove(cells)) { applyMove(cells, m); done++; }
      cells.forEach((_, i) => paint(i));
      end();
      return;
    }
    showStatus('Reading drive information...');
    o.chatter(900);
    window.setTimeout(() => { timer = window.setInterval(step, tickMs); }, 900);
  });
}
