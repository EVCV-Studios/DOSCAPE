// PANES 3.1: a hidden early-90s windowed shell, found from the DOS prompt
// (C:\PANES\PANES). Drawn as it would look on a green monochrome monitor.
// Windows drag by their title bar. Click an icon to select it, click again
// (or double-click) to open it; on touch screens one tap opens.
// Mini games will live here later ("Insert Disk 2").

import { BRAND as B, spaced } from '../brand';
import { openPatience } from './eggs/patience';

interface Opts {
  device: boolean;
  /** Go straight to the desktop, with no splash (coming back from the mail). */
  noSplash?: boolean;
  sound(kind: 'key' | 'enter' | 'error' | 'title'): void;
  notes: { get(): string; set(v: string): void };
  onExit(): void;
  /** Leave PANES for the mail-order catalog's games page. */
  order(): void;
  /** Leave PANES for the mail inbox. */
  mail(): void;
  /** A secret was found inside a program (the card game's registration code). */
  onSecret(id: string): void;
  /** A hand of Patience was won. */
  onPatienceWin?(): void;
  /** Is the card game registered? Read each time it opens. */
  registered?(): boolean;
  /** The card game's deal count, kept by the caller so it survives between sessions. */
  patienceDeals?: { get(): number; set(n: number): void };
}

const LOGO = [
  '╔═══╦═══╗',
  '║▓▓▓║░░░║',
  '╠═══╬═══╣',
  '║░░░║▓▓▓║',
  '╚═══╩═══╝',
].join('\n');

export const ICONS: Record<string, string> = {
  jotter: '┌────┐\n│≡≡≡≡│\n│≡≡≡ │\n└────┘',
  clock: ' ┌──┐ \n┌┘↑ └┐\n└┐ ─┘│\n └──┘ ',
  mines: '┌─┬─┐ \n│*│2│ \n├─┼─┤ \n└─┴─┘ ',
  cards: '┌──┐  \n│♠┌──┐\n└─│♥ │\n  └──┘',
  readme: '┌────┐\n│ ?  │\n│    │\n└────┘',
  // An envelope, in characters the VGA font has: box lines and a plain / and \ (it lacks the diagonal box glyphs).
  mail: '┌────┐\n│\\  /│\n│ \\/ │\n└────┘',
  dos: '┌────┐\n│C:\\>│\n│_   │\n└────┘',
};

/** Close any open drop-down menu. Bound to the desktop's root once (the root outlives every session), not once per opening. */
function closeDrops(root: HTMLElement) {
  root.querySelectorAll('.p-drop').forEach((d) => d.remove());
  root.querySelectorAll('.p-menu.open').forEach((m) => m.classList.remove('open'));
}
const dropBound = new WeakSet<HTMLElement>();

