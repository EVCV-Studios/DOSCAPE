// PATIENCE OF THE GHOST: an original shareware patience game. Pure rules, no
// screen. The ghost is a single free cell that holds one card.
//
// THE RULES (these are shown in the game's HELP, see PATIENCE_RULES):
//   * 28 cards are dealt face down in 7 columns of 4. Only the top card of a
//     column is turned up. The other 24 cards are the stock, one pass only.
//   * Take a card from the stock to put it face up on the waste (the pile next
//     to it). Only the top card of the waste counts.
//   * Remove any two turned-up cards whose values add up to 13
//     (A=1 ... J=11, Q=12) and a K on its own. Turned-up means: the top of a
//     column, the top of the waste, or the card in the ghost cell.
//   * The ghost cell holds one card from a column or the waste, to uncover
//     the next card. Kings do not need it: they just leave.
//   * Clear all 52 cards to win. Every deal the game hands out can be won.

import { PATIENCE_CODE } from '../engine/mail';

export const PATIENCE_TITLE = 'PATIENCE OF THE GHOST';
export const PATIENCE_VERSION = 'v1.2';
/** How a deal count turns into a nag: on open, and after every 30 deals. */
export const NAG_EVERY = 30;
/** Seconds the nag screen makes you wait. */
export const NAG_SECONDS = 5;

/** The shareware author, as the nag screen shows them. All invented. */
export const PATIENCE_AUTHOR = {
  name: 'E. THRIPP',
  company: 'THRIPP SHAREWARE',
  address: ['THRIPP SHAREWARE', 'P.O. BOX 40', 'LOWER MARLOW'],
  price: '$15',
};

// The registration code lives in src/engine/mail.ts (day 12's mail gives it), so the mail and
// this game can never disagree. Re-exported here for the nag screen and its tests.
export { PATIENCE_CODE };

/** Letters and digits only, upper case: so "ghost 4417", "GHOST4417" and "Ghost-4417" all match. */
export function normaliseCode(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '');
}
export function isPatienceCode(s: string): boolean {
  return normaliseCode(s) === normaliseCode(PATIENCE_CODE);
}

/**
 * Does the nag screen show now? `deals` is how many deals have been started
 * (including this one's predecessors). It shows when the program is opened,
 * and again after every 30th deal. A registered copy never nags.
 */
export function nagDue(deals: number, justOpened: boolean, registered = false): boolean {
  if (registered) return false;
  if (justOpened) return true;
  return deals > 0 && deals % NAG_EVERY === 0;
}

export const PATIENCE_RULES = [
  'Remove two face-up cards that add up to 13',
  '(A=1  J=11  Q=12), or a King on its own.',
  'Face-up: column tops, waste top, ghost cell.',
  'The ghost cell holds one card to dig deeper.',
  'One pass through the stock. Clear all 52.',
];

// ── Cards ────────────────────────────────────────────────────────────────

export const SUITS = ['\u2660', '\u2665', '\u2666', '\u2663'] as const; // spade heart diamond club
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;

/** Card 0..51. Rank 1..13 (A..K), suit 0..3. */
export const rankOf = (c: number) => (c % 13) + 1;
export const suitOf = (c: number) => Math.floor(c / 13);
export const cardName = (c: number) => `${RANKS[c % 13]}${SUITS[suitOf(c)]}`;

export const COLS = 7;
export const PER_COL = 4;

export interface Game {
  seed: number;
  /** Seven columns; the top (face-up) card is the last. */
  cols: number[][];
  /** Face-down stock; the next card to draw is the last. */
  stock: number[];
  /** Face-up waste; the top is the last. */
  waste: number[];
  /** The ghost cell. */
  cell: number | null;
  /** Moves made. */
  moves: number;
}

export type Ref = { k: 'col'; i: number } | { k: 'waste' } | { k: 'cell' };
export type Move =
  | { t: 'draw' }
  | { t: 'king'; a: Ref }
  | { t: 'pair'; a: Ref; b: Ref }
  | { t: 'park'; a: Ref };

/** A small seeded random number generator (0 <= n < 1), so a seed is a deal. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The same seed always gives the same deal. */
export function deal(seed: number): Game {
  const rnd = mulberry32(seed);
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const cols = Array.from({ length: COLS }, (_, i) => deck.slice(i * PER_COL, (i + 1) * PER_COL));
  return { seed, cols, stock: deck.slice(COLS * PER_COL), waste: [], cell: null, moves: 0 };
}

export const remaining = (g: Game) =>
  g.cols.reduce((n, c) => n + c.length, 0) + g.stock.length + g.waste.length + (g.cell === null ? 0 : 1);
export const isWon = (g: Game) => remaining(g) === 0;

/** The face-up card at a spot, if any. */
export function peek(g: Game, r: Ref): number | undefined {
  if (r.k === 'col') return g.cols[r.i]?.[g.cols[r.i].length - 1];
  if (r.k === 'waste') return g.waste[g.waste.length - 1];
  return g.cell ?? undefined;
}

const sameRef = (a: Ref, b: Ref) => a.k === b.k && (a.k !== 'col' || (b as { i: number }).i === a.i);

