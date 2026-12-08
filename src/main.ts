import './style.css';
import { step, intro, promptFor, statusFor, solvePuzzle, puzzleConfig, repairRun, type Line, type State, type PuzzleId } from './engine/game';
import { startChapter, LAST_CHAPTER } from './engine/chapters';
import { dosStep, promptOf } from './engine/dos';
import { beep, modem, type ModemSound } from './sound';
import * as drives from './drives';
import { postSteps } from './ui/post';
import { setupMain } from './ui/setup';
import { openSlide } from './ui/slide';
import { openWires } from './ui/wires';
import { buildKeyboard, quickBbs, QUICK_GAME, QUICK_MENU, QUICK_DOS, type QuickSet } from './ui/keyboard';
import { createMenu } from './ui/menu';
import { mainPage, helpPage, message, type App } from './ui/pages';
import { insertDiskPage, storePage, packsPage } from './ui/storePages';
import { diskOf } from './store';
import { openPanes } from './ui/panes';
import { getItem, setItem, removeItem } from './storage';
import { fixProfile, newProfile, noteStarted, SPEED_MS, type Profile } from './profile';
import { noteWin } from './session';
import { inboxPage, unreadOf, bootMailLine } from './ui/mailPages';
import { dosExtras } from './engine/extras';
import { syncMail } from './engine/mailstate';
import { syncAchievements } from './engine/achievements';
import { BOOK } from './engine/mailbook';
import { dayNumber } from './engine/mail';
import { BRAND, spaced } from './brand';
import { atStep, bbsStart, bbsStep, bbsPrompt, type AtResult, type BbsState } from './eggs/bbs';
import { playTimed } from './ui/eggs/bbs';
import { runFall } from './ui/eggs/fall';
import { idleTracker, SAVER_IDLE_MS } from './eggs/idle';
import { startSaver } from './ui/eggs/saver';
import { nextGenericHint } from './eggs/hints';
import { saverLine } from './engine/saver';

// What's on screen: the boot sequence, the main menu, the game, the DOS
// prompt, or the hidden PANES desktop.
type Mode = 'boot' | 'menu' | 'game' | 'dos' | 'panes';

// Never rename these keys: players would lose their saves.
const RUN_KEY = 'lockdown.save.v1';
const PROFILE_KEY = 'lockdown.profile.v1';

const $ = (id: string) => document.getElementById(id)!;
const screen = $('screen');
const form = $('prompt') as HTMLFormElement;
const input = $('cmd') as HTMLInputElement;
const mirror = $('mirror');
const ps = $('ps');
const crt = $('crt');
const statusBar = $('status');
const overlay = $('overlay');
const panesEl = $('panes');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Phones and tablets get the monitor + on-screen keyboard.
// (Add ?touch to the address to try the touch layout on a computer.)
const device = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');

let mode: Mode = 'boot';
let run: State | null = null;
let profile: Profile = newProfile();
let cwd: string[] = [];
/** The board's session while the modem is connected: it owns the whole prompt. */
let bbs: BbsState | null = null;
let busy = false;
let skip = false;
let puzzleOpen = false;
const history: string[] = [];
let histIdx = 0;
let setQuick: (q: QuickSet) => void = () => {};

// ── Saving ──────────────────────────────────────────────────────────────
function saveRun() {
  if (run) setItem(RUN_KEY, JSON.stringify(run));
  else removeItem(RUN_KEY);
}
function saveProfile() {
  // An achievement, once earned, is kept in the profile: it never goes away if the records change.
  try { syncAchievements(profile); } catch { /* a damaged save must still be saved */ }
  setItem(PROFILE_KEY, JSON.stringify(profile));
}
/** Record a secret (or a flag kept with them) once. */
function addSecret(id: string) {
  if (profile.secrets.includes(id)) return;
  profile.secrets.push(id);
  saveProfile();
}

async function load() {
  try { profile = fixProfile(JSON.parse((await getItem(PROFILE_KEY)) ?? 'null')); } catch { profile = newProfile(); }
  try {
    const s = JSON.parse((await getItem(RUN_KEY)) ?? 'null') as State | null;
    if (s && s.v === 1) {
      // Saves from before chapters existed: past the coin door means chapter 2.
      if (!s.chapter) s.chapter = s.flags?.exitOpen && s.mode !== 'won' ? 2 : 1;
      repairRun(s); // a save that points at a room the chapter no longer has starts over at its first room
      run = s;
    }
  } catch { run = null; }
}

