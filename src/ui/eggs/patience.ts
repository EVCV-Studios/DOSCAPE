// PATIENCE OF THE GHOST, as a PANES program: draws the game from
// src/eggs/patience.ts inside a window body the caller provides, and runs the
// shareware nag screen. Tap, click or use the keys: 1-7 columns, W waste,
// C ghost cell, D draw, H hint, N new deal.

import './eggs.css';
import {
  PATIENCE_TITLE, PATIENCE_VERSION, PATIENCE_AUTHOR, PATIENCE_RULES, NAG_SECONDS,
  COLS, SUITS, RANKS, dealSolvable, applyMove, isLegal, isWon, legalMoves, peek, remaining, hint,
  isPatienceCode, nagDue, rankOf, suitOf,
  type Game, type Ref, type Move,
} from '../../eggs/patience';

export interface PatienceOpts {
  sound(kind: 'key' | 'enter' | 'error' | 'title'): void;
  /** The Quit button was pressed: close the window. */
  onClose(): void;
  /** The registration code was typed in: called with 'patience'. */
  onSecret(id: string): void;
  /** A deal was cleared. Called once per won deal (the caller may record it). */
  onWin?(): void;
  /** Already registered (the secret is in the profile): never nag. */
  registered?: boolean;
  /** Deals started so far, kept by the caller if it wants the count to survive reopening. */
  deals?: { get(): number; set(n: number): void };
}