export function openPanes(root: HTMLElement, opts: Opts) {
  root.replaceChildren();
  root.hidden = false;
  if (!dropBound.has(root)) { dropBound.add(root); root.addEventListener('click', () => closeDrops(root)); }
  let z = 10;
  let timer = 0;
  let cards: { close(): void } | null = null;
  /** Every window that is open, so ending the session can close each one properly (its onClose clears timers and key handlers). */
  const open = new Set<Win>();

  // ── Splash ──
  const splash = el('div', 'p-splash');
  if (!opts.noSplash) {
    splash.append(pre(LOGO, 'p-logo'), pre(`${spaced(B.gui)}\n\nVersion 3.1\n\nCopyright (C) 1992 ${B.company}`, 'p-splash-t'));
    root.append(splash);
    opts.sound('title');
    timer = window.setTimeout(boot, 1800);
    splash.addEventListener('click', boot);
  }

  function boot() {
    clearTimeout(timer);
    if (root.querySelector('.p-desk') || (!opts.noSplash && !splash.isConnected)) return;
    splash.remove();
    const desk = el('div', 'p-desk');
    root.append(desk);
    // Keep every window's title bar on screen if the screen changes size.
    new ResizeObserver(() => {
      desk.querySelectorAll<HTMLElement>('.p-win').forEach((w) => {
        w.style.left = `${Math.max(4, Math.min(w.offsetLeft, desk.clientWidth - w.offsetWidth - 4))}px`;
        w.style.top = `${Math.max(4, Math.min(w.offsetTop, desk.clientHeight - 40))}px`;
      });
    }).observe(desk);
    shelf(desk);
  }

  // ── Window manager ──
  interface Win { el: HTMLElement; body: HTMLElement; close(): void }

  function win(desk: HTMLElement, title: string, o: { w: number; h?: number; x?: number; y?: number; menus?: Record<string, [string, () => void][]>; onClose?: () => void; modal?: boolean;
    /** What the close box does, if it should ask first instead of closing. */
    onCtl?: () => void }): Win {
    const w = el('div', 'p-win');
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-label', title);
    const bar = el('div', 'p-title');
    const ctl = btn('─', 'p-ctl', 'Close window');
    const name = el('span', 'p-name');
    name.textContent = title;
    bar.append(ctl, name);
    if (!o.modal) bar.append(btn('▼', 'p-sz', 'Minimise'), btn('▲', 'p-sz', 'Maximise'));
    w.append(bar);
    if (o.menus) {
      const mb = el('div', 'p-menubar');
      for (const [label, entries] of Object.entries(o.menus)) {
        const m = btn(label, 'p-menu');
        m.addEventListener('click', (e) => {
          e.stopPropagation();
          closeMenus();
          const drop = el('div', 'p-drop');
          for (const [t, act] of entries) {
            const it = btn(t, 'p-drop-i');
            it.addEventListener('click', (ev) => { ev.stopPropagation(); closeMenus(); act(); });
            drop.append(it);
          }
          m.append(drop);
          m.classList.add('open');
        });
        mb.append(m);
      }
      w.append(mb);
    }
    const body = el('div', 'p-body');
    w.append(body);

    // Size in character cells, clamped to the desk.
    // (The VGA font is 8x16, so 1ch is half an em.)
    w.style.width = `min(calc(${o.w}ch + 8px), calc(100% - 8px))`;
    if (o.h) w.style.height = `min(${o.h}em, calc(100% - 8px))`;
    desk.append(w);
    const cw = desk.clientWidth, ch = desk.clientHeight;
    const x = o.x ?? (cw - w.offsetWidth) / 2;
    w.style.left = `${Math.max(4, Math.min(x, cw - w.offsetWidth - 4))}px`;
    w.style.top = `${Math.max(4, o.y ?? ch * 0.12)}px`;
    focus();

    function focus() {
      desk.querySelectorAll('.p-win.active').forEach((n) => n.classList.remove('active'));
      w.classList.add('active');
      w.style.zIndex = String(++z);
    }
    w.addEventListener('pointerdown', focus);

    // Drag by the title bar.
    bar.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      const sx = e.clientX - w.offsetLeft, sy = e.clientY - w.offsetTop;
      bar.setPointerCapture(e.pointerId);
      const mv = (ev: PointerEvent) => {
        w.style.left = `${Math.max(-w.offsetWidth + 40, Math.min(ev.clientX - sx, desk.clientWidth - 40))}px`;
        w.style.top = `${Math.max(0, Math.min(ev.clientY - sy, desk.clientHeight - 20))}px`;
      };
      const up = () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); };
      bar.addEventListener('pointermove', mv);
      bar.addEventListener('pointerup', up);
    });

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      open.delete(handle);
      w.remove();
      o.onClose?.();
    };
    const handle: Win = { el: w, body, close };
    open.add(handle);
    ctl.addEventListener('click', () => (o.onCtl ? o.onCtl() : close()));
    return handle;
  }

  const closeMenus = () => closeDrops(root);

  /** A small modal box with buttons. */
  function box(desk: HTMLElement, title: string, icon: string, text: string, buttons: [string, () => void][]) {
    // The shade blocks the desktop behind the box. It must sit under the box,
    // so it takes a z-index first and the box (focused next) goes above it.
    const shade = el('div', 'p-shade');
    shade.style.zIndex = String(++z);
    shade.addEventListener('pointerdown', (e) => { e.stopPropagation(); opts.sound('error'); });
    desk.append(shade);
    const b = win(desk, title, { w: 40, modal: true, y: desk.clientHeight * 0.25, onClose: () => { shade.remove(); document.removeEventListener('keydown', onKey, true); } });
    const row = el('div', 'p-msg');
    row.append(pre(icon, 'p-icon-big'), pre(text, 'p-msg-t'));
    const btns = el('div', 'p-btns');
    for (const [t, act] of buttons) {
      const x = btn(t, 'p-btn');
      x.addEventListener('click', () => { b.close(); act(); });
      btns.append(x);
    }
    b.body.append(row, btns);
    (btns.firstElementChild as HTMLElement)?.focus();
    // ENTER presses the focused button; ESC presses the last one (Cancel / OK).
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); (btns.lastElementChild as HTMLElement)?.click(); }
    }
    document.addEventListener('keydown', onKey, true);
    opts.sound('error');
  }

  // ── Program Shelf ──
  function shelf(desk: HTMLElement) {
    const exit = () => box(desk, `Exit ${B.gui}`, '( ! )', `This will end your\n${B.gui} session.`, [
      ['OK', () => { stop(); opts.onExit(); }], ['Cancel', () => {}],
    ]);
    const w = win(desk, 'Program Shelf', {
      w: 46, y: 8, x: 8,
      menus: { File: [['Open Jotter', () => jotter(desk)], [`Exit ${B.gui}...`, exit]], Help: [[`About ${B.gui}...`, () => about(desk)]] },
      onCtl: exit,
    });
    const grid = el('div', 'p-icons');
    const add = (id: string, label: string, act: () => void) => {
      const ic = btn('', 'p-ic', label);
      ic.append(pre(ICONS[id], 'p-ic-art'), pre(label, 'p-ic-l'));
      ic.addEventListener('click', (e) => {
        const touch = (e as PointerEvent).pointerType === 'touch' || opts.device;
        if (touch || ic.classList.contains('sel')) { ic.classList.remove('sel'); opts.sound('enter'); act(); return; }
        grid.querySelectorAll('.sel').forEach((n) => n.classList.remove('sel'));
        ic.classList.add('sel');
      });
      // No dblclick handler: a double-click is two clicks, and the second one already opens it.
      grid.append(ic);
    };
    add('jotter', 'Jotter', () => jotter(desk));
    add('clock', 'Clock', () => clock(desk));
    add('readme', 'Read Me', () => readme(desk));
    add('mail', 'Mail', () => { stop(); opts.mail(); });
    add('mines', 'Mines', () => disk2(desk, 'MINES.EXE'));
    add('cards', 'Patience', () => patience(desk));
    add('dos', 'DOS Prompt', exit);
    w.body.append(grid);
  }

  function disk2(desk: HTMLElement, file: string) {
    box(desk, 'Program Shelf', '( ! )', `Cannot find ${file}.\n\nPlease insert Disk 2\nin drive A:\n\nOrder it from ${B.company}?`, [
      ['Order...', () => { stop(); opts.order(); }], ['Cancel', () => {}],
    ]);
  }

  /** PATIENCE OF THE GHOST: a shareware card game. Its nag and registration code live in the game. */
  function patience(desk: HTMLElement) {
    if (desk.querySelector('.eg-pc')) return;
    const w = win(desk, 'Patience of the Ghost', {
      w: 40, h: 28, y: 6,
      menus: { File: [['Exit', () => w.close()]] },
      onClose: () => { cards?.close(); cards = null; },
    });
    cards = openPatience(w.body, {
      sound: opts.sound,
      onClose: () => w.close(),
      onSecret: opts.onSecret,
      onWin: opts.onPatienceWin,
      registered: opts.registered?.(),
      deals: opts.patienceDeals,
    });
  }

  function about(desk: HTMLElement) {
    box(desk, `About ${B.gui}`, LOGO, `${B.gui} Version 3.1\nCopyright (C) 1992\n${B.company}\n\nFree memory: 384 KB\nTrainer code: MOODSWING`, [['OK', () => {}]]);
  }

  function jotter(desk: HTMLElement) {
    if (desk.querySelector('.p-jot')) return;
    const ta = document.createElement('textarea');
    ta.className = 'p-jot';
    ta.spellcheck = false;
    ta.value = opts.notes.get();
    ta.placeholder = 'Jot down codes and clues here.\nNotes are kept between games.';
    ta.addEventListener('input', () => opts.notes.set(ta.value));
    const w = win(desk, 'Jotter - NOTES.TXT', {
      w: 44, h: 12, y: desk.clientHeight * 0.18,
      menus: { File: [['Clear', () => { ta.value = ''; opts.notes.set(''); }], ['Exit', () => w.close()]] },
    });
    w.body.append(ta);
    if (!opts.device) ta.focus();
  }

  function clock(desk: HTMLElement) {
    if (desk.querySelector('.p-clock')) return;
    const face = pre('', 'p-clock');
    const tick = () => {
      const d = new Date();
      face.textContent = `${d.toLocaleTimeString('en-US')}\n\n${d.toDateString().toUpperCase()}`;
    };
    tick();
    const t = window.setInterval(tick, 1000);
    const w = win(desk, 'Clock', { w: 26, y: desk.clientHeight * 0.3, onClose: () => clearInterval(t) });
    w.body.append(face);
  }

  function readme(desk: HTMLElement) {
    const w = win(desk, 'Read Me - README.TXT', { w: 44, y: desk.clientHeight * 0.22 });
    w.body.append(pre([
      `Welcome to ${B.gui} 3.1.`,
      '',
      'If you are reading this, you went',
      'looking where you were not told to.',
      'Good. Keep doing that.',
      '',
      'More programs arrive on Disk 2.',
      '',
      `        - ${B.company}`,
    ].join('\n'), 'p-text'));
  }

  function stop() {
    clearTimeout(timer);
    // Close each window the proper way, so its onClose runs: the Clock stops ticking, a message box lets go of the keyboard.
    for (const w of [...open]) w.close();
    cards?.close();
    cards = null;
    root.querySelectorAll('.p-win').forEach((w) => w.remove());
    root.hidden = true;
    root.replaceChildren();
  }

  if (opts.noSplash) boot();
  return { close: stop };
}

function el(tag: string, cls: string) {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}
function pre(text: string, cls: string) {
  const e = el('div', cls);
  e.textContent = text;
  return e;
}
function btn(text: string, cls: string, aria?: string) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  if (aria) b.setAttribute('aria-label', aria);
  return b;
}