// ── Look and sound ──────────────────────────────────────────────────────
function applySettings() {
  const st = profile.settings;
  document.documentElement.dataset.phosphor = st.phosphor;
  document.body.classList.toggle('noscan', !st.scanlines);
  if (run) run.sound = st.sound;
  if (!st.sound) drives.quiet(0.3);
}
const snd = (k: Parameters<typeof beep>[0]) => { if (profile.settings.sound) beep(k); };
const modemSnd = (k: ModemSound, digits?: string) => { if (profile.settings.sound) modem(k, digits); };

// ── Mail ────────────────────────────────────────────────────────────────
/** Today for the mail (see syncMail): the first day is set, and a clock that goes back never takes mail away. */
const mailToday = () => syncMail(profile.mail, BOOK, dayNumber(new Date()));

/** A line under the win screen when the win also met a challenge from the mail. */
function mailMetLines(met: string[]): Line[] {
  if (!met.length) return [];
  return [{ text: '', kind: 'text' }, { text: `${BRAND.net} MAIL: ${met.length === 1 ? 'a challenge' : met.length + ' challenges'} met. See your inbox.`, kind: 'sys' }];
}

/**
 * The mail program, started from the DOS prompt or from PANES. Back or ESC from the inbox goes back to where it
 * was started from: the same C:\> prompt (same folder), or the PANES desktop. (The main menu's own Mail item opens
 * the inbox over the menu instead, so it goes back to the menu.)
 */
function openMail(from: 'dos' | 'panes') {
  menu.close();
  activeMenu = menu;
  mode = 'menu';
  setQuick(QUICK_MENU);
  setInput('');
  updateStatus();
  menu.open(inboxPage(app, 0, { onLeave: from === 'dos' ? backToDos : backToPanes }));
}

/** Leave the mail for the DOS prompt it was typed at, with the same folder and the screen as it was. */
function backToDos() {
  menu.close();
  mode = 'dos';
  setQuick(quickFor());
  updateStatus();
  setInput('');
  refreshPrompt();
  scrollDown();
  focus();
}

function backToPanes() {
  menu.close();
  toPanes(true);
}

// ── Screen output ───────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const scrollDown = () => { screen.scrollTop = screen.scrollHeight; };

function addLine(kind: string, text = ''): HTMLDivElement {
  const el = document.createElement('div');
  el.className = `line ${kind}`;
  el.textContent = text;
  screen.appendChild(el);
  while (screen.childElementCount > 600) screen.firstElementChild!.remove();
  return el;
}

function updateStatus() {
  const show = mode === 'game' && !!run;
  if (show) {
    const [l, r] = statusFor(run!);
    $('status-l').textContent = l;
    $('status-r').textContent = r;
  }
  statusBar.classList.toggle('off', !show);
}

function setPrompt(text: string) { ps.textContent = text; }
function refreshPrompt() {
  setPrompt(mode === 'game' && run ? promptFor(run) : mode === 'dos' ? (bbs ? bbsPrompt(bbs) : promptOf(cwd)) : '');
}

/** Typewriter print. Tap / any key skips to the end. */
async function print(lines: Line[], charMs = SPEED_MS[profile.settings.speed]) {
  busy = true;
  crt.classList.add('busy');
  let puzzle = '';
  for (const line of lines) {
    if (line.text === '\u0000CLS') { screen.replaceChildren(); continue; }
    if (line.text.startsWith('\u0000PUZZLE:')) { puzzle = line.text.slice(8); continue; }
    const el = addLine(line.kind);
    if (skip || reduced || charMs === 0 || !line.text) {
      el.textContent = line.text;
    } else {
      for (let i = 1; i <= line.text.length; i += 2) {
        if (skip) break;
        el.textContent = line.text.slice(0, i + 1);
        scrollDown();
        await sleep(charMs);
      }
      el.textContent = line.text;
      if (line.kind === 'title') snd('title');
    }
    scrollDown();
  }
  skip = false;
  busy = false;
  crt.classList.remove('busy');
  refreshPrompt();
  updateStatus();
  scrollDown();
  if (puzzle) openPuzzle(puzzle);
}

