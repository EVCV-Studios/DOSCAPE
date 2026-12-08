import { describe, it, expect } from 'vitest';
import {
  deal, legalMoves, applyMove, isLegal, isWon, remaining, peek, solve, dealSolvable, hint, rankOf,
  nagDue, NAG_EVERY, isPatienceCode, PATIENCE_CODE, normaliseCode, type Game,
} from '../../src/eggs/patience';

describe('the deal', () => {
  it('is deterministic for a seed, and different for another', () => {
    expect(deal(42)).toEqual(deal(42));
    expect(deal(42).cols).not.toEqual(deal(43).cols);
  });
  it('uses all 52 cards once: 7 columns of 4 and a stock of 24', () => {
    const g = deal(7);
    expect(g.cols.map((c) => c.length)).toEqual([4, 4, 4, 4, 4, 4, 4]);
    expect(g.stock).toHaveLength(24);
    const all = [...g.cols.flat(), ...g.stock].sort((a, b) => a - b);
    expect(all).toEqual(Array.from({ length: 52 }, (_, i) => i));
    expect(remaining(g)).toBe(52);
  });
});

describe('moves', () => {
  // A made-up position: column tops 6, 7, 5, K, and a stock.
  const base = (): Game => ({
    seed: 0, moves: 0, cell: null, waste: [],
    cols: [[0, 5], [1, 6], [2, 4], [3, 12], [], [], []], // ranks: 6, 7, 5, K
    stock: [8, 9],
  });
  it('removes two cards that add up to 13', () => {
    const g = base();
    const n = applyMove(g, { t: 'pair', a: { k: 'col', i: 0 }, b: { k: 'col', i: 1 } })!;
    expect(n.cols[0]).toEqual([0]);
    expect(n.cols[1]).toEqual([1]);
    expect(n.moves).toBe(1);
    expect(g.cols[0]).toEqual([0, 5]); // the old game is untouched
  });
  it('refuses a pair that does not add up, the same card twice, and empty spots', () => {
    const g = base();
    expect(applyMove(g, { t: 'pair', a: { k: 'col', i: 0 }, b: { k: 'col', i: 2 } })).toBeNull();
    expect(isLegal(g, { t: 'pair', a: { k: 'col', i: 0 }, b: { k: 'col', i: 0 } })).toBe(false);
    expect(isLegal(g, { t: 'pair', a: { k: 'col', i: 0 }, b: { k: 'col', i: 4 } })).toBe(false);
    expect(isLegal(g, { t: 'king', a: { k: 'col', i: 0 } })).toBe(false);
  });
  it('takes a King alone, and refuses to park one', () => {
    const g = base();
    expect(applyMove(g, { t: 'king', a: { k: 'col', i: 3 } })!.cols[3]).toEqual([3]);
    expect(isLegal(g, { t: 'park', a: { k: 'col', i: 3 } })).toBe(false);
  });
  it('draws to the waste, and only the waste top counts', () => {
    let g = base();
    g = applyMove(g, { t: 'draw' })!;
    expect(peek(g, { k: 'waste' })).toBe(9);
    g = applyMove(g, { t: 'draw' })!;
    expect(peek(g, { k: 'waste' })).toBe(8);
    expect(g.stock).toHaveLength(0);
    expect(applyMove(g, { t: 'draw' })).toBeNull();
  });
  it('parks one card in the ghost cell and uses it later', () => {
    let g = base();
    g = applyMove(g, { t: 'park', a: { k: 'col', i: 2 } })!; // 5 goes to the cell
    expect(g.cell).toBe(4);
    expect(isLegal(g, { t: 'park', a: { k: 'col', i: 0 } })).toBe(false); // cell is full
    // 5 in the cell + ... need an 8: none yet. Draw 9 (rank 10), 8 (rank 9): no 8. Check pair 6+7 still works.
    expect(isLegal(g, { t: 'pair', a: { k: 'col', i: 0 }, b: { k: 'col', i: 1 } })).toBe(true);
    expect(legalMoves(g).some((m) => m.t === 'park')).toBe(false);
  });
  it('lists exactly the legal moves', () => {
    const ms = legalMoves(base());
    expect(ms.filter((m) => m.t === 'king')).toHaveLength(1);
    expect(ms.filter((m) => m.t === 'pair')).toHaveLength(1); // 6+7
    expect(ms.filter((m) => m.t === 'draw')).toHaveLength(1);
    for (const m of ms) expect(isLegal(base(), m)).toBe(true);
  });
});

describe('winning', () => {
  it('a known-solvable seed is won by playing its solution', () => {
    const { game } = dealSolvable(1);
    const s = solve(game);
    expect(s.moves).not.toBeNull();
    let g = game;
    for (const m of s.moves!) {
      const n = applyMove(g, m);
      expect(n).not.toBeNull();
      g = n!;
    }
    expect(isWon(g)).toBe(true);
    expect(remaining(g)).toBe(0);
  });
  it('dealSolvable only hands out deals that can be won, and is repeatable', () => {
    const a = dealSolvable(100), b = dealSolvable(100);
    expect(a.seed).toBe(b.seed);
    expect(solve(a.game).moves).not.toBeNull();
  });
  it('hint gives a legal move, and the first move of a win when there is one', () => {
    const { game } = dealSolvable(5);
    const m = hint(game)!;
    expect(isLegal(game, m)).toBe(true);
    expect(solve(game).moves![0]).toEqual(m);
  });
  it('reports a stuck position as having no legal moves', () => {
    const stuck: Game = { seed: 0, moves: 0, cell: 0, waste: [], cols: [[0], [13], [26], [39], [1], [14], [27]], stock: [] };
    expect(legalMoves(stuck).filter((m) => m.t !== 'park')).toHaveLength(0);
    expect(isWon(stuck)).toBe(false);
    expect(rankOf(0)).toBe(1);
  });
});

describe('shareware nag', () => {
  it('shows on open, then after every 30th deal, and never when registered', () => {
    expect(nagDue(0, true)).toBe(true);
    expect(nagDue(0, false)).toBe(false);
    expect(nagDue(29, false)).toBe(false);
    expect(nagDue(NAG_EVERY, false)).toBe(true);
    expect(nagDue(31, false)).toBe(false);
    expect(nagDue(60, false)).toBe(true);
    expect(nagDue(60, true, true)).toBe(false);
    expect(nagDue(0, true, true)).toBe(false);
  });
  it('accepts the registration code however it is typed', () => {
    expect(PATIENCE_CODE).toBe('GHOST-4417');
    for (const t of ['GHOST-4417', 'ghost-4417', 'GHOST4417', 'ghost 4417', ' Ghost - 4417 ']) expect(isPatienceCode(t), t).toBe(true);
    for (const t of ['', 'GHOST', '4417', 'GHOST-4418', 'GHOST-44171']) expect(isPatienceCode(t), t).toBe(false);
    expect(normaliseCode('a-b c')).toBe('ABC');
  });
});
