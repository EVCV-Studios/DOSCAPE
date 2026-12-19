// App Store Connect wants one review screenshot per in-app purchase (App Store Connect -> the app ->
// Monetization -> In-App Purchases -> the product -> Review Information -> Screenshot; for a subscription,
// Subscriptions -> the subscription -> Review Information). This takes them from the real game:
// the product's own page in LOCK SYSTEMS MAIL ORDER, with its name, what it gives and the Order button.
//
// Adapted from TardiGeddon's scripts/iap-review-shots.ts. Same idea: drive the real shop in a browser at an
// App Store screenshot size. Unlike TardiGeddon there is no server to fake: DOSCAPE's shop is a DOS menu
// and the dev build uses its free PREVIEW billing, so nothing is bought and nothing is sent anywhere.
//
//   npm run store:iap-shots
//
// Needs Playwright, which is NOT a dependency of this repo (nothing is installed for you):
//   npm i --no-save playwright && npx playwright install chromium
// or point PLAYWRIGHT_MODULE at an existing install, e.g.
//   PLAYWRIGHT_MODULE=C:/Users/you/TardiGeddon/node_modules/playwright npm run store:iap-shots
//
// Settings (environment variables, all optional):
//   GAME_URL           use a server that is already running (default: this script starts `vite` on port 4173
//                      and stops it when done). Must be a dev or preview-billing build, never a release.
//   IAP_SHOT_DEVICE    phone (default, iPhone 6.3": 1206x2622) or ipad (iPad 13": 2064x2752)
//   PW_CHROMIUM_PATH   path to a Chromium/Chrome executable, if Playwright's own is not installed
//
// Output: art/store/iap-review/<product id>.png (git-ignored). The product ids come from the Products table
// in docs/BILLING.md: every id there must have a route below, or the script stops and says which.
// Products that are still "SOON" in the game (no purchase page yet) are listed and skipped: add them when
// they go on sale, as docs/LAUNCH-CHECKLIST.md says.

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'art', 'store', 'iap-review');
const SHOP_NUMBER = '555-0150'; // src/engine/mail.ts: the shop's modem number, printed on screen in the game

// Where each product is in the shop: the menu lines to pick, front page first (regular expressions on the
// line's text). `soon: true` = the game has no order page for it yet.
const ROUTES = {
  disk02: [/Story disks/, /DISK 2/],
  disk03: { soon: true },
  disk04: { soon: true },
  disk05: { soon: true },
  pack01: [/PANES games/, /ENTERTAINMENT PACK 1/],
  pack02: { soon: true },
  boxset: [/The Box Set/],
  hints_10: [/Hint tokens/, /10 tokens/],
  hints_50: [/Hint tokens/, /50 tokens/],
  locknet_monthly: [/LOCKNET membership/, /MONTHLY/],
  locknet_yearly: [/LOCKNET membership/, /YEARLY/],
  theme_mainframe: [/Screens and sounds/, /MAINFRAME/],
  theme_plasma: [/Screens and sounds/, /PLASMA/],
  theme_paper: [/Screens and sounds/, /PAPER-WHITE/],
  fx_crt: [/Screens and sounds/, /CRT CURVE/],
  clicks_spring: [/Screens and sounds/, /BUCKLING-SPRING/],
  clicks_typewriter: [/Screens and sounds/, /TYPEWRITER KEYS/],
  boot_1995: [/Screens and sounds/, /1995 BOOT/],
  boot_286: [/Screens and sounds/, /1988 BOOT/],
  retro_pack: [/Screens and sounds/, /THE RETRO PACK/],
  supporter: [/Supporter pack/],
};

const DEVICES = {
  phone: { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3 }, // 1206x2622, iPhone 6.3"
  ipad: { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2 }, // 2064x2752, iPad 13" portrait
};

/** Product ids in the Products table of docs/BILLING.md, in order. */
function productIds() {
  const md = readFileSync(join(root, 'docs', 'BILLING.md'), 'utf8');
  const start = md.indexOf('\n## Products');
  const end = md.indexOf('\n## ', start + 5);
  if (start < 0) throw new Error('docs/BILLING.md has no "## Products" section');
  const ids = [];
  for (const line of md.slice(start, end < 0 ? undefined : end).split('\n')) {
    const cell = /^\|([^|]+)\|/.exec(line)?.[1];
    if (!cell || !cell.includes('`')) continue;
    for (const m of cell.matchAll(/`([a-z0-9_]+)`/g)) ids.push(m[1]);
  }
  return ids;
}