/** Open a visual puzzle. Its picture, title and texts come from the chapter file. */
function openPuzzle(id: PuzzleId) {
  const cfg = run ? puzzleConfig(run, id) : undefined;
  if (!cfg) return;
  puzzleOpen = true;
  const opts = {
    sound: (k: 'key' | 'enter' | 'title') => snd(k),
    onClose: () => {
      puzzleOpen = false;
      void print([{ text: `You step back from the ${cfg.step_back}.`, kind: 'dim' }]).then(focus);
    },
    onSolved: () => {
      puzzleOpen = false;
      if (!run) return;
      const was: string = run.mode;
      const lines = solvePuzzle(run, id);
      // A puzzle can end the chapter, exactly like a typed command: record the win the same way.
      const met: string[] = [];
      if (noteWin(profile, run, was, Date.now(), met)) saveProfile();
      lines.push(...mailMetLines(met));
      saveRun();
      void print(lines).then(focus);
    },
  };
  if (cfg.type === 'wires') openWires(overlay, cfg, opts);
  else openSlide(overlay, cfg, opts);
}

// ── Boot ────────────────────────────────────────────────────────────────
/** How many characters fit across the screen, and lines down it. */
function screenSize() {
  // Measure a real line of text, the way the game draws it.
  const line = addLine('text');
  const span = document.createElement('span');
  span.textContent = '0000000000';
  line.appendChild(span);
  // offsetWidth/Height ignore transforms (the switch-on animation squashes the picture).
  const cw = span.offsetWidth / 10;
  const lh = line.offsetHeight;
  line.remove();
  const cs = getComputedStyle(screen);
  const w = screen.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const h = screen.clientHeight - parseFloat(cs.paddingTop);
  const clamp = (n: number, lo: number, hi: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo);
  return { cols: clamp(Math.floor(w / cw), 20, 120), rows: clamp(Math.floor(h / lh), 8, 60) };
}

/**
 * The PC starts switched off. The first key or tap is the power switch;
 * it is also what lets the browser play sound.
 */
