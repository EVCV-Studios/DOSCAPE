// Captures the website's screenshots from the real DOSCAPE game.
//
//   npm run build && npx vite preview --port 4173 --strictPort   (the game)
//   node site/capture/capture-media.mjs [scene ...]              (all scenes if none given)
//
// No dependencies: it launches the installed Chrome headless and drives it over the
// Chrome DevTools Protocol (Node 22's global fetch and WebSocket). Every picture is the
// game itself: the script only presses keys, taps the on-screen keyboard and clicks, the
// way a player would. See README.md.
//
// Environment: CHROME_PATH (default: the usual Chrome install paths), GAME_URL
// (default http://localhost:4173/), CAPTURE_PORT (default 9333), CAPTURE_KEEP=1 to keep
// the extra frames written to the scratch folder.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '../public/media');
const GAME = process.env.GAME_URL ?? 'http://localhost:4173/';
const PORT = Number(process.env.CAPTURE_PORT ?? 9333);
const QUALITY = 85;
const CHROME = process.env.CHROME_PATH ?? [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => existsSync(p));
if (!CHROME) throw new Error('Chrome not found: set CHROME_PATH');

mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Chrome and the DevTools Protocol ─────────────────────────────────────
const profileDir = mkdtempSync(join(tmpdir(), 'doscape-capture-'));
const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profileDir}`,
  '--no-first-run', '--no-default-browser-check',
  '--hide-scrollbars', '--mute-audio',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--window-size=1280,800',
  'about:blank',
], { stdio: 'ignore' });

function stopChrome() {
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
    else chrome.kill('SIGKILL');
  } catch { /* already gone */ }
  // Chrome holds files in the profile for a moment after it exits.
  for (let i = 0; i < 10; i++) {
    try { rmSync(profileDir, { recursive: true, force: true }); return; } catch { /* retry */ }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
  }
}
process.on('exit', stopChrome);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));

async function connect() {
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch { /* not up yet */ }
    if (!target) await sleep(200);
  }
  if (!target) throw new Error('Chrome did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('DevTools connection failed')); });
  let id = 0;
  const waiting = new Map();
  const listeners = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) {
      const { res, rej } = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) rej(new Error(`${msg.error.message}`)); else res(msg.result);
    } else if (msg.method) listeners.forEach((l) => l(msg));
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    waiting.set(++id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
  return { send, on: (l) => listeners.push(l) };
}

const cdp = await connect();
cdp.on((m) => {
  if (m.method === 'Runtime.exceptionThrown') console.error('  page error:', m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
});
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');

/** Run an expression in the page and return its value. */
async function js(expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(`page script failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result.value;
}

