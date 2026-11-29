// The Lock Systems mail-order catalog: story disks (10 chapters each) and
// PANES game packs. PREVIEW: nothing here takes payment yet. On a phone the
// App Store / Google Play payment sheet will open where the preview box is.
// UK prices incl. VAT: disk £2.99, PANES pack £3.99, Box Set £9.99. On release the
// shown price comes from the store (Apple, Google, Stripe), in the buyer's currency.

import type { Profile } from './profile';
import { ownsProduct } from './entitlements';
import { BRAND } from './brand';

export type Status = 'free' | 'sale' | 'soon';
export type Kind = 'disk' | 'pack' | 'box' | 'tokens' | 'member' | 'cosmetic' | 'supporter';
export type CosmeticType = 'theme' | 'crt' | 'clicks' | 'boot';

export interface Product {
  /** One product id per item, the same on Apple, Google and Stripe. Never rename after release. */
  id: string;
  kind: Kind;
  /** Short label for the floppy, max 11 characters. */
  label: string;
  title: string;
  /** What's on it, one line. */
  contents: string;
  blurb: string;
  price: string;
  status: Status;
  /** Hint packs: how many tokens one purchase adds. Consumable (cannot be restored). */
  tokens?: number;
  /** Membership: how long one purchase lasts, in days. */
  days?: number;
  /** Cosmetics: what it unlocks. `value` is a Phosphor, a click set or a boot screen id. */
  cosmetic?: { type: CosmeticType; value: string };
  /** Sold on phones and the web build only (the Steam and itch builds sell no consumables). */
  mobileWebOnly?: boolean;
}

export const DISKS: Product[] = [
  { id: 'disk01', kind: 'disk', label: 'DISK 1', title: BRAND.game, contents: 'Chapters 1-10',
    blurb: 'The cell, the corridor, the yard. Where it all starts.', price: 'FREE', status: 'free' },
  { id: 'disk02', kind: 'disk', label: 'DISK 2', title: 'THE SEWERS', contents: 'Chapters 11-20',
    blurb: 'Under the prison runs a maze of brick tunnels, and something down there keeps the lights on.', price: '£2.99', status: 'sale' },
  { id: 'disk03', kind: 'disk', label: 'DISK 3', title: 'THE CITY', contents: 'Chapters 21-30',
    blurb: 'Out in the open with no money, no name and a face on every TV.', price: '£2.99', status: 'sale' },
  { id: 'disk04', kind: 'disk', label: 'DISK 4', title: 'NIGHT TRAIN', contents: 'Chapters 31-40',
    blurb: 'Eight carriages, one ticket inspector, and a locked guard van.', price: '£2.99', status: 'soon' },
  { id: 'disk05', kind: 'disk', label: 'DISK 5', title: 'THE BORDER', contents: 'Chapters 41-50',
    blurb: 'Coming soon.', price: '£2.99', status: 'soon' },
];

export const PACKS: Product[] = [
  { id: 'pack01', kind: 'pack', label: `${BRAND.gui} EP1`, title: 'ENTERTAINMENT PACK 1', contents: 'Mines, Patience, Slider',
    blurb: `Three classic time-wasters for ${BRAND.gui} 3.1. Find the mines, deal the cards, slide the tiles.`, price: '£3.99', status: 'sale' },
  { id: 'pack02', kind: 'pack', label: `${BRAND.gui} EP2`, title: 'ENTERTAINMENT PACK 2', contents: 'Snake, Reversi, Pipes',
    blurb: 'Coming soon.', price: '£3.99', status: 'soon' },
];

export const BOX: Product = {
  id: 'boxset', kind: 'box', label: 'BOX SET', title: 'THE BOX SET', contents: 'Every disk and pack out now',
  blurb: `Every story disk and ${BRAND.gui} pack released so far, in one order, for less.`, price: '£9.99', status: 'sale',
};

export const HINT_PACKS: Product[] = [
  { id: 'hints_10', kind: 'tokens', label: '10 TOKENS', title: 'HINT PACK', contents: '10 hint tokens',
    blurb: 'Ten hint tokens. A token pays for the last line of a hint, the one that says exactly what to type. They never run out.', price: '£0.99', status: 'sale', tokens: 10, mobileWebOnly: true },
  { id: 'hints_50', kind: 'tokens', label: '50 TOKENS', title: 'HINT PACK', contents: '50 hint tokens',
    blurb: 'Fifty hint tokens, for less each. They never expire and work on any chapter.', price: '£2.99', status: 'sale', tokens: 50, mobileWebOnly: true },
];

/** LOCKNET membership: every released disk while it lasts, unlimited hints, the Daily archive. */
export const MEMBERSHIPS: Product[] = [
  { id: 'locknet_monthly', kind: 'member', label: 'LOCKNET', title: 'LOCKNET MONTHLY', contents: 'Every disk, unlimited hints, Daily archive',
    blurb: `Join ${BRAND.net}. Every story disk out now (and new ones as they ship), unlimited hints and the whole Daily archive, for 30 days. A member badge on your menu.`, price: '£1.99', status: 'sale', days: 30 },
  { id: 'locknet_yearly', kind: 'member', label: 'LOCKNET', title: 'LOCKNET YEARLY', contents: 'Every disk, unlimited hints, Daily archive',
    blurb: `A year of ${BRAND.net} for the price of seven months. Every released disk, unlimited hints, the Daily archive and a member badge.`, price: '£14.99', status: 'sale', days: 365 },
];