function waitForPower(): Promise<void> {
  return new Promise((resolve) => {
    document.body.classList.add('poweroff');
    const msg = document.createElement('div');
    msg.className = 'power-msg';
    msg.innerHTML = `
      <button class="power-btn" type="button" aria-label="Switch on">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.05 6.3a8 8 0 1 0 9.9 0" /><path d="M12 3v8" /></svg>
      </button>
      <span class="power-label">POWER</span>
      <span class="power-hint"></span>`;
    msg.querySelector('.power-hint')!.textContent = device ? 'Tap to switch on' : 'Click, or press any key';
    crt.appendChild(msg);
    const btn = msg.querySelector<HTMLButtonElement>('.power-btn')!;
    btn.focus({ preventScroll: true });
    const go = (e: Event) => {
      // Ignore modifier keys and taps outside the monitor (the phone keyboard).
      if (e instanceof KeyboardEvent && ['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) return;
      if (e instanceof PointerEvent && !crt.contains(e.target as Node)) return;
      e.preventDefault();
      e.stopPropagation();
      removeEventListener('keydown', go, true);
      removeEventListener('pointerdown', go, true);
      // The button goes in with a click, then the picture comes on.
      btn.classList.add('pressed');
      setTimeout(() => {
        msg.remove();
        document.body.classList.remove('poweroff');
        resolve();
      }, reduced ? 0 : 180);
    };
    addEventListener('keydown', go, true);
    addEventListener('pointerdown', go, true);
  });
}

/** Power on: video BIOS, memory count, configuration, DOS drivers, C:\> */
async function boot() {
  mode = 'boot';
  updateStatus();
  setPrompt('');
  await waitForPower();
  // The player's first day is the first power-on, whether or not the start-up is shown.
  mailToday();
  saveProfile();
  const full = profile.settings.startup;
  if (profile.settings.sound) {
    drives.powerOn();
    if (!full) drives.quiet(2);
  }
  if (!reduced) {
    crt.classList.add('warm');
    setTimeout(() => crt.classList.remove('warm'), 700);
  }
  // Start-up set to SKIP: straight to the game's menu.
  if (!full) { screen.replaceChildren(); showMenu(); return; }
  // SAVE & EXIT in SETUP restarts the machine, like the real thing.
  while (await post()) { /* reboot */ }
  // You've got mail: said once, after the self test.
  const unread = unreadOf(app);
  if (unread > 0) { addLine('sys', bootMailLine(unread)); snd('post'); }
  // Like a real PC: it stops at the prompt and you start the game yourself.
  addLine('text', `Type ${BRAND.exe} and press ENTER to play.`);
  addLine('dim', 'To skip all this next time: Settings > Start-up.');
  skip = false;
  if (profile.settings.sound) drives.quiet(5);
  toDos(false);
}

/** "Hit <DEL>" is on screen, and the player asked for SETUP. */
let delOpen = false;
let wantSetup = false;

/** Wait, but stop early if the player skips or presses DEL. */
async function bootWait(ms: number) {
  const end = performance.now() + ms;
  while (performance.now() < end && !skip && !wantSetup && !reduced) await sleep(Math.min(50, end - performance.now()));
}

/** Next key or tap, for "strike any key when ready". */
function anyKey(): Promise<void> {
  return new Promise((resolve) => {
    const go = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      removeEventListener('keydown', go, true);
      removeEventListener('pointerdown', go, true);
      resolve();
    };
    addEventListener('keydown', go, true);
    addEventListener('pointerdown', go, true);
  });
}

/** One run of the power-on self test. True if SETUP asked for a restart. */
async function post(): Promise<boolean> {
  mode = 'boot';
  skip = false;
  wantSetup = false;
  delOpen = false;
  const bios = profile.settings.bios;
  const fx = profile.settings.sound;
  const pace = bios.quickPost ? 0.35 : 1;
  const wait = (ms: number) => bootWait(ms * pace);
  const { cols, rows } = screenSize();
  for (const st of postSteps(cols, bios)) {
    if (wantSetup) return runSetup();
    if ('line' in st) {
      for (const part of st.line.split('\n')) {
        const el = addLine(st.kind ?? 'text', part);
        if (st.del) {
          delOpen = true;
          // On touch screens there is no DEL key: tap the line instead.
          el.classList.add('tap');
          el.addEventListener('pointerdown', () => { if (delOpen) wantSetup = true; });
        }
      }
      scrollDown();
      await wait(st.wait ?? 70);
    } else if ('count' in st) {
      const el = addLine('text');
      const { to, step, suffix } = st.count;
      for (let k = 0; k < to && !skip && !reduced; k += step) {
        el.textContent = `${String(k).padStart(6, '0')}_KB`;
        await sleep(12);
      }
      el.textContent = `${String(to).padStart(6, '0')}${suffix}`;
    } else if ('pad' in st) {
      // Push the next lines to the bottom of the screen (never more than a screenful).
      const n = Math.min(rows, rows - st.pad.keep - 1 - screen.childElementCount);
      for (let i = 0; i < n; i++) addLine('text');
    } else if ('cls' in st) {
      delOpen = false;
      screen.replaceChildren();
      await wait(150);
    } else if ('waitKey' in st) {
      await anyKey();
      skip = false;
    } else if ('sfx' in st) {
      if (!fx || skip) continue;
      if (st.sfx === 'beep') snd('post');
      else if (st.sfx === 'floppy') drives.floppy(st.from);
      else if (st.sfx === 'seek') drives.seek(st.ms, st.from);
      else drives.cdrom(st.from);
    } else {
      await wait(st.wait);
    }
  }
  delOpen = false;
  return false;
}

/** BIOS SETUP. Resolves when the player leaves it (true = restart). */
function runSetup(): Promise<boolean> {
  delOpen = false;
  wantSetup = false;
  skip = false;
  if (!profile.secrets.includes('setup')) { profile.secrets.push('setup'); saveProfile(); }
  if (profile.settings.sound) drives.seek(300);
  return new Promise((resolve) => {
    mode = 'menu';
    activeMenu = setupMenu;
    setQuick(QUICK_MENU);
    screen.replaceChildren();
    setupMenu.open(setupMain({
      menu: setupMenu,
      bios: profile.settings.bios,
      save: (b) => { profile.settings.bios = b; saveProfile(); },
      done: () => {
        activeMenu = menu;
        mode = 'boot';
        resolve(true);
      },
    }));
  });
}

// ── Modes ───────────────────────────────────────────────────────────────
const menu = createMenu($('menu'), {
  brand: `${BRAND.game}  v${BRAND.version}`,
  sound: (k) => snd(k),
  help: () => helpPage(app),
});

const setupMenu = createMenu($('setup'), {
  brand: `${BRAND.bios} SETUP UTILITY`,
  sound: (k) => snd(k),
  help: () => ({
    title: 'HELP',
    body: () => ['↑↓ : Select Item', 'ENTER : Open / Change', '←→ : Change Value', 'Esc : Quit'],
    items: () => [{ label: 'OK', act: () => setupMenu.back() }],
  }),
});
/** Whichever text-mode menu is on screen: the main menu or BIOS SETUP. */
let activeMenu = menu;

function showMenu() {
  mode = 'menu';
  activeMenu = menu;
  if (run) saveRun();
  menu.close();
  menu.open(mainPage(app));
  setQuick(QUICK_MENU);
  setInput('');
  updateStatus();
}

/** Clear the screen and drop into the game in progress. */
async function enterGame() {
  if (!run) return;
  menu.close();
  mode = 'game';
  setQuick(QUICK_GAME);
  screen.replaceChildren();
  updateStatus();
  const W = 30;
  const row = (t: string) => `║${t.padStart(Math.floor((W + t.length) / 2)).padEnd(W)}║`;
  await print([
    { text: `╔${'═'.repeat(W)}╗`, kind: 'sys' },
    { text: row(''), kind: 'sys' },
    { text: row(spaced(BRAND.game)), kind: 'sys' },
    { text: row(BRAND.tagline), kind: 'sys' },
    { text: row(''), kind: 'sys' },
    { text: `╚${'═'.repeat(W)}╝`, kind: 'sys' },
    { text: '', kind: 'text' },
  ], 2);
  await print(intro(run));
  focus();
}

function beginChapter(n: number) {
  run = startChapter(n);
  run.sound = profile.settings.sound;
  noteStarted(profile, n);
  saveRun();
  saveProfile();
  void enterGame();
}

function continueGame() {
  if (!run) return;
  const ch = run.chapter ?? 1;
  if (run.mode === 'won') {
    if (ch < LAST_CHAPTER) beginChapter(ch + 1);
    else { showMenu(); menu.open(insertDiskPage(app, diskOf(ch) + 1)); }
  } else void enterGame();
}

/** The quick-key row for the DOS prompt: the board's commands while the BBS has the prompt, else the DOS ones. */
const quickFor = (): QuickSet => (bbs ? quickBbs(bbs.screen) : QUICK_DOS);

function toDos(clear = true) {
  menu.close();
  mode = 'dos';
  bbs = null;
  setQuick(quickFor());
  if (clear) screen.replaceChildren();
  updateStatus();
  addLine('text', '');
  refreshPrompt();
  scrollDown();
  focus();
}

/** Open PANES. `back` = returning from the mail: straight to the desktop, with no splash. */
function toPanes(back = false) {
  mode = 'panes';
  document.body.classList.add('gui');
  if (!profile.secrets.includes('panes')) { profile.secrets.push('panes'); saveProfile(); }
  openPanes(panesEl, {
    device,
    noSplash: back,
    sound: (k) => snd(k),
    notes: { get: () => profile.notes, set: (v) => { profile.notes = v; saveProfile(); } },
    onSecret: addSecret,
    onPatienceWin: () => addSecret('patience-win'),
    registered: () => profile.secrets.includes('patience'),
    patienceDeals: { get: () => profile.patienceDeals, set: (n) => { profile.patienceDeals = n; saveProfile(); } },
    onExit: () => {
      document.body.classList.remove('gui');
      mode = 'dos';
      cwd = [BRAND.gui];
      refreshPrompt();
      focus();
    },
    mail: () => {
      document.body.classList.remove('gui');
      cwd = [BRAND.gui];
      openMail('panes');
    },
    order: () => {
      document.body.classList.remove('gui');
      cwd = [BRAND.gui];
      showMenu();
      menu.open(storePage(app));
      menu.open(packsPage(app));
    },
  });
}

// ── Commands ────────────────────────────────────────────────────────────
async function runGame(text: string) {
  if (!run) return;
  const cmd = text.trim();
  if (cmd.toLowerCase() === 'menu') { showMenu(); return; }
  // Chapter finished: ENTER (or anything) moves on.
  if (run.mode === 'won') { continueGame(); return; }
  if (!cmd) return;
  addLine('text');
  addLine('echo', `${ps.textContent}${cmd}`);
  run.sound = profile.settings.sound;
  const was: string = run.mode;
  const lines = step(run, cmd);
  if (profile.settings.sound !== run.sound) { profile.settings.sound = run.sound; saveProfile(); }
  const met: string[] = [];
  if (noteWin(profile, run, was, Date.now(), met)) saveProfile();
  lines.push(...mailMetLines(met));
  saveRun();
  const bad = lines.some((l) => l.kind === 'alert');
  snd(bad ? 'error' : 'enter');
  if (bad && !reduced) {
    crt.classList.remove('shake');
    void crt.offsetWidth;
    crt.classList.add('shake');
  }
  await print(lines);
}

/** One line typed while the modem is connected: it goes to the board, not to DOS. */
async function runBbs(text: string) {
  if (!bbs) return;
  addLine('echo', `${bbsPrompt(bbs)}${text}`);
  const r = bbsStep(bbs, text);
  bbs = r.hangup ? null : r.state;
  setQuick(quickFor()); // the board's keys, or the DOS ones again after hanging up
  snd('enter');
  await print(r.lines, 0);
  if (r.hangup) addLine('text', '');
  refreshPrompt();
}

/** An AT command: the modem answers. Dialling the board's number connects to it. */
async function runModem(text: string, at: AtResult) {
  addLine('echo', `${promptOf(cwd)}${text}`);
  const instant = reduced || profile.settings.speed === 'instant';
  if (at.connect && at.seq) {
    // The dial tones and handshake last as long as the printed sequence, so skip them when it is instant.
    if (!instant) modemSnd('dial-connect', text.replace(/\D/g, ''));
    busy = true;
    skip = false;
    crt.classList.add('busy');
    try {
      // Any key or tap prints the rest of the call at once (the dial tones may carry on).
      await playTimed(at.seq, { print: (l) => { addLine(l.kind, l.text); scrollDown(); }, instant, aborted: () => skip });
    } finally {
      skip = false;
      busy = false;
      crt.classList.remove('busy');
    }
    const s = bbsStart(profile.name);
    bbs = s.state;
    setQuick(quickFor());
    addSecret('bbs');
    await print(s.lines, 0);
    return;
  }
  if (at.sound) modemSnd(at.sound); else snd('enter');
  await print(at.lines, 0);
  if (at.lines.length) addLine('text', '');
  refreshPrompt();
}

/** LEAVES.COM: every letter on the screen comes loose and falls, then a message sits in the gap. */
async function leaves(message: string) {
  busy = true;
  try {
    await runFall(screen, { message: message || `THE LEAVES FALL EVERY AUTUMN.\nNOTHING IS BROKEN.\n- ${BRAND.company}`, reduced });
  } finally {
    busy = false;
    skip = false;
    setInput('');
  }
  addSecret('leaves');
  scrollDown();
  refreshPrompt();
}

async function runDos(text: string) {
  if (bbs) { await runBbs(text); return; }
  const at = atStep(text);
  if (at) { await runModem(text, at); return; }
  const prompt = promptOf(cwd);
  addLine('echo', `${prompt}${text}`);
  const res = dosStep(cwd, text, new Date(), dosExtras(profile));
  cwd = res.cwd;
  if (res.cls) screen.replaceChildren();
  snd(res.lines.some((l) => l.text === 'Bad command or file name') ? 'error' : 'enter');
  await print(res.lines, 0);
  if (res.lines.length) addLine('text', '');
  refreshPrompt();
  if (res.launch) {
    // The hard disk chatters while the program loads.
    if (profile.settings.sound) drives.seek(650);
    if (!reduced) {
      busy = true;
      await sleep(700);
      busy = false;
    }
    if (res.launch === 'menu') showMenu();
    if (res.launch === 'panes') toPanes();
    if (res.launch === 'mail') openMail('dos');
    if (res.launch === 'fall') await leaves(res.fallMessage ?? '');
  }
}

async function submit(text: string) {
  if (busy || puzzleOpen) return;
  const cmd = text.trim();
  if (cmd) { history.push(cmd); histIdx = history.length; }
  if (mode === 'game') await runGame(text);
  else if (mode === 'dos') await runDos(cmd);
  focus();
}

// ── The app object the menu pages talk to ───────────────────────────────
const app: App = {
  menu,
  get profile() { return profile; },
  run: () => run,
  device,
  now: () => new Date(),
  continueGame,
  startChapter: beginChapter,
  toDos,
  saveProfile,
  applySettings,
  eraseAll() {
    removeItem(RUN_KEY);
    removeItem(PROFILE_KEY);
    profile = newProfile();
    run = null;
    applySettings();
    menu.close();
    menu.open(mainPage(app));
    menu.open(message(app, 'ERASED', ['All data has been erased.']));
  },
  importData(p, r) {
    profile = p;
    run = r;
    if (run && !run.chapter) run.chapter = 1;
    saveProfile();
    saveRun();
    applySettings();
  },
  async copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  },
  async paste() {
    try { return await navigator.clipboard.readText(); } catch {
      return window.prompt('Paste your save code:') ?? null;
    }
  },
};

