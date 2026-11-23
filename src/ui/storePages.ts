// LOCK SYSTEMS MAIL ORDER: the in-game shop, drawn as a 90s mail-order
// catalog. PREVIEW ONLY: ordering shows where the App Store / Google Play
// payment sheet will open. Nothing is charged.

import type { Page, Item } from './menu';
import { message, type App } from './pages';
import { DISKS, PACKS, BOX, owns, floppy, type Product } from '../store';
import { BRAND as B } from '../brand';

const back = (app: App): Item => ({ label: 'Back', act: () => app.menu.back(), info: () => 'Return to the previous menu.' });

/** Test builds only: lets you see the "bought" state without paying. */
const TEST = import.meta.env.DEV;

const priceOf = (app: App, p: Product) =>
  owns(app.profile, p.id) ? 'OWNED' : p.status === 'soon' ? 'SOON' : p.price;

function productItem(app: App, p: Product): Item {
  return {
    label: p.kind === 'disk' ? `${p.label.padEnd(7)}${p.title}` : p.title,
    value: () => priceOf(app, p),
    info: () => `${p.contents}. ${p.status === 'soon' ? 'In production.' : ''}`.trim(),
    act: () => app.menu.open(productPage(app, p)),
  };
}

export function storePage(app: App): Page {
  return {
    title: `${B.company.toUpperCase()} MAIL ORDER`,
    body: () => [
      `Thank you for playing ${B.game}!`,
      '',
      'The story goes on across many disks, ten chapters on each. Order the next disk and it arrives in your drive at once.',
    ],
    items: () => [
      { label: 'Story disks', value: () => `${DISKS.filter((d) => owns(app.profile, d.id)).length}/${DISKS.length}`, info: () => 'New chapters, ten per disk.', act: () => app.menu.open(disksPage(app)) },
      { label: `${B.gui} games`, value: () => `${PACKS.filter((d) => owns(app.profile, d.id)).length}/${PACKS.length}`, info: () => `Extra programs for the ${B.gui} 3.1 desktop. You have to find ${B.gui} first.`, act: () => app.menu.open(packsPage(app)) },
      { label: 'The Box Set', value: () => priceOf(app, BOX), info: () => BOX.blurb, act: () => app.menu.open(productPage(app, BOX)) },
      {
        label: 'Restore purchases',
        info: () => 'Already bought something on another phone? Get it back here.',
        act: () => app.menu.open(message(app, 'RESTORE', [
          'Checking with the store...', '',
          'PREVIEW: on a phone this asks the App Store or Google Play for everything bought on your account, and unlocks it again.',
        ])),
      },
      back(app),
    ],
  };
}

function disksPage(app: App): Page {
  return {
    title: 'STORY DISKS',
    body: () => ['Each disk holds ten chapters. Disk 1 is free.'],
    items: () => [...DISKS.map((d) => productItem(app, d)), back(app)],
  };
}

export function packsPage(app: App): Page {
  return {
    title: `${B.gui} GAMES`,
    body: () => [`Programs for the ${B.gui} 3.1 desktop.`, 'They appear on the Program Shelf.'],
    items: () => [...PACKS.map((d) => productItem(app, d)), back(app)],
  };
}

/** One product: the floppy, what's on it, and ORDER. */
export function productPage(app: App, p: Product): Page {
  return {
    title: p.title,
    body: () => [
      ...floppy(p.label, p.kind === 'disk' ? p.title : p.kind === 'pack' ? 'GAME PACK' : 'ALL DISKS'),
      '',
      p.contents.toUpperCase(),
      '',
      p.blurb,
    ],
    items: () => {
      if (owns(app.profile, p.id)) return [{ label: 'Already in your collection', disabled: () => true }, back(app)];
      if (p.status === 'soon') return [{ label: 'Not out yet', value: () => 'SOON', disabled: () => true }, back(app)];
      return [
        { label: 'Order', value: () => p.price, info: () => 'Opens the store to pay.', act: () => app.menu.open(orderPage(app, p)) },
        back(app),
      ];
    },
  };
}

function orderPage(app: App, p: Product): Page {
  return {
    title: 'ORDER FORM',
    body: () => [
      `SHIP TO .... ${app.profile.name}`,
      `ITEM ....... ${p.label} ${p.kind === 'box' ? '' : p.title}`.trimEnd(),
      `TOTAL ...... ${p.price}`,
      '',
      'PREVIEW: in the finished app the App Store or Google Play payment sheet opens here. No money is taken in this build.',
    ],
    items: () => [
      { label: 'Cancel', act: () => app.menu.back() },
      ...(TEST ? [{
        label: 'Pretend it arrived (test)',
        info: () => 'Test builds only: marks this as bought so you can see it unlocked.',
        act: () => {
          const ids = p.kind === 'box' ? [...DISKS, ...PACKS].filter((x) => x.status === 'sale').map((x) => x.id) : [p.id];
          for (const id of [...ids, p.id]) if (!app.profile.owned.includes(id)) app.profile.owned.push(id);
          app.saveProfile();
          app.menu.open(message(app, 'DELIVERED', [`${p.title} is now in your collection.`], () => app.menu.back()), true);
        },
      } satisfies Item] : []),
    ],
  };
}

/** Shown when you reach the end of the last disk you own. */
export function insertDiskPage(app: App, next: number): Page {
  const d = DISKS[next - 1];
  return {
    title: 'DRIVE A:',
    body: () => [
      `End of Disk ${next - 1}.`,
      '',
      `Please insert DISK ${next} in drive A:`,
      '',
      'Not ready reading drive A',
      'Abort, Retry, Order?',
    ],
    items: () => [
      ...(d ? [{ label: `Order DISK ${next}`, value: () => priceOf(app, d), info: () => d.contents, act: () => app.menu.open(productPage(app, d), true) }] : []),
      { label: 'Retry', info: () => 'Check the drive again.', act: () => app.menu.open(message(app, 'DRIVE A:', ['Not ready reading drive A', '', 'There is still no disk in the drive.'])) },
      { label: 'Abort', info: () => 'Back to the main menu.', act: () => app.menu.back() },
    ],
  };
}
