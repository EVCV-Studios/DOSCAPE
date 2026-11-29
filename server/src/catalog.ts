// The product catalog: ids and types, the same on Apple, Google and Stripe. Mirrors src/store.ts in
// the game (ids never change after release). Prices are NOT here: they live in the stores.

import type { Env } from './env';

export type Kind = 'non_consumable' | 'consumable' | 'subscription';
export type Plan = 'monthly' | 'yearly';

export interface Product {
  id: string;
  kind: Kind;
  /** Hint packs: how many tokens one purchase adds. */
  tokens?: number;
  /** Memberships. */
  plan?: Plan;
}

const nc = (id: string): Product => ({ id, kind: 'non_consumable' });

export const DISKS = ['disk02', 'disk03', 'disk04', 'disk05'] as const;
export const PACKS = ['pack01', 'pack02'] as const;
export const COSMETICS = [
  'theme_ibmblue', 'theme_plasma', 'theme_paper', 'fx_crt', 'clicks_modelm', 'clicks_typewriter', 'boot_pentium', 'boot_286',
] as const;

export const CATALOG: readonly Product[] = [
  ...DISKS.map(nc), ...PACKS.map(nc), nc('boxset'),
  ...COSMETICS.map(nc), nc('retro_pack'), nc('supporter'),
  { id: 'hints_10', kind: 'consumable', tokens: 10 },
  { id: 'hints_50', kind: 'consumable', tokens: 50 },
  { id: 'locknet_monthly', kind: 'subscription', plan: 'monthly' },
  { id: 'locknet_yearly', kind: 'subscription', plan: 'yearly' },
];

const BY_ID = new Map(CATALOG.map((p) => [p.id, p]));
export const productById = (id: unknown): Product | undefined => (typeof id === 'string' ? BY_ID.get(id) : undefined);

/** The product ids that are out now (RELEASED_PRODUCTS). */
export const releasedIds = (env: Env): Set<string> =>
  new Set((env.RELEASED_PRODUCTS ?? '').split(',').map((s) => s.trim()).filter(Boolean));

/**
 * What one purchase of `p` makes owned. The Box Set is every disk and pack released at the moment
 * it is bought; the Retro Pack is every cosmetic. Memberships and token packs make nothing owned.
 */
export function grantedIds(p: Product, released: Set<string>): string[] {
  if (p.kind !== 'non_consumable') return [];
  if (p.id === 'boxset') return [p.id, ...[...DISKS, ...PACKS].filter((id) => released.has(id))];
  if (p.id === 'retro_pack') return [p.id, ...COSMETICS];
  return [p.id];
}