// ── Input ───────────────────────────────────────────────────────────────
function focus() {
  if (!puzzleOpen && mode !== 'panes') input.focus({ preventScroll: true });
}

function setInput(v: string) {
  input.value = v;
  mirror.textContent = v;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (mode === 'menu') return;
  const v = input.value;
  setInput('');
  void submit(v);
});

input.addEventListener('input', () => {
  if (mode === 'menu') { setInput(''); return; }
  mirror.textContent = input.value;
  if (input.value) snd('key');
});

input.addEventListener('keydown', (e) => {
  if (mode === 'menu' || mode === 'boot') return;
  if (busy) { skip = true; if (e.key === 'Enter') e.preventDefault(); return; }
  if (e.key === 'Escape' && mode === 'game') { e.preventDefault(); showMenu(); return; }
  if (e.key === 'ArrowUp' && history.length) {
    histIdx = Math.max(0, histIdx - 1);
    setInput(history[histIdx]);
    e.preventDefault();
  } else if (e.key === 'ArrowDown') {
    histIdx = Math.min(history.length, histIdx + 1);
    setInput(history[histIdx] ?? '');
    e.preventDefault();
  }
});

crt.addEventListener('pointerdown', (e) => {
  if (busy) skip = true;
  const t = e.target as HTMLElement;
  if (!t.closest('.overlay') && !t.closest('.panes')) setTimeout(focus, 0);
});