function exposed(g: Game): Ref[] {
  const refs: Ref[] = [];
  for (let i = 0; i < COLS; i++) if (g.cols[i].length) refs.push({ k: 'col', i });
  if (g.waste.length) refs.push({ k: 'waste' });
  if (g.cell !== null) refs.push({ k: 'cell' });
  return refs;
}

export function legalMoves(g: Game): Move[] {
  const ms: Move[] = [];
  const ex = exposed(g);
  for (const a of ex) if (rankOf(peek(g, a)!) === 13) ms.push({ t: 'king', a });
  for (let i = 0; i < ex.length; i++) {
    for (let j = i + 1; j < ex.length; j++) {
      if (rankOf(peek(g, ex[i])!) + rankOf(peek(g, ex[j])!) === 13) ms.push({ t: 'pair', a: ex[i], b: ex[j] });
    }
  }
  if (g.stock.length) ms.push({ t: 'draw' });
  if (g.cell === null) {
    for (const a of ex) if (a.k !== 'cell' && rankOf(peek(g, a)!) !== 13) ms.push({ t: 'park', a });
  }
  return ms;
}

export function isLegal(g: Game, m: Move): boolean {
  switch (m.t) {
    case 'draw': return g.stock.length > 0;
    case 'king': { const c = peek(g, m.a); return c !== undefined && rankOf(c) === 13; }
    case 'pair': {
      const a = peek(g, m.a), b = peek(g, m.b);
      return a !== undefined && b !== undefined && !sameRef(m.a, m.b) && rankOf(a) + rankOf(b) === 13;
    }
    case 'park': {
      const c = peek(g, m.a);
      return g.cell === null && m.a.k !== 'cell' && c !== undefined && rankOf(c) !== 13;
    }
  }
}

function clone(g: Game): Game {
  return { ...g, cols: g.cols.map((c) => c.slice()), stock: g.stock.slice(), waste: g.waste.slice() };
}

function take(g: Game, r: Ref): number {
  if (r.k === 'col') return g.cols[r.i].pop()!;
  if (r.k === 'waste') return g.waste.pop()!;
  const c = g.cell!;
  g.cell = null;
  return c;
}

/** Make a move. Returns the new game, or null if the move is not legal (the old game is never changed). */
export function applyMove(g: Game, m: Move): Game | null {
  if (!isLegal(g, m)) return null;
  const n = clone(g);
  n.moves++;
  switch (m.t) {
    case 'draw': n.waste.push(n.stock.pop()!); break;
    case 'king': take(n, m.a); break;
    case 'pair': take(n, m.a); take(n, m.b); break;
    case 'park': n.cell = take(n, m.a); break;
  }
  return n;
}

// ── A solver, so that every deal can be won ──────────────────────────────

const keyOf = (g: Game) => `${g.cols.map((c) => c.join(',')).join('|')}/${g.stock.length}/${g.waste.join(',')}/${g.cell ?? ''}`;

export interface Solution { moves: Move[] | null; /** The search ran out of nodes before it knew. */ gaveUp: boolean }

/**
 * Depth-first search for a winning list of moves from this position.
 * Removing cards is tried before drawing, drawing before parking.
 */
export function solve(g: Game, maxNodes = 40_000): Solution {
  const seen = new Set<string>();
  let nodes = 0;
  const path: Move[] = [];
  let gaveUp = false;

  const go = (s: Game): boolean => {
    if (isWon(s)) return true;
    if (nodes++ > maxNodes) { gaveUp = true; return false; }
    const k = keyOf(s);
    if (seen.has(k)) return false;
    seen.add(k);
    let ms = legalMoves(s);
    ms.sort((a, b) => weight(a) - weight(b));
    // A King never helps anyone by staying: taking it is always safe, so it is the only branch.
    if (ms.length && ms[0].t === 'king') ms = [ms[0]];
    for (const m of ms) {
      const n = applyMove(s, m)!;
      path.push(m);
      if (go(n)) return true;
      path.pop();
      if (gaveUp) return false;
    }
    return false;
  };

  const won = go(g);
  return { moves: won ? path.slice() : null, gaveUp };
}

const weight = (m: Move) => (m.t === 'king' ? 0 : m.t === 'pair' ? 1 : m.t === 'draw' ? 2 : 3);

/**
 * The first seed at or after `from` whose deal can be won. Players never get
 * an impossible hand. Returns the seed and its deal.
 */
export function dealSolvable(from: number, tries = 400): { seed: number; game: Game } {
  for (let s = from; s < from + tries; s++) {
    const game = deal(s);
    if (solve(game).moves) return { seed: s, game };
  }
  // Practically unreachable; hand back the plain deal rather than hang.
  return { seed: from, game: deal(from) };
}

/** A suggestion for the HINT button: the next move of a winning line, if one is found. */
export function hint(g: Game): Move | null {
  if (isWon(g)) return null;
  const s = solve(g, 20_000);
  if (s.moves?.length) return s.moves[0];
  // No known win from here: suggest any removal, else a draw.
  return legalMoves(g).sort((a, b) => weight(a) - weight(b))[0] ?? null;
}
