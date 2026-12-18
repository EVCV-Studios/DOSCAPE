// The cosmetic part of SETTINGS: screen colour (free and premium), CRT glass,
// keyboard clicks and boot screen. A cosmetic you do not own shows as [LOCKED]
// and ENTER on it opens its page in the Mail order catalog.

import type { Item, Page } from './menu';
import type { App } from './pages';
import { productPage } from './storePages';
import { productById } from '../store';
import { ALL_PHOSPHORS, effectiveBootScreen, effectiveClicks, effectiveCrt, effectivePhosphor, hasCosmetic, hasTheme } from '../entitlements';
import type { Phosphor } from '../profile';

const NAMES: Record<Phosphor, string> = {
  green: 'GREEN', amber: 'AMBER', white: 'WHITE', ibmblue: 'MAINFRAME BLUE', plasma: 'PLASMA ORANGE', paper: 'PAPER-WHITE LCD',
};
export const themeName = (t: Phosphor) => NAMES[t];

const LOCKED = '[LOCKED]';
const price = (id: string) => productById(id)?.price ?? '';
const shop = (app: App, id: string) => { const p = productById(id); if (p) app.menu.open(productPage(app, p)); };

/** Every screen colour in one list. Locked ones open the shop. */
export function screenPage(app: App, changed: () => void): Page {
  return {
    title: 'SCREEN COLOUR',
    body: () => ['Pick the colour of your monitor.', 'A locked colour opens the Mail order page for it.'],
    items: () => [
      ...ALL_PHOSPHORS.map((t): Item => ({
        label: NAMES[t],
        value: () => (!hasTheme(app.profile, t) ? LOCKED : effectivePhosphor(app.profile) === t ? 'IN USE' : ''),
        info: () => (hasTheme(app.profile, t) ? 'ENTER to use this screen.' : `Premium screen, ${price(`theme_${t}`)}. ENTER opens the shop.`),
        act: () => {
          if (hasTheme(app.profile, t)) { app.profile.settings.phosphor = t; changed(); } else shop(app, `theme_${t}`);
        },
      })),
      { label: 'Back', act: () => app.menu.back() },
    ],
  };
}

/** The items SETTINGS adds under Phosphor: CRT glass, key clicks and boot screen. */
export function cosmeticItems(app: App, changed: () => void): Item[] {
  const st = () => app.profile.settings;

  /** Left/right through "default" and the click sets / boot screens the player owns. */
  const choices = (prefix: string, all: string[]) => ['default', ...all.filter((v) => hasCosmetic(app.profile, `${prefix}_${v}`))];
  const cycleIn = (list: string[], cur: string, d: number) => list[(Math.max(0, list.indexOf(cur)) + d + list.length) % list.length];
  const label = (v: string) => (v === 'default' ? 'STANDARD' : v === 'modelm' ? 'SPRING KEYS' : v === 'typewriter' ? 'TYPEWRITER' : v === 'pentium' ? '1995' : v === '286' ? '1988' : v.toUpperCase());

  return [
    {
      label: 'CRT glass',
      value: () => (!hasCosmetic(app.profile, 'fx_crt') ? LOCKED : effectiveCrt(app.profile) ? 'ON ' : 'OFF'),
      info: () => (hasCosmetic(app.profile, 'fx_crt') ? 'Curved glass, bloom and a slow flicker.' : `Curved glass, bloom and flicker. ${price('fx_crt')}. ENTER opens the shop.`),
      act: () => { if (hasCosmetic(app.profile, 'fx_crt')) { st().crt = !st().crt; changed(); } else shop(app, 'fx_crt'); },
      cycle: () => { if (hasCosmetic(app.profile, 'fx_crt')) { st().crt = !st().crt; changed(); } },
    },
    {
      label: 'Key clicks',
      value: () => label(effectiveClicks(app.profile)),
      info: () => (choices('clicks', ['modelm', 'typewriter']).length > 1 ? 'The sound of the keyboard. ENTER or arrows to change.' : `Spring-key and Typewriter click sets, ${price('clicks_modelm')} each. ENTER opens the shop.`),
      act: () => {
        const list = choices('clicks', ['modelm', 'typewriter']);
        if (list.length > 1) { st().clicks = cycleIn(list, effectiveClicks(app.profile), 1); changed(); } else shop(app, 'clicks_modelm');
      },
      cycle: (d) => { const list = choices('clicks', ['modelm', 'typewriter']); st().clicks = cycleIn(list, effectiveClicks(app.profile), d); changed(); },
    },
    {
      label: 'Boot screen',
      value: () => label(effectiveBootScreen(app.profile)),
      info: () => (choices('boot', ['pentium', '286']).length > 1 ? 'Which PC powers on. Shown next time you start the machine.' : `A 1995 or a 1988 PC, ${price('boot_pentium')} each. ENTER opens the shop.`),
      act: () => {
        const list = choices('boot', ['pentium', '286']);
        if (list.length > 1) { st().bootScreen = cycleIn(list, effectiveBootScreen(app.profile), 1); changed(); } else shop(app, 'boot_pentium');
      },
      cycle: (d) => { const list = choices('boot', ['pentium', '286']); st().bootScreen = cycleIn(list, effectiveBootScreen(app.profile), d); changed(); },
    },
  ];
}
