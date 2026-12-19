// LOCK SYSTEMS MAIL ORDER: the in-game shop, drawn as a 90s mail-order
// catalog. The shop only ever talks to app.billing (src/billing.ts), chosen by
// channel: App Store / Google Play, Stripe, or none (Steam, itch.io); dev builds
// use the free PREVIEW billing. See docs/BILLING.md.

import type { Page, Item } from './menu';
import { message, type App } from './pages';
import {
  DISKS, PACKS, BOX, HINT_PACKS, MEMBERSHIPS, COSMETICS, RETRO_PACK, SUPPORTER, productById, owns, floppy, type Product,
} from '../store';
import {
  FREE_DAILY_TOKENS, isMember, isSupporter, memberDaysLeft, memberStatus, tokenBalance, untilRefill,
} from '../entitlements';
import { CHANNEL, buy, displayPrice, restorePurchases, sellsHere, type PurchaseResult } from '../billing';
import { storefrontName } from '../billing/none';
import type { Profile } from '../profile';
import { BRAND as B } from '../brand';
import { SHOP_NUMBER } from '../engine/mail';
import { ownsChapterDisk, CHAPTERS_PER_DISK } from '../diskgate';
import { getChapter } from '../engine/chapters';
import { legalItems } from './legalLinks';

const back = (app: App): Item => ({ label: 'Back', act: () => app.menu.back(), info: () => 'Return to the previous menu.' });

/** What a product's price column says: OWNED, SOON, or the price. Hint packs and LOCKNET are never "owned". */
const priceOf = (app: App, p: Product) => {
  if (p.kind !== 'tokens' && p.kind !== 'member' && owns(app.profile, p.id)) return 'OWNED';
  return p.status === 'soon' ? 'SOON' : displayPrice(p);
};

const when = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** "3 free + 10 bought", or "unlimited" for a member. */
export function tokenText(p: Profile, now = Date.now()): string {
  const b = tokenBalance(p, now);
  return b.unlimited ? 'unlimited (LOCKNET)' : `${b.free} free + ${b.paid} bought`;
}

/** The lines under "Logged in as ..." on the main menu: member and supporter badges, and the hint tokens. */
export function badgeLines(p: Profile, now = Date.now()): string[] {
  const badges: string[] = [];
  if (isMember(p, now)) badges.push(`[${B.net} MEMBER]`);
  if (isSupporter(p)) badges.push('[SUPPORTER]');
  const lines: string[] = [];
  if (badges.length) lines.push(badges.join(' '));
  if (memberStatus(p, now) === 'expired') lines.push(`Your ${B.net} membership has ended. Renew it in Mail order.`);
  lines.push(`Hint tokens: ${tokenText(p, now)}`);
  return lines;
}

function productItem(app: App, p: Product): Item {
  return {
    label: p.kind === 'disk' ? `${p.label.padEnd(7)}${p.title}` : p.title,
    value: () => priceOf(app, p),
    info: () => `${p.contents}. ${p.status === 'soon' ? 'In production.' : ''}`.trim(),
    act: () => app.menu.open(productPage(app, p)),
  };
}

/** The shop's front page. `onLeave`: where Back goes when it was not opened from a menu (the modem hangs up and returns to DOS). */
export function storePage(app: App, onLeave?: () => void): Page {
  const n = (list: Product[]) => list.filter((d) => owns(app.profile, d.id)).length;
  return {
    title: `${B.company.toUpperCase()} MAIL ORDER`,
    back: onLeave,
    body: () => [
      `Thank you for playing ${B.game}!`,
      '',
      'The story goes on across many disks, ten chapters on each. Order the next disk and it arrives in your drive at once.',
      ...(isMember(app.profile) ? ['', `${B.net} member: every disk out now is already yours.`] : []),
      '',
      `Order by modem, day or night: ATDT ${SHOP_NUMBER}`,
    ],
    items: () => [
      { label: 'Story disks', value: () => `${n(DISKS)}/${DISKS.length}`, info: () => 'New chapters, ten per disk.', act: () => app.menu.open(disksPage(app)) },
      { label: `${B.gui} games`, value: () => `${n(PACKS)}/${PACKS.length}`, info: () => `Extra programs for the ${B.gui} 3.1 desktop. You have to find ${B.gui} first.`, act: () => app.menu.open(packsPage(app)) },
      { label: 'The Box Set', value: () => priceOf(app, BOX), info: () => BOX.blurb, act: () => app.menu.open(productPage(app, BOX)) },
      { label: `${B.net} membership`, value: () => (isMember(app.profile) ? 'MEMBER' : displayPrice(MEMBERSHIPS[0]) + '/mo'), info: () => 'Every disk, unlimited hints and the Daily archive.', act: () => app.menu.open(membershipPage(app)) },
      { label: 'Hint tokens', value: () => (isMember(app.profile) ? 'UNLIMITED' : String(tokenBalance(app.profile).free + tokenBalance(app.profile).paid)), info: () => 'Hints are free. The last line of each costs a token.', act: () => app.menu.open(tokensPage(app)) },
      { label: 'Screens and sounds', value: () => `${n(COSMETICS)}/${COSMETICS.length}`, info: () => 'Screen themes, CRT glass, keyboard clicks and boot screens.', act: () => app.menu.open(cosmeticsPage(app)) },
      { label: 'Supporter pack', value: () => priceOf(app, SUPPORTER), info: () => SUPPORTER.contents + '.', act: () => app.menu.open(productPage(app, SUPPORTER)) },
      {
        label: 'Restore purchases',
        info: () => 'Already bought something on another phone? Get it back here. Hint tokens you already received cannot be restored.',
        act: () => { void restore(app); },
      },
      back(app),
    ],
  };
}

