// On-screen keyboard for phones: a beige keyboard under the monitor.
// Top row = one-tap commands; the rest is a normal QWERTY layout.

import { BRAND } from '../brand';
import type { Screen } from '../eggs/bbs';

interface Handlers {
  type(ch: string): void;
  backspace(): void;
  enter(): void;
  command(cmd: string): void;
  vibrate(): boolean;
}

export type QuickSet = [label: string, cmd: string][];

/** The top row changes with what's on screen (game, menu, DOS prompt). */
export const QUICK_GAME: QuickSet = [
  ['LOOK', 'look'], ['INV', 'inventory'], ['N', 'n'], ['S', 's'], ['E', 'e'], ['W', 'w'], ['UP', 'up'], ['DN', 'down'], ['HINT', 'hint'], ['MENU', 'menu'],
];
export const QUICK_MENU: QuickSet = [
  ['▲', '@up'], ['▼', '@down'], ['◄', '@left'], ['►', '@right'], ['ESC', '@esc'],
];
export const QUICK_DOS: QuickSet = [
  ['DIR', 'dir'], ['CD..', 'cd..'], ['CLS', 'cls'], ['HELP', 'help'], ['MAIL', 'mail'], [BRAND.exe, BRAND.exe.toLowerCase()],
];
/** While the bulletin board has the prompt, the top row holds the board's own commands (see bbsStep): ENTER is an empty line. */
export function quickBbs(screen: Screen, guest = false): QuickSet {
  const G: [string, string] = ['G', 'g'];
  switch (screen) {
    case 'main': return [['M', 'm'], ['B', 'b'], ['D', 'd'], ['W', 'w'], ['?', '?'], G];
    case 'door': return guest ? [['BOW', 'b'], ['SLIP', 's'], ['?', '?'], G] : [['O', 'o'], ['U', 'u'], ['T', 't'], ['I', 'i'], ['Q', 'q'], G];
    case 'post': return [['N', 'n'], ['P', 'p'], ['Q', 'q'], G];
    case 'bulletin': case 'who': return [['ENTER', ''], G];
    default: return [['Q', 'q'], G]; // boards, one board, bulletins: pick a number on the keys, or Q
  }
}
const ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

export function buildKeyboard(root: HTMLElement, h: Handlers) {
  root.replaceChildren();
  const row = (cls = '') => {
    const r = document.createElement('div');
    r.className = `row ${cls}`.trim();
    root.appendChild(r);
    return r;
  };
  const key = (r: HTMLElement, label: string, act: () => void, cls = '', aria = label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.className = cls;
    b.setAttribute('aria-label', aria);
    // pointerdown feels instant and doesn't steal focus from the input.
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.classList.add('pressed');
      act();
      if (h.vibrate()) navigator.vibrate?.(8);
    });
    const up = () => b.classList.remove('pressed');
    b.addEventListener('pointerup', up);
    b.addEventListener('pointerleave', up);
    b.addEventListener('pointercancel', up);
    r.appendChild(b);
    return b;
  };

  const q = row('quick');
  const setQuick = (set: QuickSet) => {
    q.replaceChildren();
    for (const [label, cmd] of set) key(q, label, () => h.command(cmd), '', cmd.startsWith('@') ? cmd.slice(1) : cmd ? `Command: ${cmd}` : label);
  };
  setQuick(QUICK_GAME);

  ROWS.forEach((letters, i) => {
    const r = row();
    for (const ch of letters) key(r, ch, () => h.type(ch.toLowerCase()));
    if (i === 2) key(r, '⌫', h.backspace, 'mid enter', 'Backspace');
    if (i === 3) key(r, '?', () => h.type('?'));
  });

  const last = row();
  key(last, 'SPACE', () => h.type(' '), 'wide', 'Space');
  key(last, 'ENTER', h.enter, 'mid enter', 'Enter');
  return { setQuick };
}