document.addEventListener('keydown', (e) => {
  if (puzzleOpen || mode === 'panes') return;
  if (mode === 'boot' && delOpen && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); wantSetup = true; return; }
  if (busy || mode === 'boot') { skip = true; return; }
  if (mode === 'menu') { activeMenu.key(e); return; }
  if (device && !e.metaKey && !e.ctrlKey && !e.altKey) {
    // A real keyboard on a tablet or folding phone: type with it, and put
    // the on-screen one away to give the monitor the room.
    if (e.key.length === 1) { e.preventDefault(); document.body.classList.add('hwkbd'); keys.type(e.key.toUpperCase()); }
    else if (e.key === 'Backspace') { e.preventDefault(); keys.backspace(); }
    else if (e.key === 'Enter') { e.preventDefault(); keys.enter(); }
    else if (e.key === 'Escape' && mode === 'game') { e.preventDefault(); showMenu(); }
    return;
  }
  if (document.activeElement !== input && e.key.length === 1 && !e.metaKey && !e.ctrlKey) input.focus();
});

const MENU_KEYS: Record<string, string> = { '@up': 'ArrowUp', '@down': 'ArrowDown', '@left': 'ArrowLeft', '@right': 'ArrowRight', '@esc': 'Escape' };

// What each key does, from the on-screen keyboard or a real one plugged
// into a tablet or folding phone.
const keys = {
  type: (ch: string) => {
    if (busy || mode === 'boot') { skip = true; return; }
    if (puzzleOpen) return;
    if (mode === 'menu') { activeMenu.type(ch); return; }
    setInput(input.value + ch);
    snd('key');
  },
  backspace: () => {
    if (mode === 'boot' && delOpen) { wantSetup = true; return; }
    if (mode === 'menu') { activeMenu.backspace(); return; }
    if (!puzzleOpen) setInput(input.value.slice(0, -1));
  },
  enter: () => {
    if (busy || mode === 'boot') { skip = true; return; }
    if (mode === 'menu') { activeMenu.enter(); return; }
    const v = input.value;
    setInput('');
    void submit(v);
  },
  command: (cmd: string) => {
    if (busy || mode === 'boot') { skip = true; return; }
    if (mode === 'menu') {
      const key = MENU_KEYS[cmd];
      if (key) activeMenu.key(new KeyboardEvent('keydown', { key }));
      return;
    }
    if (cmd.startsWith('@')) return;
    setInput('');
    void submit(cmd);
  },
};