/** RESTORE PURCHASES: ask billing what this account owns and put it back. */
async function restore(app: App) {
  let added: string[];
  try {
    added = await restorePurchases(app.billing, app.profile);
  } catch (e) {
    app.menu.open(message(app, 'RESTORE FAILED', [e instanceof Error && e.message ? e.message.toUpperCase() : 'THE STORE COULD NOT BE REACHED.', '', 'Nothing was changed. Try again in a moment.']));
    return;
  }
  if (added.length) { app.saveProfile(); app.applySettings(); }
  // Hint packs the account paid for and never received are delivered once; tokens already delivered are never restored.
  let got = { tokens: 0, packs: 0, later: false };
  try { got = await app.collectTokens(); } catch { /* the restore itself worked; the account's page can try again */ }
  const names = added.map((id) => productById(id)?.title ?? id);
  app.menu.open(message(app, 'RESTORE PURCHASES', [
    'Checking with the store...', '',
    added.length ? `Restored ${added.length} item${added.length === 1 ? '' : 's'}:` : 'Everything you have bought is already here.',
    ...names.map((t) => `  ${t}`),
    ...(got.tokens ? ['', `${got.tokens} hint tokens you paid for have arrived.`] : []),
    ...(got.later ? ['', 'Some hint tokens could not be collected yet. Try again in a moment.'] : []),
    '',
    app.billing.kind === 'preview' ? 'PREVIEW: on a phone this asks the App Store or Google Play for everything bought on your account.'
    : app.billing.kind === 'native' ? 'Checked with the App Store or Google Play, and with LOCKNET.'
    : app.billing.kind === 'stripe' ? 'On the web, sign in to LOCKNET to get back what you bought on any device.'
    : 'Disks and packs bought on the store page are picked up automatically.',
  ]));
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

// ── Hint tokens ─────────────────────────────────────────────────────────
export function tokensPage(app: App): Page {
  return {
    title: 'HINT TOKENS',
    body: () => [
      'Hints are free. The last line of each hint, the one that says exactly what to type, costs 1 token.',
      '',
      `You get ${FREE_DAILY_TOKENS} free tokens every day (UTC), and bought tokens never run out.`,
      '',
      `YOU HAVE ..... ${tokenText(app.profile)}`,
      ...(isMember(app.profile) ? [] : [`NEXT FREE .... in ${untilRefill(Date.now())}`]),
    ],
    items: () => [
      ...HINT_PACKS.filter((p) => sellsHere(p)).map((p): Item => ({
        label: `${p.tokens} tokens`, value: () => displayPrice(p),
        info: () => 'Mobile and web only. Tokens never expire.',
        act: () => app.menu.open(productPage(app, p)),
      })),
      { label: `Or join ${B.net}`, info: () => 'Unlimited hints, every disk and the Daily archive.', act: () => app.menu.open(membershipPage(app)) },
      back(app),
    ],
  };
}

// ── LOCKNET membership ──────────────────────────────────────────────────
export function membershipPage(app: App): Page {
  return {
    title: `${B.net} MEMBERSHIP`,
    body: () => {
      const p = app.profile;
      const st = memberStatus(p);
      return [
        'MEMBERS GET',
        '  Every story disk that is out, and new ones as they arrive',
        '  Unlimited hints, no tokens',
        '  The Daily archive',
        '  A member badge on your menu',
        '',
        st === 'active' ? `STATUS: MEMBER until ${when(p.member!.until)} (${memberDaysLeft(p)} days).` : st === 'expired' ? `STATUS: ENDED on ${when(p.member!.until)}.` : 'STATUS: not a member.',
        ...(st === 'active' ? [app.billing.kind === 'stripe' ? 'To cancel or change it, open a plan and choose MANAGE MEMBERSHIP.' : 'Order again to add more time.'] : []),
        '',
        'Disks you buy outright stay yours when a membership ends.',
        'Memberships renew automatically until you cancel them.',
      ];
    },
    items: () => [
      ...MEMBERSHIPS.map((m): Item => ({
        label: m.title.replace(`${B.net} `, ''), value: () => displayPrice(m) + (m.days === 365 ? '/yr' : '/mo'),
        info: () => m.blurb, act: () => app.menu.open(productPage(app, m)),
      })),
      ...legalItems(),
      back(app),
    ],
  };
}

// ── Screens and sounds ──────────────────────────────────────────────────
export function cosmeticsPage(app: App): Page {
  return {
    title: 'SCREENS AND SOUNDS',
    body: () => ['Change how the machine looks and sounds. Green, amber and white screens are free. Pick what you own in SETTINGS.'],
    items: () => [
      ...COSMETICS.map((c) => productItem(app, c)),
      { label: RETRO_PACK.title, value: () => priceOf(app, RETRO_PACK), info: () => RETRO_PACK.blurb, act: () => app.menu.open(productPage(app, RETRO_PACK)) } satisfies Item,
      back(app),
    ],
  };
}

const sub = (p: Product): string =>
  p.kind === 'disk' ? p.title : p.kind === 'pack' ? 'GAME PACK' : p.id === BOX.id ? 'ALL DISKS'
  : p.kind === 'tokens' ? 'HINTS' : p.kind === 'member' ? 'MEMBER' : p.kind === 'supporter' ? 'THANK YOU' : p.id === RETRO_PACK.id ? 'ALL EXTRAS' : 'EXTRA';

/** One product: the floppy, what's on it, and ORDER. */
export function productPage(app: App, p: Product): Page {
  return {
    title: p.title,
    body: () => [
      ...floppy(p.label, sub(p)),
      '',
      p.contents.toUpperCase(),
      '',
      p.blurb,
      ...(p.mobileWebOnly ? ['', 'Mobile and web only.'] : []),
      ...(p.kind === 'tokens' ? ['', `You have: ${tokenText(app.profile)}`] : []),
      ...(p.kind === 'member' && isMember(app.profile) ? ['', `You are a member until ${when(app.profile.member!.until)}.`] : []),
      ...(p.kind === 'member' ? ['', `${displayPrice(p)} ${p.days === 365 ? 'a year' : 'a month'}. Renews automatically until you cancel it.`] : []),
    ],
    items: () => {
      if (p.kind !== 'tokens' && p.kind !== 'member' && owns(app.profile, p.id)) return [{ label: 'Already in your collection', disabled: () => true }, back(app)];
      if (p.status === 'soon') return [{ label: 'Not out yet', value: () => 'SOON', disabled: () => true }, back(app)];
      if (app.billing.kind === 'none') return [{ label: `Buy on the ${storefrontName(CHANNEL === 'itch' ? 'itch' : 'steam')} page`, disabled: () => true }, back(app)];
      // On the web a running membership is managed at Stripe: "Add more time" would start a second subscription and bill twice.
      if (p.kind === 'member' && isMember(app.profile) && app.billing.kind === 'stripe' && app.billing.manage) {
        return [{ label: 'Manage membership', info: () => 'Opens a secure Stripe page to cancel it, change your card or see invoices.', act: () => { void manageMembership(app); } }, back(app)];
      }
      return [
        { label: p.kind === 'member' && isMember(app.profile) ? 'Add more time' : 'Order', value: () => displayPrice(p), info: () => (app.billing.kind === 'stripe' ? 'Opens a secure card page.' : 'Opens the store to pay.'), act: () => app.menu.open(orderPage(app, p)) },
        ...(p.kind === 'member' ? legalItems() : []),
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
      `ITEM ....... ${p.kind === 'disk' || p.kind === 'pack' ? `${p.label} ${p.title}` : p.title}`,
      `TOTAL ...... ${displayPrice(p)}${p.kind === 'member' ? (p.days === 365 ? ' a year' : ' a month') : ''}`,
      ...(p.kind === 'member' ? ['', app.billing.kind === 'stripe' ? 'Memberships renew until you cancel them. Use MANAGE MEMBERSHIP any time.' : 'Memberships renew until you cancel them in your store account.'] : []),
      '',
      app.billing.kind === 'preview' ? 'PREVIEW: in the finished app the App Store, Google Play or card payment sheet opens here. No money is taken in this build.'
      : app.billing.kind === 'stripe' ? 'You will be taken to a secure card payment page, then brought back here.'
      : 'The payment sheet from your store opens next.',
    ],
    items: () => [
      { label: 'Cancel', act: () => app.menu.back() },
      app.billing.kind === 'preview'
        ? {
          label: 'Pay (PREVIEW, free)',
          info: () => 'Preview builds only: pretends the payment went through, so you can see it unlocked.',
          act: () => { void pay(app, p); },
        } satisfies Item
        : { label: 'Pay now', value: () => displayPrice(p), info: () => 'Opens the payment screen.', act: () => { void pay(app, p); } } satisfies Item,
      ...(p.kind === 'member' ? legalItems() : []),
    ],
  };
}

/** Send the member to the payment provider's page for their web membership. */
async function manageMembership(app: App) {
  const res = await app.billing.manage?.();
  if (!res) return;
  app.menu.open(res.ok
    ? message(app, 'TO THE TILL', ['Taking you to the secure membership page...'])
    : message(app, 'NOT OPENED', [res.message, '', 'Nothing was changed.']), true);
}

/** Send the order to billing; if the store says yes, the profile records it. */
/** The DOS-style words for an order that did not go through. */
export function failureText(res: Extract<PurchaseResult, { ok: false }>): { title: string; lines: string[] } {
  const why = res.message ?? '';
  switch (res.reason) {
    case 'cancelled': return { title: 'NOT ORDERED', lines: ['The payment was cancelled. Nothing was charged.'] };
    case 'pending': return { title: 'ORDER PENDING', lines: ['Your payment is waiting for approval (Ask to Buy or a slow payment).', 'Nothing is lost: it arrives on its own once it goes through.'] };
    case 'redirecting': return { title: 'TO THE TILL', lines: ['Taking you to the secure payment page...'] };
    case 'rejected': return { title: 'NOT ORDERED', lines: [`THE ORDER COULD NOT BE VERIFIED: ${why.toUpperCase()}`, '', 'If you were charged, use RESTORE PURCHASES or contact support.'] };
    case 'unavailable': return { title: 'NOT ORDERED', lines: [why || 'This cannot be ordered right now.', 'Nothing was charged.'] };
    default: return { title: 'NOT ORDERED', lines: [why ? why.toUpperCase() : 'The store could not take the order.', 'Nothing was charged.'] };
  }
}

async function pay(app: App, p: Product) {
  const res = await buy(app.billing, app.profile, p.id, Date.now(), () => { app.saveProfile(); app.applySettings(); });
  if (!res.ok) {
    const f = failureText(res);
    app.menu.open(message(app, f.title, f.lines), true);
    return;
  }
  const lines = [
    p.kind === 'tokens' ? `${p.tokens} hint tokens added. You have ${tokenText(app.profile)}.`
    : p.kind === 'member' ? `Welcome to ${B.net}. Member until ${when(app.profile.member!.until)}.`
    : `${p.title} is now in your collection.`,
  ];
  // Back out past the product page too, so the player lands back on the shelf they came from.
  app.menu.open(message(app, 'DELIVERED', lines, () => app.menu.back()), true);
}

/**
 * Shown when you reach the end of the last disk you own, or (with `chapter`) when you try to start a
 * chapter whose disk you do not have (not bought, or a membership that has run out).
 * `again` is what was refused (start, resume, continue, the weekly challenge): Retry runs it once the disk is owned.
 */
export function insertDiskPage(app: App, next: number, chapter?: number, again?: () => void): Page {
  const d = DISKS[next - 1];
  // Only offer a disk whose chapters this build has: one that is not out yet (or whose first chapter is not
  // installed) cannot be ordered here, so the page says it is coming instead of selling an empty disk.
  const orderable = !!d && d.status !== 'soon' && !!getChapter((next - 1) * CHAPTERS_PER_DISK + 1);
  const retry = () => {
    if (chapter && ownsChapterDisk(app.profile, chapter)) {
      // The disk arrived while this page was open (a purchase, a restore, an account sync): do again
      // exactly what was refused, so a saved run is resumed, not replaced.
      if (again) again();
      else app.startChapter(chapter);
      return;
    }
    app.menu.open(message(app, 'DRIVE A:', ['Not ready reading drive A', '', 'There is still no disk in the drive.']));
  };
  return {
    title: 'DRIVE A:',
    body: () => [
      chapter ? `Chapter ${chapter} is on Disk ${next}.` : `End of Disk ${next - 1}.`,
      '',
      ...(orderable
        ? [`Please insert DISK ${next} in drive A:`, '', 'Not ready reading drive A', 'Abort, Retry, Order?']
        : [`DISK ${next} is not out yet. More chapters are coming.`]),
    ],
    items: () => [
      ...(orderable ? [{ label: `Order DISK ${next}`, value: () => priceOf(app, d), info: () => d.contents, act: () => app.menu.open(productPage(app, d), true) }] : []),
      ...(orderable || chapter ? [{ label: 'Retry', info: () => 'Check the drive again.', act: retry }] : []),
      { label: 'Abort', info: () => 'Back to the main menu.', act: () => app.menu.back() },
    ],
  };
}