async function loadPlaywright() {
  const custom = process.env.PLAYWRIGHT_MODULE;
  try {
    if (custom) return createRequire(join(resolve(custom), 'package.json'))('.');
    return await import('playwright');
  } catch (e) {
    console.error('Playwright is not available (' + (e instanceof Error ? e.message.split('\n')[0] : e) + ').');
    console.error('Install it for this run only:  npm i --no-save playwright && npx playwright install chromium');
    console.error('or set PLAYWRIGHT_MODULE to an existing install (a folder that contains playwright\'s package.json).');
    process.exit(2);
  }
}

async function isUp(url) {
  try { return (await fetch(url)).ok; } catch { return false; }
}

/** Start `vite` ourselves unless GAME_URL was given. Returns the address and a function that stops it. */
async function gameServer() {
  if (process.env.GAME_URL) return { url: process.env.GAME_URL, stop: () => {} };
  const port = 4173;
  const url = `http://localhost:${port}/`;
  if (await isUp(url)) return { url, stop: () => {} }; // already running (not ours: left alone)
  const child = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { cwd: root, shell: true, stdio: 'ignore' });
  for (let i = 0; i < 60 && !(await isUp(url)); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await isUp(url))) { child.kill(); throw new Error('vite did not start on ' + url); }
  const stop = () => {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    else child.kill();
  };
  return { url, stop };
}

async function main() {
  const ids = productIds();
  const missing = ids.filter((id) => !(id in ROUTES));
  if (missing.length) throw new Error(`docs/BILLING.md lists products with no route in scripts/iap-review-shots.mjs: ${missing.join(', ')}`);
  const stale = Object.keys(ROUTES).filter((id) => !ids.includes(id));
  if (stale.length) console.warn(`note: routes for ids that are not in docs/BILLING.md any more: ${stale.join(', ')}`);

  const deviceName = process.env.IAP_SHOT_DEVICE ?? 'phone';
  const device = DEVICES[deviceName];
  if (!device) throw new Error('IAP_SHOT_DEVICE must be phone or ipad');

  const pw = await loadPlaywright();
  const chromium = (pw.chromium ?? pw.default?.chromium);
  mkdirSync(out, { recursive: true });
  const server = await gameServer();
  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  const done = [];
  const skipped = [];
  try {
    const ctx = await browser.newContext({ ...device, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const menu = page.locator('#menu:not([hidden]) .tl.item');
    await page.goto(new URL('?touch', server.url).href);

    // Switch on and skip the start-up until the DOS prompt, then dial the shop.
    const screenText = () => page.locator('#screen').innerText();
    for (let i = 0; i < 90 && !(await screenText()).includes('and press ENTER to play'); i++) {
      await page.keyboard.press('Space');
      await page.waitForTimeout(400);
    }
    if (!(await screenText()).includes('and press ENTER to play')) throw new Error('the game did not reach the DOS prompt');
    await page.keyboard.type('ATDT ' + SHOP_NUMBER);
    await page.keyboard.press('Enter');
    for (let i = 0; i < 60 && (await menu.count()) === 0; i++) {
      await page.keyboard.press('Space'); // skips the dial tones and handshake
      await page.waitForTimeout(500);
    }
    if ((await menu.count()) === 0) throw new Error('the shop did not open after dialling');

    for (const id of ids) {
      const route = ROUTES[id];
      if (!Array.isArray(route)) { skipped.push(id); continue; }
      for (const pattern of route) {
        const line = menu.filter({ hasText: pattern }).first();
        await line.waitFor({ timeout: 5000 });
        await line.click();
        await page.waitForTimeout(250);
      }
      await page.waitForTimeout(300);
      const file = join(out, `${id}.png`);
      await page.screenshot({ path: file });
      done.push(id);
      console.log('wrote', file);
      for (let i = 0; i < route.length; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
    }
  } finally {
    await browser.close();
    server.stop();
  }
  console.log(`\n${done.length} screenshots (${deviceName}) in ${out}`);
  if (skipped.length) console.log(`skipped (not on sale in the game yet): ${skipped.join(', ')}`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