const theme = (id: string, label: string, title: string, blurb: string): Product =>
  ({ id: `theme_${id}`, kind: 'cosmetic', label, title, contents: 'Screen theme', blurb, price: '£0.99', status: 'sale', cosmetic: { type: 'theme', value: id } });

/** Screen themes, the CRT effect, keyboard clicks and boot screens. The green, amber and white screens stay free. */
export const COSMETICS: Product[] = [
  theme('ibmblue', 'IBM BLUE', 'IBM BLUE SCREEN', 'Pale text on deep blue, like a mainframe terminal from the boardroom.'),
  theme('plasma', 'PLASMA', 'PLASMA ORANGE', 'The hot orange glow of a gas-plasma laptop screen.'),
  theme('paper', 'PAPER LCD', 'PAPER-WHITE LCD', 'Dark grey text on a pale, faintly green LCD, like a 1990s palmtop in daylight.'),
  { id: 'fx_crt', kind: 'cosmetic', label: 'CRT GLASS', title: 'CRT CURVE AND BLOOM', contents: 'Screen effect',
    blurb: 'Bulging glass, a stronger glow and a slow flicker. Switch it on or off in Settings.', price: '£0.99', status: 'sale', cosmetic: { type: 'crt', value: 'crt' } },
  { id: 'clicks_modelm', kind: 'cosmetic', label: 'MODEL M', title: 'MODEL M KEYBOARD', contents: 'Keyboard click sound',
    blurb: 'The loud, springy click of a 1987 buckling-spring keyboard.', price: '£0.99', status: 'sale', cosmetic: { type: 'clicks', value: 'modelm' } },
  { id: 'clicks_typewriter', kind: 'cosmetic', label: 'TYPEWRITER', title: 'TYPEWRITER KEYS', contents: 'Keyboard click sound',
    blurb: 'A sharp clack for every key, with a bell on ENTER.', price: '£0.99', status: 'sale', cosmetic: { type: 'clicks', value: 'typewriter' } },
  { id: 'boot_pentium', kind: 'cosmetic', label: 'PENTIUM', title: '1995 BOOT SCREEN', contents: 'Start-up screen',
    blurb: 'Power on a newer, faster PC: a 1995 BIOS banner and a 90MHz processor.', price: '£0.99', status: 'sale', cosmetic: { type: 'boot', value: 'pentium' } },
  { id: 'boot_286', kind: 'cosmetic', label: '286', title: '1988 BOOT SCREEN', contents: 'Start-up screen',
    blurb: 'Power on a 12MHz 286 from 1988, as slow and as proud as it was.', price: '£0.99', status: 'sale', cosmetic: { type: 'boot', value: '286' } },
];

/** Every cosmetic in one order, for less than buying them one by one. */
export const RETRO_PACK: Product = {
  id: 'retro_pack', kind: 'box', label: 'RETRO PACK', title: 'THE RETRO PACK', contents: 'Every theme, effect, keyboard and boot screen',
  blurb: 'All the screen themes, the CRT glass, both keyboard click sets and both boot screens, in one order.', price: '£3.99', status: 'sale',
};

export const SUPPORTER: Product = {
  id: 'supporter', kind: 'supporter', label: 'SUPPORTER', title: 'SUPPORTER PACK', contents: 'Badge and your name in the credits',
  blurb: `Back ${BRAND.game} directly. A supporter badge on your menu and your name in the credits. Nothing in the game changes.`, price: '£4.99', status: 'sale',
};

/** Everything that can be bought (the free disk is not in this list). */
export const ALL_PRODUCTS: Product[] = [...DISKS, ...PACKS, BOX, ...HINT_PACKS, ...MEMBERSHIPS, ...COSMETICS, RETRO_PACK, SUPPORTER];
export const productById = (id: string): Product | undefined => ALL_PRODUCTS.find((p) => p.id === id);

/** What one purchase of `p` adds to `owned`. The Box Set holds the disks and packs, the Retro Pack the cosmetics. */
export function grantedIds(p: Product): string[] {
  if (p.kind === 'tokens' || p.kind === 'member') return []; // tokens are counted; membership has an end date
  if (p.id === BOX.id) return [p.id, ...[...DISKS, ...PACKS].filter((x) => x.status === 'sale').map((x) => x.id)];
  if (p.id === RETRO_PACK.id) return [p.id, ...COSMETICS.map((x) => x.id)];
  return [p.id];
}

/** Does the player have it? A wrapper over the entitlements, so LOCKNET membership counts too. */
export const owns = (p: Profile, id: string) => ownsProduct(p, id);

/** Which disk a chapter is on. */
export const diskOf = (chapter: number) => Math.ceil(chapter / 10);

/** A 3.5" floppy with a handwritten label. */
export function floppy(label: string, title: string): string[] {
  const l = (t: string) => t.slice(0, 11).padEnd(11);
  return [
    '┌─┬───────────┬─┐',
    '│ │     ▐█▌   │ │',
    '│ └───────────┘ │',
    '│ ┌───────────┐ │',
    `│ │${l(label)}│ │`,
    `│ │${l(title)}│ │`,
    '└─┴───────────┴─┘',
  ];
}