/** Poll an expression until it is truthy. */
async function waitFor(expression, what, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { if (await js(expression)) return; } catch { /* page still loading */ }
    await sleep(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}

// ── Scenes start from a clean browser: seeded settings, then a real page load ──
let seedScript = null;
/**
 * Open the game on a fresh profile. `profile` is merged over the defaults by the game itself
 * (fixProfile), so only what differs needs saying. Nothing else is touched: the saved run,
 * the daily disk and the ledger start empty.
 */
async function open({ width = 1280, height = 800, scale = 1, mobile = false, profile = {}, query = '' } = {}) {
  if (seedScript) await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: seedScript });
  await cdp.send('Page.navigate', { url: 'about:blank' });
  const seed = {
    v: 1,
    ...profile,
    settings: { sound: false, ...(profile.settings ?? {}) },
  };
  ({ identifier: seedScript } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `try { localStorage.clear(); localStorage.setItem('lockdown.profile.v1', ${JSON.stringify(JSON.stringify(seed))}); } catch {}`,
  }));
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
  await cdp.send('Emulation.setTouchEmulationEnabled', mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
  await cdp.send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
  if (mobile) {
    await cdp.send('Emulation.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    });
  }
  await cdp.send('Page.navigate', { url: GAME + query });
  // The loading screen is gone, the screen font is in, and the power switch is waiting.
  await waitFor(`!!document.querySelector('.power-btn') && document.fonts.check('16px "VGA 8x16"') && !document.getElementById('loader')?.isConnected`, 'the power switch', 30000)
    .catch(() => waitFor(`!!document.querySelector('.power-btn') && document.fonts.check('16px "VGA 8x16"')`, 'the power switch'));
  await sleep(300);
}

// ── Typing and tapping, as a player would ──────────────────────────────
const KEYS = {
  Enter: { code: 'Enter', vk: 13, text: '\r' },
  Escape: { code: 'Escape', vk: 27 },
  ArrowUp: { code: 'ArrowUp', vk: 38 },
  ArrowDown: { code: 'ArrowDown', vk: 40 },
  Backspace: { code: 'Backspace', vk: 8 },
  Home: { code: 'Home', vk: 36 },
};

async function press(key) {
  const k = KEYS[key] ?? { code: key === ' ' ? 'Space' : key.length === 1 ? (/\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`) : key, vk: key.toUpperCase().charCodeAt(0), text: key };
  const base = { key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk };
  await cdp.send('Input.dispatchKeyEvent', { type: k.text ? 'keyDown' : 'rawKeyDown', ...base, text: k.text });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

/** Wait until the game is done printing (the monitor is not "busy"). */
const idle = () => waitFor(`!document.getElementById('crt').classList.contains('busy')`, 'the game to finish printing');

/** Switch the PC on (any key), and let the warm-up animation finish. */
async function powerOn() {
  await press(' ');
  await waitFor(`!document.body.classList.contains('poweroff')`, 'power on');
  await sleep(1100); // the 700 ms CRT warm-up
}

/** Type a command and press ENTER, in the game or at the DOS prompt (desktop). */
async function type(text) {
  await js(`document.getElementById('cmd').focus()`);
  await cdp.send('Input.insertText', { text });
  await sleep(60);
  await press('Enter');
  await sleep(150);
  await idle();
  await sleep(700); // the error shake
}

/**
 * Menu: choose the line with this label. Lines 1-10 have a number key; later ones (the 11th and 12th
 * on the main menu, chapters past 10) are reached with the arrow keys, which skip lines that are greyed out.
 */
async function pick(label) {
  const plan = await js(`(() => {
    const rows = [...document.querySelectorAll('#menu .tl.item')];
    const want = ${JSON.stringify(label.toLowerCase())};
    const target = rows.findIndex((d) => d.textContent.toLowerCase().includes(want));
    if (target < 0) return null;
    if (target < 10) return { digit: target === 9 ? '0' : String(target + 1) };
    const on = rows.map((d) => !d.classList.contains('off'));
    let sel = 0, downs = 0;                      // HOME puts the cursor on line 1
    while (sel !== target && downs < rows.length * 2) { do { sel = (sel + 1) % rows.length; } while (!on[sel]); downs++; }
    return { downs };
  })()`);
  if (!plan) throw new Error(`no menu line "${label}"`);
  if (plan.digit) await press(plan.digit);
  else {
    await press('Home');
    for (let i = 0; i < plan.downs; i++) await press('ArrowDown');
    await press('Enter');
  }
  await sleep(250);
}

const clickAt = async (x, y) => {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};

/** Centre of the first element matching a selector (and, optionally, containing text). */
const centre = (selector, text = '') => js(`(() => {
  const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)}));
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
})()`);

async function clickOn(selector, text = '') {
  const c = await centre(selector, text);
  if (!c) throw new Error(`nothing to click: ${selector} ${text}`);
  await clickAt(c.x, c.y);
  await sleep(250);
}

/** A touch on one of the phone's on-screen keys, by its label. */
async function tap(label) {
  const c = await js(`(() => {
    // The letter keys come first: the quick row above them has its own N, S, E and W.
    const keys = [...document.querySelectorAll('#kbd .row:not(.quick) button'), ...document.querySelectorAll('#kbd .row.quick button')];
    const el = keys.find((b) => b.textContent === ${JSON.stringify(label)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!c) throw new Error(`no on-screen key "${label}"`);
  const pt = [{ x: c.x, y: c.y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
  await sleep(40);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(90);
}

async function tapWord(word) {
  for (const ch of word.toUpperCase()) await tap(ch === ' ' ? 'SPACE' : ch);
}

/** The text on the monitor, whatever is showing. */
const monitorText = () => js(`['screen', 'menu', 'panes'].map((id) => document.getElementById(id)).filter((e) => e && !e.hidden).map((e) => e.innerText).join('\\n')`);

async function shot(name, { keep = false } = {}) {
  await sleep(250);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: QUALITY, captureBeyondViewport: false });
  const dir = keep ? join(tmpdir(), 'doscape-capture-frames') : OUT;
  if (keep) mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}.webp`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`  ${keep ? '(frame) ' : ''}${file}  ${(statSync(file).size / 1024).toFixed(0)} KB`);
}

// Settings that make a shot deterministic: text appears at once (the typewriter would be caught mid-line),
// and the PC's start-up is skipped when the shot is not about starting up.
const SKIP_STARTUP = { settings: { startup: false, speed: 'instant' } };
const doneChapter = (n) => ({ plays: 1, done: true, bestTimeMs: 600000, bestMoves: 80, fewestHints: 0, bestRank: 'LOCKSMITH', layouts: ['A'] });
/** A player who has finished Disk 1 and owns Disk 2 (the game's own gate: finished the chapter before, and owns the disk). */
const DISK2_PLAYER = {
  settings: SKIP_STARTUP.settings,
  owned: ['disk02'],
  chapters: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, doneChapter(i + 1)])),
};

/** Menu to a chapter: CHAPTERS, the chapter's title, then CLASSIC (layout A) where it asks. */
async function startChapterFromMenu(title) {
  await pick('Chapters');
  await pick(title);
  if ((await monitorText()).includes('CLASSIC')) await pick('CLASSIC');
  await waitFor(`document.getElementById('status').classList.contains('off') === false && document.getElementById('screen').innerText.length > 40 && !document.getElementById('crt').classList.contains('busy')`, 'the chapter to start');
  await sleep(300);
}

// ── Scenes ───────────────────────────────────────────────────────────────
const scenes = {
  // The whole start-up in real time: the BIOS and POST, the C:\> prompt, then the game's main menu.
  async boot() {
    await open({ profile: { settings: { speed: 'normal' } } });
    await powerOn();
    await waitFor(`/KB OK/.test(document.getElementById('screen').innerText) && /SETUP/.test(document.getElementById('screen').innerText)`, 'the memory count', 30000);
    await shot('boot-memory', { keep: true });
    await waitFor(`/FAST A20 GATE/.test(document.getElementById('screen').innerText)`, 'the configuration table', 30000);
    await sleep(500);
    await shot('shot-boot');
    await waitFor(`/Type DOSCAPE and press ENTER/.test(document.getElementById('screen').innerText)`, 'the DOS prompt', 60000);
    await sleep(600);
    await type('dir');
    await shot('shot-dos');
    await type('doscape'); // starts the game, as the screen says
    await waitFor(`!document.getElementById('menu').hidden`, 'the main menu');
    await sleep(500);
    await shot('shot-title');
  },

  // Chapter 1, CLASSIC layout: the opening room and the first things a player types.
  async play() {
    await open({ profile: SKIP_STARTUP });
    await powerOn();
    await waitFor(`!document.getElementById('menu').hidden`, 'the main menu');
    await pick('New game');
    await pick('CLASSIC');
    await waitFor(`/CHAPTER 1/.test(document.getElementById('screen').innerText) && !document.getElementById('crt').classList.contains('busy')`, 'chapter 1');
    await sleep(300);
    await shot('play-start', { keep: true });
    await type('search');
    await type('light match');
    await shot('shot-play');
  },

  // Chapter 11, THE TUNNELS (Disk 2), reached by the game's own rules: Disk 1 finished, Disk 2 owned.
  async play2() {
    await open({ profile: DISK2_PLAYER });
    await powerOn();
    await waitFor(`!document.getElementById('menu').hidden`, 'the main menu');
    await startChapterFromMenu('THE TUNNELS');
    await shot('play2-start', { keep: true });
    await type('e'); // walk east along the lit tunnel
    await shot('shot-play2');
  },

  // The same screen in amber phosphor (Settings > screen colour; a free setting).
  async amber() {
    await open({ profile: { settings: { ...SKIP_STARTUP.settings, phosphor: 'amber' } } });
    await powerOn();
    await waitFor(`!document.getElementById('menu').hidden`, 'the main menu');
    await pick('New game');
    await pick('CLASSIC');
    await waitFor(`/CHAPTER 1/.test(document.getElementById('screen').innerText) && !document.getElementById('crt').classList.contains('busy')`, 'chapter 1');
    await sleep(300);
    await type('search');
    await type('light match');
    await shot('shot-amber');
  },

  // MAIL ORDER, from the main menu: the story disks.
  async shop() {
    await open({ profile: SKIP_STARTUP });
    await powerOn();
    await waitFor(`!document.getElementById('menu').hidden`, 'the main menu');
    await pick('Mail order');
    await shot('shop-front', { keep: true });
    await pick('Story disks');
    await sleep(300);
    await shot('shot-shop');
  },

  // PANES, found the way the README.TXT on C: says: type its name at the DOS prompt.
  async panes() {
    await open({ profile: SKIP_STARTUP });
    await powerOn();
    await waitFor(`!document.getElementById('menu').hidden`, 'the main menu');
    await pick('Exit to DOS');
    await waitFor(`document.getElementById('menu').hidden`, 'the DOS prompt');
    await type('panes');
    await waitFor(`!document.getElementById('panes').hidden && !!document.querySelector('.p-icons')`, 'the PANES desktop', 15000);
    await sleep(500);
    await shot('panes-shelf', { keep: true });
    // Click an icon once to select it, again to open it (desktop behaviour).
    await clickOn('.p-ic', 'Read Me');
    await clickOn('.p-ic', 'Read Me');
    await sleep(500);
    await shot('shot-panes');
  },

  // A phone, portrait: the beige monitor with the on-screen keyboard. Touch emulation, taps on the real keys.
  async phone() {
    await open({ width: 390, height: 844, scale: 2, mobile: true, profile: SKIP_STARTUP });
    const touch = await js(`matchMedia('(pointer: coarse)').matches`);
    if (!touch) console.warn('  note: pointer is not coarse in this emulation');
    await powerOn();
    await waitFor(`!document.getElementById('menu').hidden`, 'the main menu');
    await shot('phone-menu', { keep: true });
    await tap('2'); // "New game"
    await sleep(250);
    // New game > CLASSIC is the second line; the keyboard's top row has no numbers in a menu, so use the digits row.
    await tap('2');
    await waitFor(`/CHAPTER 1/.test(document.getElementById('screen').innerText) && !document.getElementById('crt').classList.contains('busy')`, 'chapter 1');
    await sleep(300);
    await tapWord('search');
    await tap('ENTER');
    await sleep(900);
    await tapWord('light match');
    await tap('ENTER');
    await sleep(900);
    await shot('shot-phone');
  },
};

// ── Run ──────────────────────────────────────────────────────────────────
const wanted = process.argv.slice(2);
const run = wanted.length ? wanted : Object.keys(scenes);
let failed = false;
try {
  for (const name of run) {
    if (!scenes[name]) { console.error(`no scene "${name}" (have: ${Object.keys(scenes).join(', ')})`); failed = true; continue; }
    console.log(`${name}:`);
    try { await scenes[name](); } catch (e) { console.error(`  FAILED: ${e.message}`); failed = true; }
  }
} finally {
  try { ws_close(); } catch { /* */ }
  stopChrome();
}
process.exit(failed ? 1 : 0);

function ws_close() { /* the socket closes with the process */ }
