// The boss key: a dull spreadsheet over the whole monitor, at once. Any key or tap puts the game back.
// The key that closes it is swallowed, so it never types into the prompt.

import './eggs.css';
import { bossSheet } from '../../eggs/retro';

export function showBoss(host: HTMLElement, size: { cols: number; rows: number }, onClose: () => void): { close(): void } {
  const { lines, cursor } = bossSheet(size.cols, size.rows, Math.random);
  const box = document.createElement('div');
  box.className = 'eg-boss';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'A spreadsheet. Press any key to go back.');
  lines.forEach((text, i) => {
    const row = document.createElement('div');
    if (i === 0) row.className = 'eg-boss-bar';
    if (i === cursor[0]) {
      const [, at, len] = cursor;
      const sel = document.createElement('span');
      sel.className = 'eg-boss-cell';
      sel.textContent = text.slice(at, at + len);
      row.append(text.slice(0, at), sel, text.slice(at + len));
    } else {
      row.textContent = text;
    }
    box.appendChild(row);
  });
  host.appendChild(box);

  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    removeEventListener('keydown', onKey, true);
    box.remove();
    onClose();
  };
  const onKey = (e: KeyboardEvent) => {
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close();
  };
  addEventListener('keydown', onKey, true);
  box.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); close(); });
  return { close };
}