const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANK_NAMES = ['ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'jack', 'queen', 'king'];
const cardText = (c: number) => `${RANKS[c % 13]}${SUITS[suitOf(c)]}`.padStart(3, ' ');
const cardLabel = (c: number) => `${RANK_NAMES[rankOf(c) - 1]} of ${SUIT_NAMES[suitOf(c)]}`;

let sessionDeals = 0;

export function openPatience(container: HTMLElement, opts: PatienceOpts): { close(): void } {
  const deals = opts.deals ?? { get: () => sessionDeals, set: (n: number) => { sessionDeals = n; } };
  let registered = !!opts.registered;
  let game: Game = dealSolvable(Math.floor(Math.random() * 100000)).game;
  let sel: Ref | null = null;
  let shown: Set<string> = new Set();
  let msg = '';
  let nagEl: HTMLElement | null = null;
  let nagTimer = 0;
  let showRules = false;
  let closed = false;

  container.replaceChildren();
  const root = document.createElement('div');
  root.className = 'eg-pc';
  container.append(root);

  const refKey = (r: Ref) => (r.k === 'col' ? `c${r.i}` : r.k);
  const sameRef = (a: Ref, b: Ref) => refKey(a) === refKey(b);

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  /** `fk` names a control, so focus can go back to the same one after the table is drawn again. */
  function button(text: string, cls: string, label: string, on: () => void, fk = ''): HTMLButtonElement {
    const b = el('button', cls, text);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    if (fk) b.dataset.fk = fk;
    b.addEventListener('click', on);
    return b;
  }

  /** One live region for the whole game, made once and kept: replacing it on every redraw would stop it being announced. */
  const statusEl = el('div', 'eg-pc-msg');
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');

  /** Nothing useful left: no king, no pair, no stock to draw, and no parking that would free one. */
  function stuck(g: Game): boolean {
    const ms = legalMoves(g);
    if (ms.some((m) => m.t !== 'park')) return false;
    for (const m of ms) {
      const n = applyMove(g, m);
      if (n && legalMoves(n).some((x) => x.t !== 'park')) return false;
    }
    return true;
  }

  function slot(ref: Ref, label: string, keyHint: string): HTMLButtonElement {
    const c = peek(game, ref);
    const empty = c === undefined;
    const cls = 'eg-card' + (empty ? ' empty' : '') + (sel && sameRef(sel, ref) ? ' sel' : '') + (shown.has(refKey(ref)) ? ' hint' : '');
    const b = button(empty ? ' -- ' : cardText(c), cls, empty ? `${label}, empty` : `${label}: ${cardLabel(c)}`, () => tap(ref), refKey(ref));
    b.title = keyHint;
    // A selected card is a pressed toggle, for screen readers.
    b.setAttribute('aria-pressed', String(!!sel && sameRef(sel, ref)));
    return b;
  }

  function render() {
    if (closed) return;
    // Redrawing replaces every control; remember which one had the focus, and give it back to its twin.
    const had = document.activeElement as HTMLElement | null;
    const focusKey = had && root.contains(had) ? had.dataset.fk : undefined;
    const top = el('div', 'eg-pc-top');
    // Stock
    const stock = button(game.stock.length ? `\u2592\u2592\n${String(game.stock.length).padStart(2)}` : ' \n--', 'eg-card stock' + (game.stock.length ? '' : ' empty') + (shown.has('draw') ? ' hint' : ''),
      game.stock.length ? `Draw a card. ${game.stock.length} left in the stock` : 'Stock is empty', () => draw(), 'draw');
    stock.title = 'D';
    const grow = el('div', 'eg-grow');
    grow.append(el('div', 'eg-pc-status', `${PATIENCE_TITLE}`), el('div', 'eg-pc-status', `Cards left ${remaining(game)}   Moves ${game.moves}`));
    top.append(stock, slot({ k: 'waste' }, 'Waste', 'W'), grow, slot({ k: 'cell' }, 'Ghost cell', 'C'));

    const cols = el('div', 'eg-pc-cols');
    for (let i = 0; i < COLS; i++) {
      const col = el('div', 'eg-pc-col');
      const n = game.cols[i].length;
      for (let k = 0; k < n - 1; k++) col.append(el('div', 'eg-pc-back', '\u2592\u2592\u2592'));
      col.append(slot({ k: 'col', i }, `Column ${i + 1}`, String(i + 1)));
      cols.append(col);
    }

    statusEl.textContent = msg;
    const row = el('div', 'eg-pc-row');
    row.append(
      button('Deal', 'eg-btn', 'New deal', () => newDeal(), 'b-deal'),
      button('Hint', 'eg-btn', 'Show a hint', () => showHint(), 'b-hint'),
      button('Rules', 'eg-btn', 'Show the rules', () => { showRules = !showRules; render(); }, 'b-rules'),
      button('Quit', 'eg-btn', 'Quit', () => opts.onClose(), 'b-quit'),
    );
    const parts: HTMLElement[] = [top, cols, statusEl, row];
    if (showRules) parts.push(el('div', 'eg-pc-status', PATIENCE_RULES.join('\n')));
    parts.push(el('div', 'eg-pc-status', `${PATIENCE_VERSION}  ${registered ? 'Registered copy' : 'Shareware - unregistered'}`));
    // Keep the nag (if open) on top: re-attach after redrawing. Behind it, the table is inert (no focus, hidden from screen readers).
    if (nagEl) parts.forEach((p) => p.setAttribute('inert', ''));
    root.replaceChildren(...parts, ...(nagEl ? [nagEl] : []));
    if (focusKey && !nagEl) root.querySelector<HTMLElement>(`[data-fk="${focusKey}"]`)?.focus({ preventScroll: true });
  }

  function afterMove() {
    shown = new Set();
    if (isWon(game)) {
      msg = 'YOU CLEARED THE TABLE. The ghost bows, and whispers: TRAINER CARROTS.';
      opts.sound('title');
      opts.onWin?.();
    } else if (stuck(game)) {
      msg = 'No moves left. Press Deal.';
      opts.sound('error');
    } else {
      msg = '';
    }
    render();
  }

  function play(m: Move): boolean {
    const n = applyMove(game, m);
    if (!n) return false;
    game = n;
    sel = null;
    opts.sound('key');
    afterMove();
    return true;
  }

  function draw() {
    if (nagEl) return;
    sel = null;
    if (!play({ t: 'draw' })) { opts.sound('error'); msg = 'The stock is empty.'; render(); }
  }

  function tap(ref: Ref) {
    if (nagEl || closed) return;
    const c = peek(game, ref);
    // The ghost cell: an empty one takes the selected card.
    if (c === undefined) {
      if (ref.k === 'cell' && sel) {
        const m: Move = { t: 'park', a: sel };
        if (isLegal(game, m)) { play(m); return; }
      }
      opts.sound('error');
      return;
    }
    if (rankOf(c) === 13) { play({ t: 'king', a: ref }); return; }
    if (!sel) { sel = ref; opts.sound('key'); shown = new Set(); render(); return; }
    if (sameRef(sel, ref)) { sel = null; render(); return; }
    const m: Move = { t: 'pair', a: sel, b: ref };
    if (isLegal(game, m)) { play(m); return; }
    // Not 13: move the selection instead, with a small complaint.
    opts.sound('error');
    sel = ref;
    msg = 'Those do not add up to 13.';
    render();
  }

  function showHint() {
    if (nagEl) return;
    const m = hint(game);
    shown = new Set();
    sel = null;
    if (!m) { msg = 'Nothing to suggest.'; }
    else if (m.t === 'draw') { shown.add('draw'); msg = 'Try the stock.'; }
    else {
      const refs = m.t === 'pair' ? [m.a, m.b] : [m.a];
      refs.forEach((r) => shown.add(refKey(r)));
      msg = m.t === 'park' ? 'Park the marked card in the ghost cell.' : 'These two go together.';
      if (m.t === 'king') msg = 'A King can leave.';
    }
    opts.sound('enter');
    render();
  }

  function newDeal() {
    if (nagEl) return;
    const n = deals.get() + 1;
    deals.set(n);
    game = dealSolvable(Math.floor(Math.random() * 100000)).game;
    sel = null; shown = new Set(); msg = '';
    opts.sound('enter');
    render();
    if (nagDue(n, false, registered)) showNag();
  }

  // ── The shareware nag ──
  function showNag() {
    if (nagEl || closed) return;
    let left = NAG_SECONDS;
    const nag = el('div', 'eg-nag');
    nag.setAttribute('role', 'dialog');
    nag.setAttribute('aria-modal', 'true');
    nag.setAttribute('aria-label', 'Unregistered copy');
    nag.tabIndex = -1;
    // Where the focus was, to give it back when the box closes.
    const opener = document.activeElement as HTMLElement | null;
    const openerKey = opener && root.contains(opener) ? opener.dataset.fk : undefined;
    const box = el('div', 'eg-nag-box');
    const a = PATIENCE_AUTHOR;
    box.append(
      el('pre', 'eg-big', `UNREGISTERED COPY\n${PATIENCE_TITLE} ${PATIENCE_VERSION}`),
      el('pre', '', `This is shareware. If you enjoy it,\nsend ${a.price} to:\n\n${a.address.join('\n')}\n\nand we will mail you a registration code.`),
    );
    const err = el('div', 'eg-nag-err');
    err.setAttribute('role', 'status');
    const form = el('form', 'eg-nag-row');
    const input = el('input');
    input.type = 'text';
    input.placeholder = 'CODE';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'characters');
    input.setAttribute('aria-label', 'Registration code');
    input.enterKeyHint = 'done';
    const reg = el('button', 'eg-btn', 'Register');
    reg.type = 'submit';
    form.append(input, reg);
    const cont = el('button', 'eg-btn', `Wait ${left}...`);
    cont.type = 'button';
    cont.disabled = true;
    box.append(el('pre', '', 'Registration code:'), form, err, cont);
    nag.append(box);
    nagEl = nag;

    const tick = () => {
      left--;
      if (left <= 0) {
        clearInterval(nagTimer);
        cont.disabled = false;
        cont.textContent = 'Continue';
      } else cont.textContent = `Wait ${left}...`;
    };
    nagTimer = window.setInterval(tick, 1000);

    const dismiss = () => {
      clearInterval(nagTimer);
      nag.remove();
      nagEl = null;
      render();
      if (openerKey) root.querySelector<HTMLElement>(`[data-fk="${openerKey}"]`)?.focus({ preventScroll: true });
    };
    // The focus stays inside the box: Tab goes round its own controls.
    nag.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const ctl = [...nag.querySelectorAll<HTMLElement>('input, button')].filter((x) => !(x as HTMLButtonElement).disabled);
      if (!ctl.length) { e.preventDefault(); nag.focus(); return; }
      const first = ctl[0], last = ctl[ctl.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === nag || !nag.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !nag.contains(at))) { e.preventDefault(); first.focus(); }
    });
    cont.addEventListener('click', () => { if (!cont.disabled) { opts.sound('enter'); dismiss(); } });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (isPatienceCode(input.value)) {
        registered = true;
        opts.onSecret('patience');
        opts.sound('title');
        msg = 'Thank you for registering!';
        dismiss();
      } else {
        opts.sound('error');
        err.textContent = input.value.trim() ? 'That is not a valid registration code.' : 'Type your registration code first.';
      }
    });
    root.append(nag);
    // The rest of the table cannot be reached, or read, while the box is up.
    [...root.children].forEach((c) => { if (c !== nag) c.setAttribute('inert', ''); });
    // A keyboard goes straight to the code field; on touch, focus the box itself so the phone keyboard stays down.
    (window.matchMedia?.('(pointer: fine)').matches ? input : nag).focus({ preventScroll: true });
  }

  // ── Keys ──
  const onKey = (e: KeyboardEvent) => {
    if (!container.isConnected) { cleanup(); return; }
    if (nagEl || e.ctrlKey || e.metaKey || e.altKey) return;
    // PANES has other windows (the Jotter, the Clock): keys belong to this game only while its window is the active, top one.
    const win = container.closest('.p-win');
    if (win && !win.classList.contains('active')) return;
    const t = e.target as HTMLElement | null;
    if (t && /^(INPUT|TEXTAREA)$/.test(t.tagName)) return;
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '7') tap({ k: 'col', i: Number(k) - 1 });
    else if (k === 'w') tap({ k: 'waste' });
    else if (k === 'c') tap({ k: 'cell' });
    else if (k === 'd' || k === ' ') { if (t?.tagName === 'BUTTON' && k === ' ') return; draw(); }
    else if (k === 'h') showHint();
    else if (k === 'n') newDeal();
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', onKey);

  function cleanup() {
    closed = true;
    clearInterval(nagTimer);
    document.removeEventListener('keydown', onKey);
  }

  render();
  // Opening the program always nags (unless registered).
  if (nagDue(deals.get(), true, registered)) showNag();
  opts.sound('title');

  return { close() { cleanup(); container.replaceChildren(); } };
}
