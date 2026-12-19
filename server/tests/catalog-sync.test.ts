// The server's catalog (ids and types) and the game's catalog (src/catalog.ts, which scripts/stripe-setup.ts reads prices from)
// must list the same products, or a price would be created in Stripe that the server cannot sell, or the other way round.

import { describe, it, expect } from 'vitest';
import { CATALOG } from '../src/catalog';
import { ALL_PRODUCTS } from '../../src/catalog';

describe('the two product catalogs', () => {
  it('have the same product ids (the free disk aside)', () => {
    expect(CATALOG.map((p) => p.id).sort()).toEqual(ALL_PRODUCTS.filter((p) => p.status !== 'free').map((p) => p.id).sort());
  });

  it('agree on what each one is', () => {
    const kind = { tokens: 'consumable', member: 'subscription' } as Record<string, string>;
    for (const s of CATALOG) {
      const g = ALL_PRODUCTS.find((p) => p.id === s.id)!;
      expect(s.kind, s.id).toBe(kind[g.kind] ?? 'non_consumable');
      if (s.tokens) expect(g.tokens, s.id).toBe(s.tokens);
      if (s.plan) expect(g.days, s.id).toBe(s.plan === 'yearly' ? 365 : 30);
    }
  });
});
