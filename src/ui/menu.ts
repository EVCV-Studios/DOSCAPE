// A text-mode menu, drawn the way DOS programs drew them: an inverted title
// bar, a double-line box, numbered items, a key bar along the bottom.
// Everything is plain characters on a character grid sized to the screen.
// Works with arrows / ENTER / ESC / number keys, or by tapping a line.

export interface Item {
  label: string;
  /** Right-hand value, e.g. "ON" for a setting. `narrow` is true on a narrow screen, where a shorter value leaves the label room. */
  value?: (narrow: boolean) => string;
  /** One line of help shown under the box while this item is selected. */
  info?: () => string;
  act?: () => void;
  /** Left/right on a setting. Defaults to act(). */
  cycle?: (dir: 1 | -1) => void;
  disabled?: () => boolean;
}

export interface Page {
  title: string;
  /** The lines above the items. `inner` is the real text width of the box, for a page that lays its own text out (see reflow in engine/mail.ts). */
  body?: (inner: number) => string[];
  /** Which item starts selected (default: the first you can pick). */
  initial?: (items: Item[]) => number;
  items: () => Item[];
  /** A one-line text field (name entry). `secret` shows * for each character typed (passwords). */
  input?: { label: string; max: number; value: string; allowed: RegExp; secret?: boolean; done(v: string): void };
  /** Where ESC goes. Default: the previous page. */
  back?: () => void;
}

interface Opts {
  sound(kind: 'key' | 'enter' | 'error'): void;
  help(): Page;
  /** Text on the left of the top bar. */
  brand: string;
}

export interface Menu {
  open(page: Page, replace?: boolean): void;
  back(): void;
  close(): void;
  refresh(): void;
  key(e: KeyboardEvent): void;
  type(ch: string): void;
  backspace(): void;
  enter(): void;
  readonly isOpen: boolean;
}

/** Wrap text to a width, keeping blank lines. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    if (para.length <= width) { out.push(para); continue; } // keep tables' spacing
    const lead = para.match(/^\s*/)![0];
    let line = '';
    for (const word of para.trim().split(/\s+/)) {
      if (line && (lead + line + ' ' + word).length > width) { out.push(lead + line); line = word; }
      else line = line ? `${line} ${word}` : word;
    }
    if (line) out.push(lead + line);
  }
  return out;
}

const fit = (t: string, w: number) => (t.length > w ? t.slice(0, w) : t.padEnd(w));