if (device) {
  document.body.classList.add('device');
  // Our own keyboard replaces the phone's: stop the system one popping up.
  input.setAttribute('inputmode', 'none');
  input.readOnly = true;
  ({ setQuick } = buildKeyboard($('kbd'), { vibrate: () => profile.settings.vibrate, ...keys }));
  // A touch on the screen brings the on-screen keyboard back after typing on a real one.
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') document.body.classList.remove('hwkbd');
  }, true);
}

// ── Screensaver ─────────────────────────────────────────────────────────
// After two idle minutes at the DOS prompt or in the game, a drift of characters
// streams out of the middle of the screen. Any key or tap wakes it (and is swallowed).
const idle = idleTracker(SAVER_IDLE_MS, Date.now());
let saver: { stop(): void } | null = null;
// Any sign of life counts: keys, taps, the mouse moving, the wheel, scrolling (scroll does not bubble, so capture it).
for (const ev of ['keydown', 'pointerdown', 'touchstart', 'mousemove', 'wheel', 'scroll'] as const) {
  window.addEventListener(ev, () => idle.touch(Date.now()), { passive: true, capture: true });
}
// Coming back to the tab starts the countdown again, so the saver never greets the player the moment they return.
document.addEventListener('visibilitychange', () => idle.touch(Date.now()));
setInterval(() => {
  // Switched off in Settings, or the tab is in the background: nothing to do, and the countdown stays at zero.
  if (!profile.settings.screensaver || document.visibilityState === 'hidden') { idle.touch(Date.now()); return; }
  if (saver || !idle.fire(Date.now())) return;
  // Not at boot, in PANES or a menu, with a puzzle open, or while something is printing: try again after another full period.
  if ((mode !== 'dos' && mode !== 'game') || puzzleOpen || busy) { idle.touch(Date.now()); return; }
  saver = startSaver(crt, {
    reduced,
    hintLine: (() => { try { return saverLine(profile, new Date()); } catch { return undefined; } })() ?? nextGenericHint(),
    onStop: () => { saver = null; idle.touch(Date.now()); focus(); },
  });
}, 2000);

// Text size follows the monitor's real size (rotation, split screen, folding),
// in whole multiples of the 8x16 font so it stays sharp.
new ResizeObserver(() => {
  const w = crt.clientWidth, h = crt.clientHeight;
  const size = w >= 1400 && h >= 880 ? 32 : w >= 700 && h >= 440 ? 24 : 16;
  document.documentElement.style.setProperty('--size', `${size}px`);
}).observe(crt);

declare global {
  interface Window { __loader?: { finish(): Promise<void> } }
}

void load().then(async () => {
  applySettings();
  // Hand over from the loading screen in index.html once everything is in.
  await window.__loader?.finish();
  return boot();
});
