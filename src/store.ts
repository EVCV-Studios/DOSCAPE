// The Lock Systems mail-order catalog: story disks (10 chapters each) and
// PANES game packs. PREVIEW: nothing here takes payment yet. On a phone the
// App Store / Google Play payment sheet will open where the preview box is.
// UK prices incl. VAT: disk £2.99, PANES pack £3.99, Box Set £9.99. On release the
// shown price comes from the store (Apple, Google, Stripe), in the buyer's currency.

import type { Profile } from './profile';
import { BRAND } from './brand';

export type Status = 'free' | 'sale' | 'soon';

export interface Product {
  id: string;
  kind: 'disk' | 'pack' | 'box';
  /** Short label for the floppy, max 11 characters. */
  label: string;
  title: string;
  /** What's on it, one line. */
  contents: string;
  blurb: string;
  price: string;
  status: Status;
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

export const owns = (p: Profile, id: string) => id === 'disk01' || p.owned.includes(id);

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