export function createMenu(root: HTMLElement, opts: Opts): Menu {
  const stack: Page[] = [];
  let sel = 0;
  let buf = '';
  let clock = 0;

  const page = () => stack[stack.length - 1];
  const items = () => page()?.items() ?? [];
  const enabled = (it: Item) => !it.disabled?.();

  function cols(): number {
    const size = parseFloat(getComputedStyle(root).fontSize) || 16;
    return Math.max(30, Math.floor(root.clientWidth / (size / 2)));
  }

  function line(text: string, cls = ''): HTMLDivElement {
    const d = document.createElement('div');
    d.className = `tl ${cls}`.trim();
    d.textContent = text;
    return d;
  }

  function render() {
    const p = page();
    if (!p) return;
    const C = cols();
    const W = Math.min(C - 2, 62);      // box width
    const inner = W - 4;                 // text width inside "║ " and " ║"
    const pad = ' '.repeat(Math.max(0, Math.floor((C - W) / 2)));
    const list = items();
    if (sel >= list.length) sel = Math.max(0, list.length - 1);
    const frag: HTMLElement[] = [];

    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const top = ` ${opts.brand}`;
    frag.push(line(fit(top, C - time.length - 1) + time + ' ', 'inv'));
    frag.push(line(''));

    const t = ` ${p.title} `.slice(0, W - 2);
    const left = Math.floor((W - 2 - t.length) / 2);
    const titleBar = `╔${'═'.repeat(left)}${t}${'═'.repeat(W - 2 - left - t.length)}╗`;
    frag.push(line(pad + titleBar, 'hi'));
    const row = (t: string, cls = '') => line(`${pad}║ ${fit(t, inner)} ║`, cls);
    frag.push(row(''));

    for (const b of p.body?.(inner) ?? []) for (const l of wrap(b, inner)) frag.push(row(l));
    if (p.body) frag.push(row(''));

    if (p.input) {
      const field = `${p.input.label} [${fit(p.input.secret ? '*'.repeat(buf.length) : buf, p.input.max)}]`;
      const d = row(field, 'hi');
      const cur = document.createElement('span');
      cur.className = 'tcur';
      d.appendChild(cur);
      frag.push(d);
      frag.push(row(''));
    }

    list.forEach((it, i) => {
      const num = i < 9 ? String(i + 1) : i === 9 ? '0' : ' ';
      const narrow = C < 60;
      const val = it.value ? it.value(narrow) : '';
      const label = `${num}  ${it.label}`;
      // Wide: a dotted leader to the value. Narrow: no leader, the value sits at the right and the label gives way.
      const text = narrow && val
        ? fit(` ${fit(label, Math.max(4, inner - val.length - 2))} ${val}`, inner)
        : fit(` ${label}${val ? ' ' + '.'.repeat(Math.max(1, inner - label.length - val.length - 4)) + ' ' : ''}${val}`, inner);
      const d = document.createElement('div');
      d.className = 'tl item' + (enabled(it) ? '' : ' off');
      const a = document.createElement('span'); a.textContent = `${pad}║ `;
      const b = document.createElement('span'); b.textContent = text; b.className = i === sel ? 'sel' : '';
      const c = document.createElement('span'); c.textContent = ' ║';
      d.append(a, b, c);
      d.addEventListener('click', () => { sel = i; activate(); });
      frag.push(d);
    });
    frag.push(row(''));
    frag.push(line(`${pad}╚${'═'.repeat(W - 2)}╝`, 'hi'));

    const info = list[sel]?.info?.();
    if (info) for (const l of wrap(info, W)) frag.push(line(pad + l, 'lo'));

    const spacer = document.createElement('div');
    spacer.className = 'tfill';
    frag.push(spacer);
    const keys = C >= 60
      ? ' ↑↓=Move  ENTER=Select  ←→=Change  ESC=Back  F1=Help'
      : ' ↑↓ Move  ENTER Pick  ESC Back';
    frag.push(line(fit(keys, C), 'inv'));
    root.replaceChildren(...frag);
  }

  function activate() {
    const it = items()[sel];
    if (!it || !enabled(it)) { opts.sound('error'); return; }
    opts.sound('enter');
    if (it.act) it.act(); else it.cycle?.(1);
    render();
  }

  function move(d: number) {
    const list = items();
    if (!list.length) return;
    for (let k = 0; k < list.length; k++) {
      sel = (sel + d + list.length) % list.length;
      if (enabled(list[sel])) break;
    }
    opts.sound('key');
    render();
  }

  const api: Menu = {
    get isOpen() { return !root.hidden; },
    open(p, replace = false) {
      if (replace) stack.pop();
      stack.push(p);
      // Start on the first item you can actually pick (or where the page says).
      const first = p.items();
      sel = p.initial ? Math.min(Math.max(0, p.initial(first)), Math.max(0, first.length - 1)) : Math.max(0, first.findIndex((it) => !it.disabled?.()));
      buf = p.input?.value ?? '';
      root.hidden = false;
      render();
      clearInterval(clock);
      clock = window.setInterval(render, 30_000);
    },
    back() {
      const p = page();
      if (p?.back) { p.back(); return; }
      if (stack.length > 1) { stack.pop(); sel = Math.max(0, page().items().findIndex((it) => !it.disabled?.())); buf = page().input?.value ?? ''; render(); }
    },
    close() { root.hidden = true; stack.length = 0; clearInterval(clock); },
    refresh: render,
    type(ch) {
      const p = page();
      if (p?.input) {
        const c = ch.toUpperCase();
        if (buf.length < p.input.max && p.input.allowed.test(c)) { buf += c; opts.sound('key'); render(); }
        return;
      }
      if (/^[0-9]$/.test(ch)) {
        const i = ch === '0' ? 9 : Number(ch) - 1;
        if (i < items().length) { sel = i; activate(); }
      }
    },
    backspace() { if (page()?.input) { buf = buf.slice(0, -1); render(); } },
    enter() {
      const p = page();
      if (p?.input) { p.input.done(buf.trim()); return; }
      activate();
    },
    key(e) {
      if (root.hidden) return;
      const k = e.key;
      let used = true;
      if (k === 'ArrowUp') move(-1);
      else if (k === 'ArrowDown' || k === 'Tab') move(1);
      else if (k === 'Home') { sel = 0; render(); }
      else if (k === 'End') { sel = items().length - 1; render(); }
      else if (k === 'ArrowLeft' || k === 'ArrowRight') {
        const it = items()[sel];
        if (it?.cycle && enabled(it)) { it.cycle(k === 'ArrowLeft' ? -1 : 1); opts.sound('key'); render(); }
      }
      else if (k === 'Enter') api.enter();
      else if (k === 'Escape') { opts.sound('key'); api.back(); }
      else if (k === 'Backspace') api.backspace();
      else if (k === 'F1') api.open(opts.help());
      else if (k.length === 1 && !e.ctrlKey && !e.metaKey) api.type(k);
      else used = false;
      if (used) e.preventDefault();
    },
  };
  new ResizeObserver(() => { if (!root.hidden) render(); }).observe(root);
  return api;
}
