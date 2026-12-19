import './style.css';
import { step, intro, nightVision, promptFor, statusFor, solvePuzzle, puzzleConfig, repairRun, type Line, type State, type PuzzleId } from './engine/game';
import { startChapter, continuationSeed, isSideChapter, isDisk0Chapter, LAST_CHAPTER, DAILY_CHAPTER } from './engine/chapters';
import { rngFor } from './engine/rng';
import { dosStep, promptOf } from './engine/dos';
import { beep, modem, type ModemSound } from './sound';
import * as drives from './drives';
import { postSteps } from './ui/post';
import { skinSteps } from './ui/bootSkins';
import { setupMain } from './ui/setup';
import { openSlide } from './ui/slide';
import { openWires } from './ui/wires';
import { buildKeyboard, quickBbs, QUICK_GAME, QUICK_MENU, QUICK_DOS, type QuickSet } from './ui/keyboard';
import { createMenu, type Page } from './ui/menu';
import { mainPage, helpPage, message, type App } from './ui/pages';
import { insertDiskPage, storePage, packsPage } from './ui/storePages';
import { productById } from './store';
import { diskNumberOf, ownsChapterDisk } from './diskgate';
import { openPanes } from './ui/panes';
import { getItem, setItem, removeItem } from './storage';
import { fixProfile, newProfile, noteStarted, SPEED_MS, type Membership, type Profile } from './profile';
import { finishTurn, glyphTurn, lockedAfterHelp, lockedLine } from './session';
import { startDaily, loadDaily, dailyCard, dayOfRun, streakLine, todayNumber } from './daily';
import { PREVIEW_GRANTS, claimStore, loadPrices, recoverPurchases, storeMembership, type Ledger, type Receipt } from './billing';
import { selectBilling } from './billing/index';
import { CHANNEL } from './billing/channel';
import { StripeBilling } from './billing/stripe';
import { applyGrants, effectiveBootScreen, effectiveClicks, effectiveCrt, effectivePhosphor, hintGate } from './entitlements';
import { BRAND, spaced } from './brand';
import { locknet } from './locknet';
import type { Challenge, Entitlements } from './locknet/api';
import { collectUndelivered, NOTHING, type Collected } from './locknet/collect';
import { clearSession, loadSession, loggedIn, session as locknetSession } from './locknet/session';
import { purchases, erasePurchases, loadPurchases } from './billing/proofs';
import { Verifier, VerifyRejected, verifierFromEnv, setSessionProvider } from './billing/verify';
import { forgetWeekly, loadWeekly, noteCommand, notePuzzle, saveWeekly, savedWeekly, submitWeekly, tidyWinLines, weeklyFor, type WeeklySave } from './locknet/weekly';
import { inboxPage, unreadOf, bootMailLine } from './ui/mailPages';
import { dosExtras } from './engine/extras';
import { unsealStep, type UnsealResult } from './engine/glyphs';
import { syncMail } from './engine/mailstate';
import { syncAchievements } from './engine/achievements';
import { BOOK } from './engine/mailbook';
import { dayNumber } from './engine/mail';
import { atStep, bbsStart, bbsStep, bbsPrompt, type AtResult, type BbsState } from './eggs/bbs';
import { playTimed } from './ui/eggs/bbs';
import { runFall } from './ui/eggs/fall';
import { byId, isOn, markHelped, trainerStep, type TrainerResult } from './eggs/cheats';
import { newNarrator, remark } from './eggs/narrator';
import { boing, kazoo, slideWhistle } from './eggs/sillysound';
import { meltOld, wrapWords } from './ui/eggs/melt';
import { idleTracker, SAVER_IDLE_MS } from './eggs/idle';
import { startSaver } from './ui/eggs/saver';
import { nextGenericHint } from './eggs/hints';
import { saverLine } from './engine/saver';
import { degaussReady, lineNoise, mhzText, pickupDue, printMs, retroStep, type RetroResult } from './eggs/retro';
import { degaussHum, lineCrackle, relayClick, testChord, printerLine, paperTear, pianoNote } from './eggs/retrosound';
import { POWER_KEY, readPower, scandiskDue, scandiskLines, shutdownLines, SAFE_TEXT, type PowerLog } from './eggs/power';
import { sndStart, sndStep, sndPrompt, type SndState } from './eggs/sndsetup';
import { runDefrag } from './ui/eggs/defrag';
import { showCodeWheel } from './ui/eggs/codewheel';
import { showTracker } from './ui/eggs/tracker';
import { showCracktro } from './ui/eggs/cracktro';
import { driveAStep, startDisk0, type DriveAResult } from './disk0';
import { freq, keyNote } from './eggs/tracker';
import { runPrinter } from './ui/eggs/printer';
import { reportLines, sheet } from './eggs/printer';
import type { PrintJob } from './engine/dos';
import { askQuestion, badgerStart, badgerStep, BADGER_PROMPT, type BadgerState, type Question } from './eggs/codewheel';
import { showBoss } from './ui/eggs/boss';

// What's on screen: the boot sequence, the main menu, the game, the DOS
// prompt, or the hidden PANES desktop.
type Mode = 'boot' | 'menu' | 'game' | 'dos' | 'panes';

// Never rename these keys: players would lose their saves.
const RUN_KEY = 'lockdown.save.v1';
const PROFILE_KEY = 'lockdown.profile.v1';
/** A daily disk in progress, kept apart from the story save so a reload can resume it. */
const DAILY_KEY = 'doscape.daily.v1';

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
/** The story run, set aside while the daily disk is played (it comes back when the menu does). */
let stash: State | null = null;
/** An unfinished daily disk (today's or one from the archive), resumed when that day is played again. */
let savedDaily: State | null = null;
/** The LOCKNET weekly challenge, while it is the run on screen (it has its own save and transcript; see src/locknet/weekly.ts). */
let weekly: WeeklySave | null = null;
let profile: Profile = newProfile();
let cwd: string[] = [];
/** The board's session while the modem is connected: it owns the whole prompt. */
let bbs: BbsState | null = null;
let busy = false;
let skip = false;
let puzzleOpen = false;
// The retro touches (src/eggs/retro.ts). For this session only: TURBO always starts on.
let turbo = true;
let lastDegauss: number | null = null;
/** Lines typed on the board in this call, and whether somebody has already picked up the phone this session. */
let bbsTurns = 0;
let pickupSpent = false;
let boss: { close(): void } | null = null;
/** SNDSETUP while it is asking: like the board, it owns the prompt. */
let sndset: SndState | null = null;
/** BADGER.EXE while it asks its copy protection question. */
let badger: BadgerState | null = null;
/** The question BADGER.EXE asks, kept until it is answered (leaving to find the wheel must not change it). */
let badgerQ: Question | null = null;
/** Switched on and not shut down yet, and when SCANDISK last ran at start-up (src/eggs/power.ts). */
let power: PowerLog = { on: false, scan: null };
const savePower = () => setItem(POWER_KEY, JSON.stringify(power));
const history: string[] = [];
let histIdx = 0;
let setQuick: (q: QuickSet) => void = () => {};

// ── Saving ──────────────────────────────────────────────────────────────
function saveRun() {
  if (weekly) { saveWeekly(weekly); return; } // the weekly challenge never overwrites the story save
  if (isDisk0Chapter(run?.chapter)) return; // Disk 0 is played in one sitting: never saved, never over the story
  if (run?.chapter === DAILY_CHAPTER) { // the daily disk never overwrites the story save
    if (run.mode === 'won') { savedDaily = null; removeItem(DAILY_KEY); }
    else { savedDaily = run; setItem(DAILY_KEY, JSON.stringify(run)); }
    return;
  }
  if (run) setItem(RUN_KEY, JSON.stringify(run));
  else removeItem(RUN_KEY);
}
function saveProfile() {
  // An achievement, once earned, is kept in the profile: it never goes away if the records change.
  try { syncAchievements(profile); } catch { /* a damaged save must still be saved */ }
  if (protectedWeb) purchases.saveBalance(profile.tokens.paid);
  setItem(PROFILE_KEY, JSON.stringify(protectedWeb
    ? { ...profile, owned: [], member: null, tokens: { ...profile.tokens, paid: 0 } }
    : profile));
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
  await Promise.all([loadSession(), loadWeekly(), loadPurchases()]); // LOCKNET: the login and the weekly run, if any
  if (protectedWeb) purchases.restore(profile, Date.now());
  // Purchases made while logged in to LOCKNET are attached to that account (and come back on any device).
  setSessionProvider(() => {
    const s = locknetSession();
    return s && loggedIn() ? { accountId: s.accountId, token: s.token } : null;
  });
  try {
    const d = JSON.parse((await getItem(DAILY_KEY)) ?? 'null') as State | null;
    savedDaily = d && d.v === 1 && d.chapter === DAILY_CHAPTER && d.mode !== 'won' && dayOfRun(d) > 0 ? d : null;
  } catch { savedDaily = null; }
}

// ── Look and sound ──────────────────────────────────────────────────────
function applySettings() {
  const st = profile.settings;
  document.documentElement.dataset.phosphor = effectivePhosphor(profile);
  document.body.classList.toggle('crtfx', effectiveCrt(profile));
  document.body.classList.toggle('noscan', !st.scanlines);
  if (run) run.sound = st.sound;
  if (!st.sound) drives.quiet(0.3);
  showCheats();
}
/** Is this cheat working right now? Never in the daily disk or the weekly challenge, which are the same for everyone. */
const cheating = (id: string) => isOn(profile, id) && !(mode === 'game' && (weekly || run?.chapter === DAILY_CHAPTER));
/** The trainer toys that change the look of the screen. Called whenever the screen changes hands. */
function showCheats() {
  document.body.classList.toggle('ch-flip', cheating('flip'));
  document.body.classList.toggle('ch-melt', cheating('melt'));
  document.body.classList.toggle('ch-cga', cheating('cga'));
  document.body.classList.toggle('ch-inv', cheating('inv'));
  document.body.classList.toggle('ch-bar', cheating('bar'));
}
const narrator = newNarrator();
const snd = (k: Parameters<typeof beep>[0]) => { if (profile.settings.sound) beep(k, effectiveClicks(profile)); };
const modemSnd = (k: ModemSound, digits?: string) => { if (profile.settings.sound) modem(k, digits); };

// ── Mail ────────────────────────────────────────────────────────────────
/** Today for the mail (see syncMail): the first day is set, and a clock that goes back never takes mail away. */
const mailToday = () => syncMail(profile.mail, BOOK, dayNumber(new Date()));

/** A line under the win screen when the win also met a challenge from the mail. */
function mailMetLines(met: string[]): Line[] {
  if (!met.length) return [];
  return [{ text: '', kind: 'text' }, { text: `${BRAND.net} MAIL: ${met.length === 1 ? 'a challenge' : met.length + ' challenges'} met. See your inbox.`, kind: 'sys' }];
}

/** Open one page on its own, with no main menu under it. The page says where leaving it goes. */
function openAlone(page: Page) {
  menu.close();
  activeMenu = menu;
  mode = 'menu';
  setQuick(QUICK_MENU);
  setInput('');
  updateStatus();
  menu.open(page);
}

/**
 * The mail program, started from the DOS prompt or from PANES. Back or ESC from the inbox goes back to where it
 * was started from: the same C:\> prompt (same folder), or the PANES desktop. (The main menu's own Mail item opens
 * the inbox over the menu instead, so it goes back to the menu.)
 */
function openMail(from: 'dos' | 'panes') {
  openAlone(inboxPage(app, 0, { onLeave: from === 'dos' ? backToDos : backToPanes }));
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
  showCheats();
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
  setPrompt(mode === 'game' && run ? promptFor(run) : mode === 'dos' ? (bbs ? bbsPrompt(bbs, profile.door) : sndset ? sndPrompt(sndset) : badger ? BADGER_PROMPT : promptOf(cwd)) : '');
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
    const ms = printMs(charMs, turbo);
    if (skip || reduced || ms === 0 || !line.text) {
      el.textContent = line.text;
    } else {
      for (let i = 1; i <= line.text.length; i += 2) {
        if (skip) break;
        el.textContent = line.text.slice(0, i + 1);
        scrollDown();
        await sleep(ms);
      }
      el.textContent = line.text;
      if (line.kind === 'title') snd('title');
    }
    if (cheating('melt')) wrapWords(el);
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
    rnd: run?.seed ? rngFor(run.seed, id).next : undefined, // a seeded run scrambles the same way every time
    start: run?.boards?.[id],
    onChange: (b: number[]) => {
      if (!run) return;
      run.boards = { ...run.boards, [id]: b };
      saveRun();
    },
    onClose: () => {
      puzzleOpen = false;
      void print([{ text: `You step back from the ${cfg.step_back}.`, kind: 'dim' }]).then(focus);
    },
    onSolved: () => {
      puzzleOpen = false;
      if (!run) return;
      const was: string = run.mode;
      if (run.boards) { delete run.boards[id]; if (!Object.keys(run.boards).length) delete run.boards; }
      if (weekly) notePuzzle(weekly, id);
      else if (run.chapter !== DAILY_CHAPTER) markHelped(profile, run);
      const lines = solvePuzzle(run, id);
      // A puzzle can end the chapter, exactly like a typed command: record the win the same way.
      const wonWeekly = weekly ? weeklyTurn(was, lines) : false;
      const met: string[] = [];
      let changed = !weekly && finishTurn(profile, run, was, lines, met);
      lines.push(...mailMetLines(met));
      if (glyphTurn(profile, run, was, lines, !!weekly)) changed = true; // after every turn, not only a win
      if (changed) saveProfile();
      saveRun();
      void print(lines).then(() => (wonWeekly ? postWeekly() : undefined)).then(focus);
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
  // Switched on: if it was never shut down last time, a full start-up may begin with SCANDISK.
  power = readPower(await getItem(POWER_KEY));
  const scanNow = scandiskDue(power, Date.now());
  power.on = true;
  savePower();
  // The player's first day is the first power-on, whether or not the start-up is shown.
  mailToday();
  saveProfile();
  const full = profile.settings.startup;
  if (profile.settings.sound) {
    drives.powerOn();
    if (!full) { drives.quiet(2); if (isOn(profile, 'kazoo')) kazoo(); }
  }
  if (!reduced) {
    crt.classList.add('warm');
    setTimeout(() => crt.classList.remove('warm'), 700);
  }
  // Start-up set to SKIP: straight to the game's menu.
  if (!full) { screen.replaceChildren(); showMenu(); return; }
  // SAVE & EXIT in SETUP restarts the machine, like the real thing.
  while (await post()) { /* reboot */ }
  // Not shut down last time: check the pretend drive first (any key or tap prints the rest).
  if (scanNow) {
    await scandisk(true);
    power.scan = Date.now();
    savePower();
    addLine('text', '');
  }
  // You've got mail: said once, after the self test.
  const unread = unreadOf(app);
  if (unread > 0) { addLine('sys', bootMailLine(unread)); snd('post'); }
  // Like a real PC: it stops at the prompt and you start the game yourself.
  addLine('text', `Type ${BRAND.exe} and press ENTER to play.`);
  addLine('dim', 'To skip all this next time: Settings > Start-up.');
  addLine('dim', streakLine(profile, Date.now()));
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
  for (const st of skinSteps(postSteps(cols, bios), effectiveBootScreen(profile))) {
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
      if (isOn(profile, 'kazoo') && st.sfx !== 'seek') {
        if (st.sfx === 'beep') kazoo(); else if (st.sfx === 'floppy') boing(st.from); else slideWhistle(st.from);
      } else if (st.sfx === 'beep') snd('post');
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

/** Leave the daily disk, if it is what is being played, and bring the story run back. */
function endDaily() {
  if (weekly) { saveRun(); weekly = null; run = stash; stash = null; return; } // the weekly challenge is set aside like the daily
  if (!isSideChapter(run?.chapter)) return;
  saveRun(); // keeps an unfinished daily for next time (Disk 0 is not kept)
  run = stash;
  stash = null;
}

function showMenu() {
  endDaily();
  mode = 'menu';
  activeMenu = menu;
  if (run) saveRun();
  menu.close();
  menu.open(mainPage(app));
  if (billingNotice) { const n = billingNotice; billingNotice = null; menu.open(message(app, n.title, n.lines)); }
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
  // NIGHT VISION lights a dark room before it is first described (the run is then a helped one).
  if (!weekly && run.chapter !== DAILY_CHAPTER && cheating('see') && nightVision(run)) { markHelped(profile, run); saveRun(); }
  await print(intro(run));
  focus();
}

/**
 * The disk for chapter n is not in the drive (never bought, or a membership that has run out): show the
 * "insert disk" page, with the store a step away, instead of starting or resuming it. True if it did.
 */
function refuseWithoutDisk(n: number, again: () => void): boolean {
  if (ownsChapterDisk(profile, n)) return false;
  showMenu();
  menu.open(insertDiskPage(app, diskNumberOf(n), n, again));
  return true;
}

function beginChapter(n: number, classic = false, after?: State) {
  if (refuseWithoutDisk(n, () => beginChapter(n, classic, after))) return;
  // A random layout, unless CLASSIC (seed 0, layout A, puzzles scrambled by chance as they always were).
  // Carrying on from a finished chapter (`after`) keeps its layout, so what it told you is still true.
  const seed = classic ? 0 : after ? continuationSeed(after, n, Math.random()) : 1 + Math.floor(Math.random() * 2_000_000_000);
  run = startChapter(n, Date.now(), seed);
  run.sound = profile.settings.sound;
  noteStarted(profile, n);
  saveRun();
  saveProfile();
  void enterGame();
}

function beginDaily(day = todayNumber(Date.now())) {
  if (run && !isSideChapter(run.chapter)) stash = run;
  // The same day left unfinished (closed, reloaded, or MENU) carries on where it was.
  if (savedDaily && dayOfRun(savedDaily) === day) { loadDaily(day, day === todayNumber(Date.now())); run = savedDaily; }
  else run = startDaily(day);
  run.sound = profile.settings.sound;
  void enterGame();
}

/** Start (or resume) this week's LOCKNET challenge: its chapter and seed, kept apart from the story. */
function beginWeekly(c: Challenge) {
  if (refuseWithoutDisk(c.chapter, () => beginWeekly(c))) return; // the weekly chapter can be on a disk the player does not have
  if (run && !weekly && !isSideChapter(run.chapter)) stash = run;
  weekly = weeklyFor(c, savedWeekly());
  run = weekly.run;
  run.sound = profile.settings.sound;
  repairRun(run);
  saveRun();
  void enterGame();
}

/** After a turn of the weekly challenge: if it was just won, tidy the win screen. True if so. */
function weeklyTurn(was: string, lines: Line[]): boolean {
  if (!weekly || was === 'won' || (run!.mode as string) !== 'won') return false;
  tidyWinLines(lines);
  return true;
}

/** The weekly run is won: send its score to LOCKNET and say how it went. */
async function postWeekly() {
  if (!weekly) return;
  const w = weekly;
  const lines = await submitWeekly(locknet, w);
  saveWeekly(w);
  if (lines.length) await print(lines);
}

function continueGame() {
  if (!run) return;
  if (isDisk0Chapter(run.chapter)) { endDaily(); toDos(); return; } // back to the prompt it was run from
  if (run.chapter === DAILY_CHAPTER || weekly) { showMenu(); return; }
  const ch = run.chapter ?? 1;
  if (run.mode === 'won') {
    // A helped win records nothing, so it cannot open the next chapter (CHAPTER SKIP can, from the menu).
    if (lockedAfterHelp(profile, run)) { void print([{ text: lockedLine(run), kind: 'dim' }]); return; }
    if (ch < LAST_CHAPTER) beginChapter(ch + 1, false, run);
    else { showMenu(); menu.open(insertDiskPage(app, diskNumberOf(ch) + 1)); }
  } else if (!refuseWithoutDisk(ch, continueGame)) void enterGame(); // a save in a chapter whose disk has lapsed asks for it
}

/** The quick-key row for the DOS prompt: the board's commands while the BBS has the prompt, else the DOS ones. */
const quickFor = (): QuickSet => (bbs ? quickBbs(bbs.screen, profile.door.pending) : QUICK_DOS);

function toDos(clear = true) {
  menu.close();
  mode = 'dos';
  bbs = null;
  sndset = null;
  badger = null;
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
  // The daily disk's result card can be copied.
  if (run.mode === 'won' && run.chapter === DAILY_CHAPTER && cmd.toLowerCase() === 'copy') {
    const card = dailyCard(run);
    addLine('text');
    addLine('echo', `${ps.textContent}${cmd}`);
    if (await app.copy(card)) await print([{ text: 'RESULT COPIED TO THE CLIPBOARD.', kind: 'sys' }]);
    else await print([{ text: 'CLIPBOARD NOT AVAILABLE. COPY THE RESULT FROM THE SCREEN:', kind: 'sys' }, { text: card, kind: 'title' }]);
    return;
  }
  // Chapter finished: ENTER (or anything) moves on.
  if (run.mode === 'won') { continueGame(); return; }
  if (!cmd) return;
  addLine('text');
  addLine('echo', `${ps.textContent}${cmd}`);
  run.sound = profile.settings.sound;
  const was: string = run.mode;
  // The daily disk is the free daily puzzle: its hints never cost a token.
  // (and in the weekly challenge, whose replay on LOCKNET has no token gate)
  // Disk 0 too: a secret level never asks for a token.
  const gate = isSideChapter(run.chapter) || weekly ? undefined : hintGate(profile, Date.now(), saveProfile, run);
  const sent = weekly ? noteCommand(weekly, cmd) : cmd; // the weekly challenge records exactly what the engine is given
  if (!weekly && run.chapter !== DAILY_CHAPTER) markHelped(profile, run);
  const hinted = run.hints;
  const lines = step(run, sent, Date.now(), { hintGate: gate, helpers: { see: cheating('see'), freeze: cheating('freeze') } });
  if (profile.settings.sound !== run.sound) { profile.settings.sound = run.sound; saveProfile(); }
  const wonWeekly = weekly ? weeklyTurn(was, lines) : false;
  const met: string[] = [];
  let changed = !weekly && finishTurn(profile, run, was, lines, met);
  lines.push(...mailMetLines(met));
  if (glyphTurn(profile, run, was, lines, !!weekly)) changed = true; // after every turn, not only a win
  if (changed) saveProfile();
  saveRun();
  const bad = lines.some((l) => l.kind === 'alert');
  // Only while exploring: not over a quiz, a win or a puzzle that is about to open.
  if (cheating('rude') && run.mode === 'play' && !lines.some((l) => l.text.startsWith('\u0000'))) {
    const said = remark(narrator, { hint: run.hints > hinted, bad });
    if (said) lines.push(said);
  }
  snd(bad ? 'error' : 'enter');
  if (bad && !reduced) {
    crt.classList.remove('shake');
    void crt.offsetWidth;
    crt.classList.add('shake');
  }
  await print(lines);
  if (wonWeekly) await postWeekly();
}

/** One line typed while the modem is connected: it goes to the board, not to DOS. */
async function runBbs(text: string) {
  if (!bbs) return;
  addLine('echo', `${bbsPrompt(bbs, profile.door)}${text}`);
  const r = bbsStep(bbs, text, { door: profile.door, now: Date.now() });
  bbs = r.hangup ? null : r.state;
  if (r.door) { profile.door = r.door; saveProfile(); }
  setQuick(quickFor()); // the board's keys, or the DOS ones again after hanging up
  snd('enter');
  await print(r.lines, 0);
  if (r.hangup) addLine('text', '');
  else if (pickupDue(++bbsTurns, pickupSpent, Math.random)) await pickedUp();
  refreshPrompt();
}

/** Somebody picked up the phone downstairs: junk on the line, then the modem gives up. Once a session at most. */
async function pickedUp() {
  pickupSpent = true;
  bbs = null;
  setQuick(quickFor());
  if (profile.settings.sound) lineCrackle();
  const instant = reduced || profile.settings.speed === 'instant';
  busy = true;
  skip = false;
  crt.classList.add('busy');
  try {
    await playTimed(lineNoise(screenSize().cols, Math.random), { print: (l) => { addLine(l.kind, l.text); scrollDown(); }, instant, aborted: () => skip });
  } finally {
    skip = false;
    busy = false;
    crt.classList.remove('busy');
  }
  addLine('text', '');
  scrollDown();
}

/** The shop answered the modem: Mail order opens over the DOS prompt, and leaving it hangs up. */
function openShop() {
  openAlone(storePage(app, () => {
    addLine('text', 'NO CARRIER');
    addLine('text', '');
    backToDos();
  }));
}

/** An AT command: the modem answers. Dialling the board's number connects to it, and the shop's opens Mail order. */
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
    if (at.connect === 'shop') { openShop(); return; } // not a secret: the number is printed in plain sight
    const s = bbsStart(profile.name);
    bbs = s.state;
    bbsTurns = 0;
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

/** UNSEAL <word>: a wrong word is refused; the right one plays the ending, a line at a time (any key or tap prints the rest). */
async function runUnseal(text: string, r: UnsealResult) {
  addLine('echo', `${promptOf(cwd)}${text}`);
  snd('enter');
  if (!r.seq) {
    await print(r.lines, 0);
    addLine('text', '');
    refreshPrompt();
    return;
  }
  if (r.changed) saveProfile(); // kept before the ending plays, so closing the game halfway still counts
  const instant = reduced || profile.settings.speed === 'instant';
  busy = true;
  skip = false;
  crt.classList.add('busy');
  try {
    await playTimed(r.seq, { print: (l) => { addLine(l.kind, l.text); scrollDown(); }, instant, aborted: () => skip });
  } finally {
    skip = false;
    busy = false;
    crt.classList.remove('busy');
  }
  addLine('text', '');
  refreshPrompt();
  scrollDown();
}

/** TRAINER: try a code, or switch a cheat that was found. */
async function runTrainer(text: string, r: TrainerResult) {
  addLine('echo', `${promptOf(cwd)}${text}`);
  if (r.changed) {
    saveProfile();
    showCheats();
    if (r.on === 'melt') { // start with what is already on the screen
      for (const el of Array.from(screen.children)) wrapWords(el as HTMLElement);
      requestAnimationFrame(() => requestAnimationFrame(() => meltOld(screen)));
    }
  }
  if (r.on === 'kazoo' && profile.settings.sound) kazoo(); else snd(r.on ? 'title' : 'enter');
  await print(r.lines, 0);
  addLine('text', '');
  refreshPrompt();
  scrollDown();
}

async function runDos(text: string) {
  if (bbs) { await runBbs(text); return; }
  if (sndset) { await runSndSetup(text); return; }
  if (badger) { await runBadger(text); return; }
  const at = atStep(text);
  if (at) { await runModem(text, at); return; }
  const unseal = unsealStep(profile, text);
  if (unseal) { await runUnseal(text, unseal); return; }
  const trainer = trainerStep(profile, text);
  if (trainer) { await runTrainer(text, trainer); return; }
  const retro = retroStep(text, turbo);
  if (retro) { await runRetro(text, retro); return; }
  const driveA = driveAStep(text, profile.secrets);
  if (driveA) { await runDriveA(text, driveA); return; }
  const prompt = promptOf(cwd);
  addLine('echo', `${prompt}${text}`);
  const res = dosStep(cwd, text, new Date(), dosExtras(profile));
  cwd = res.cwd;
  if (res.cls) screen.replaceChildren();
  snd(res.lines.some((l) => l.text === 'Bad command or file name') ? 'error' : 'enter');
  await print(res.lines, 0);
  if (res.lines.length) addLine('text', '');
  refreshPrompt();
  if (res.print) await printOut(res.print);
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
    if (res.launch === 'defrag') await defrag();
    if (res.launch === 'scandisk') { await scandisk(false); addLine('text', ''); refreshPrompt(); }
    if (res.launch === 'sndsetup') {
      const s = sndStart();
      sndset = s.state;
      await print(s.lines, 0);
      refreshPrompt();
    }
    if (res.launch === 'shutdown') await shutdown();
    if (res.launch === 'badger') {
      badgerQ ??= askQuestion(Math.random);
      const s = badgerStart(badgerQ);
      badger = s.state;
      await print(s.lines, 0);
      refreshPrompt();
    }
    if (res.launch === 'codewheel') await codeWheel();
    if (res.launch === 'tracker') await tracker();
  }
}

/** The cover disk in drive A: (src/disk0.ts): list it, read its NFO, or run a level (the crack intro, then that level). */
async function runDriveA(text: string, r: NonNullable<DriveAResult>) {
  addLine('echo', `${promptOf(cwd)}${text}`);
  if (profile.settings.sound) drives.floppy();
  if (!reduced) { busy = true; await sleep(600); busy = false; }
  await print(r.lines, 0);
  if (!r.run) { addLine('text', ''); refreshPrompt(); scrollDown(); return; }
  busy = true;
  let go = false;
  try {
    go = await showCracktro(crt, { sound: profile.settings.sound, reduced });
  } finally {
    busy = false;
    setInput('');
  }
  if (go) { beginDisk0(r.run); return; }
  addLine('text', '');
  refreshPrompt();
  scrollDown();
  focus();
}

/** Disk 0: set the story run aside, like the daily disk, and play one of its secret levels. */
function beginDisk0(chapter: number) {
  if (run && !weekly && !isSideChapter(run.chapter)) stash = run;
  run = startDisk0(Date.now(), chapter);
  run.sound = profile.settings.sound;
  void enterGame();
}

/** One line typed at BADGER.EXE's copy protection prompt. */
async function runBadger(text: string) {
  if (!badger) return;
  addLine('echo', `${BADGER_PROMPT}${text}`);
  const r = badgerStep(badger, text, byId('inv')?.code ?? '');
  badger = r.state;
  snd(r.failed ? 'error' : r.passed ? 'title' : 'enter');
  await print(r.lines, 0);
  if (r.passed) badgerQ = null;
  if (r.wheel) await codeWheel();
  if (!badger) addLine('text', '');
  refreshPrompt();
  scrollDown();
}

/** PRINT: the sheet comes out of the dot-matrix printer, to share as a picture or tear off. */
async function printOut(job: PrintJob) {
  const now = new Date();
  const page = sheet(job.title, job.lines ?? reportLines(profile, now), now);
  busy = true;
  try {
    await runPrinter(crt, {
      reduced: reduced || profile.settings.speed === 'instant',
      lines: page.lines,
      fileName: 'doscape-printout.png',
      title: `${BRAND.game} printout`,
      line: (ms) => { if (profile.settings.sound) printerLine(ms); },
      tear: () => { if (profile.settings.sound) paperTear(); },
    });
  } finally {
    busy = false;
    setInput('');
  }
  if (page.jammed) addLine('sys', 'The rest of the file jammed in the printer.');
  refreshPrompt();
  scrollDown();
  focus();
}

/** The code wheel from BADGER'S CASTLE's box, over the monitor until it is put back. */
async function codeWheel() {
  busy = true;
  try {
    await showCodeWheel(crt, { reduced, tick: () => snd('key') });
  } finally {
    busy = false;
    setInput('');
  }
  refreshPrompt();
  scrollDown();
  focus();
}

/** BLIPTRAK, the music tracker in C:\SOUND, over the monitor until it is left. */
async function tracker() {
  busy = true;
  try {
    await showTracker(crt, { sound: profile.settings.sound, tick: () => snd('key') });
  } finally {
    busy = false;
    setInput('');
  }
  refreshPrompt();
  scrollDown();
  focus();
}

/** Print timed lines (SCANDISK, SHUTDOWN): any key or tap prints the rest at once. */
async function playLines(seq: Parameters<typeof playTimed>[0]) {
  const instant = reduced || profile.settings.speed === 'instant';
  const was = busy;
  busy = true;
  skip = false;
  crt.classList.add('busy');
  try {
    await playTimed(seq, { print: (l) => { addLine(l.kind, l.text); scrollDown(); }, instant, aborted: () => skip });
  } finally {
    skip = false;
    busy = was;
    crt.classList.remove('busy');
  }
}

/** SCANDISK: a joke check of the pretend drive, with the disk chattering. */
async function scandisk(dirty: boolean) {
  if (profile.settings.sound) drives.seek(reduced || profile.settings.speed === 'instant' ? 400 : 4500);
  await playLines(scandiskLines(dirty));
}

/** One line typed while SNDSETUP is asking. */
async function runSndSetup(text: string) {
  if (!sndset) return;
  addLine('echo', `${sndPrompt(sndset)}${text}`);
  const r = sndStep(sndset, text, profile.settings.sound);
  sndset = r.state;
  snd('enter');
  await print(r.lines, 0);
  if (r.test) {
    if (profile.settings.sound) testChord();
    if (!reduced) { busy = true; await sleep(1000); busy = false; }
    await print(r.after ?? [], 0);
  }
  if (!sndset) addLine('text', '');
  refreshPrompt();
  scrollDown();
}

/** SHUTDOWN: save, park the heads, then the famous last screen. Any key or tap switches the PC off. */
async function shutdown() {
  saveRun();
  saveProfile();
  power.on = false;
  savePower();
  mode = 'boot';
  updateStatus();
  setPrompt('');
  await playLines(shutdownLines());
  if (profile.settings.sound) drives.quiet(1.2);
  if (!reduced) await sleep(900);
  screen.replaceChildren();
  const safe = document.createElement('div');
  safe.className = 'eg-safe';
  safe.setAttribute('role', 'status');
  for (const t of SAFE_TEXT) {
    const p = document.createElement('p');
    p.textContent = t;
    safe.appendChild(p);
  }
  crt.appendChild(safe);
  if (!reduced) await sleep(400); // a stray key from typing SHUTDOWN must not switch it off at once
  await anyKey();
  safe.remove();
  skip = false;
  cwd = []; // a fresh start begins at C:\
  await boot();
}

/** TURBO or DEGAUSS typed at the prompt: the same as the buttons on the case and the monitor. */
async function runRetro(text: string, r: RetroResult) {
  addLine('echo', `${promptOf(cwd)}${text}`);
  if (r.turbo !== undefined) setTurbo(r.turbo);
  else if (!r.degauss) snd('enter');
  if (r.degauss) degauss();
  await print(r.lines, 0);
  if (r.lines.length) addLine('text', '');
  refreshPrompt();
}

/** DEFRAG: tidy the pretend drive, over the whole monitor. Any key or tap stops it. */
async function defrag() {
  busy = true;
  try {
    const { cols, rows } = screenSize();
    await runDefrag(crt, {
      cols, rows, reduced,
      title: `${BRAND.dos} Disk Optimizer`,
      chatter: (ms) => { if (profile.settings.sound) drives.seek(ms); },
    });
  } finally {
    busy = false;
    skip = false;
    setInput('');
  }
  refreshPrompt();
  scrollDown();
  focus();
}

// ── The case and monitor buttons, and the boss key ─────────────────────
function setTurbo(on: boolean) {
  turbo = on;
  $('mhz').textContent = mhzText(on);
  $('turbo').setAttribute('aria-pressed', String(on));
  snd('key');
}

/** Degauss: thunk, wobble and a colour swirl. Again too soon and the relay only clicks. */
function degauss() {
  const now = Date.now();
  if (!degaussReady(lastDegauss, now)) { if (profile.settings.sound) relayClick(); return; }
  lastDegauss = now;
  if (profile.settings.sound) degaussHum();
  const swirl = document.createElement('div');
  swirl.className = 'eg-swirl';
  crt.appendChild(swirl);
  crt.classList.remove('eg-degauss');
  void crt.offsetWidth;
  crt.classList.add('eg-degauss');
  setTimeout(() => { swirl.remove(); crt.classList.remove('eg-degauss'); }, 1100);
}

/** The boss key: a dull spreadsheet, at once. Any key or tap puts everything back. Not at boot, and not twice. */
function bossKey() {
  if (boss || mode === 'boot') return;
  const { cols, rows } = screenSize();
  boss = showBoss(crt, { cols, rows: rows + 3 }, () => { boss = null; idle.touch(Date.now()); setTimeout(focus, 0); });
}

addEventListener('keydown', (e) => {
  if (e.key !== 'F9' || boss) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  bossKey();
}, true);
// The chin's buttons act on a click (so a keyboard can press them too), and never take the focus from the prompt.
for (const [id, act] of [['boss', bossKey], ['turbo', () => setTurbo(!turbo)], ['degauss', degauss]] as const) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => e.preventDefault());
  b.addEventListener('click', () => { act(); if (profile.settings.vibrate) navigator.vibrate?.(8); focus(); });
}

async function submit(text: string) {
  if (busy || puzzleOpen) return;
  const cmd = text.trim();
  if (cheating('melt')) meltOld(screen);
  if (cmd) { history.push(cmd); histIdx = history.length; }
  if (mode === 'game') await runGame(text);
  else if (mode === 'dos') await runDos(cmd);
  focus();
}

// ── The app object the menu pages talk to ───────────────────────────────
/**
 * Purchase receipts, kept apart from the profile like a store account: ERASE ALL DATA leaves them, so RESTORE PURCHASES can bring things back.
 * Beside them, the claim ids of hint packs being delivered (made at random and kept BEFORE the server is asked: see Ledger in src/billing.ts).
 */
const LEDGER_KEY = 'doscape.ledger.v1';
const CLAIMS_KEY = 'doscape.ledger.claims.v1';
const ledger: Ledger = {
  async load() { try { const r = JSON.parse((await getItem(LEDGER_KEY)) ?? '[]'); return Array.isArray(r) ? (r as Receipt[]) : []; } catch { return []; } },
  save(r) { setItem(LEDGER_KEY, JSON.stringify(r)); },
  ...claimStore(
    async () => {
      try {
        const c: unknown = JSON.parse((await getItem(CLAIMS_KEY)) ?? '{}');
        return c && typeof c === 'object' && !Array.isArray(c) ? (c as Record<string, string>) : {};
      } catch { return {}; }
    },
    (c) => setItem(CLAIMS_KEY, JSON.stringify(c)),
  ),
};

/** Real billing by channel (App Store, Google Play, Stripe, or none); the free preview in dev builds. */
const protectedWeb = CHANNEL === 'web' && !PREVIEW_GRANTS;
const verifier = verifierFromEnv(protectedWeb);
const billing = selectBilling({ channel: CHANNEL, preview: PREVIEW_GRANTS, ledger, verifier });

// Existing Checkout session ids are evidence to send to Stripe via LOCKNET, never grants.
// Never attach old guest purchases to a login or reissue a spent pack on migration.
const MIGRATED = 'doscape.proofs.migrated';
async function migrateWebReceipts() {
  if (!protectedWeb || !import.meta.env.VITE_ENTITLEMENT_PUBLIC_JWK || await getItem(MIGRATED)) return;
  const guest = new Verifier({ baseUrl: import.meta.env.VITE_LOCKNET_URL, session: () => null, requireProof: true });
  for (const r of await ledger.load()) {
    if (typeof r?.txn !== 'string' || !r.txn.startsWith('cs_') || productById(r.id)?.kind === 'tokens') continue;
    try {
      const v = await guest.verifyPurchase({ platform: 'stripe', transaction: r.txn, productId: r.id });
      applyGrants(profile, v.grants, Date.now());
    } catch (error) {
      if (!(error instanceof VerifyRejected) || error.message === 'rate_limited') return; // retry after reconnect
    }
  }
  setItem(MIGRATED, '1');
  applySettings();
}

let refreshing = false;
async function refreshPurchases() {
  if (refreshing || !verifier.configured || PREVIEW_GRANTS) return;
  refreshing = true;
  try {
    await migrateWebReceipts();
    await purchases.refresh(proof => verifier.refreshGuest(proof), () => profile, () => {
      saveProfile();
      applySettings();
    });
  } finally { refreshing = false; }
}

/** A message about an order that finished outside the shop (a Stripe return, an approved purchase), shown at the next menu. */
let billingNotice: { title: string; lines: string[] } | null = null;

/** Store housekeeping at start-up: show the store's prices, finish checkouts and purchases left over, and listen for more. */
async function startBilling() {
  void refreshPurchases();
  window.addEventListener('online', refreshPurchases);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshPurchases(); });
  void loadPrices(billing);
  const delivered = async () => {
    const ids = await recoverPurchases(billing, profile, Date.now(), saveProfile);
    if (!ids.length) return;
    applySettings();
    billingNotice = { title: 'DELIVERED', lines: ['Your order came through:', ...ids.map((id) => `  ${productById(id)?.title ?? id}`)] };
  };
  billing.onUpdate?.(() => { void delivered(); });
  void delivered();
  if (billing instanceof StripeBilling) {
    const r = await billing.handleReturn(location.search);
    if (!r) return;
    if (r.status !== 'error' || !r.retry) window.history.replaceState(null, '', location.pathname); // keep the address when a reload should retry
    if (r.status === 'cancelled') billingNotice = { title: 'NOT ORDERED', lines: ['The payment was cancelled. Nothing was charged.'] };
    else if (r.status === 'error') billingNotice = { title: 'NOT ORDERED', lines: [r.message] };
    else {
      applyGrants(profile, r.grants, Date.now());
      saveProfile();
      await r.commit();
      applySettings();
      const title = productById(r.productId)?.title ?? r.productId;
      billingNotice = r.delivery === 'account_only'
        // Paid for while logged in to LOCKNET, and this device is not: the tokens wait for that account (Sync purchases collects them).
        ? { title: 'PAID', lines: [`${title} is paid for and belongs to your ${BRAND.net} account.`, '', `Log in to ${BRAND.net}, then choose Sync purchases to receive it.`] }
        : r.delivery === 'already_delivered'
          ? { title: 'DELIVERED', lines: [`${title} was already delivered: its tokens went to a device that asked first.`] }
          : { title: 'DELIVERED', lines: [`${title} is now in your collection.`] };
    }
  }
}

/** Collect the hint packs the logged-in LOCKNET account paid for and never received (src/locknet/collect.ts). Nothing happens when nobody is logged in. */
async function collectTokens(ent?: Entitlements): Promise<Collected> {
  const s = locknetSession();
  if (!locknet || !s || !loggedIn()) return NOTHING;
  const e = ent ?? await locknet.getEntitlements();
  return collectUndelivered({ accountId: s.accountId, api: locknet, ledger, undelivered: e.undelivered, profile: () => profile, save: saveProfile });
}

/** What this device's own store receipts vouch for, apart from what LOCKNET's account record says (see storeMembership). */
async function heldMembership(): Promise<Membership | null> {
  if (protectedWeb || (!PREVIEW_GRANTS && import.meta.env.VITE_ENTITLEMENT_PUBLIC_JWK)) {
    return purchases.held(locknetSession()?.accountId);
  }
  return storeMembership(await ledger.load(), Date.now(), locknetSession()?.accountId);
}

const app: App = {
  billing,
  collectTokens,
  heldMembership,
  menu,
  get profile() { return profile; },
  run: () => run,
  device,
  now: () => new Date(),
  continueGame,
  startChapter: beginChapter,
  startDaily: beginDaily,
  startWeekly: beginWeekly,
  savedDaily: () => savedDaily,
  toDos,
  saveProfile,
  applySettings,
  eraseAll() {
    removeItem(RUN_KEY);
    removeItem(PROFILE_KEY);
    erasePurchases();
    removeItem(DAILY_KEY); // (the purchase ledger is kept, so Restore purchases still works)
    forgetWeekly();
    clearSession(); // the LOCKNET login is data on this device too; the account itself is untouched
    weekly = null;
    profile = newProfile();
    run = null;
    stash = null;
    savedDaily = null;
    applySettings();
    menu.close();
    menu.open(mainPage(app));
    menu.open(message(app, 'ERASED', ['All data has been erased.']));
  },
  importData(p, r, d) {
    profile = p;
    run = r;
    if (run && !run.chapter) run.chapter = 1;
    if (d !== undefined) { // a cloud save also carries the daily disk in progress
      savedDaily = d && d.chapter === DAILY_CHAPTER && d.mode !== 'won' && dayOfRun(d) > 0 ? d : null;
      if (savedDaily) setItem(DAILY_KEY, JSON.stringify(savedDaily)); else removeItem(DAILY_KEY);
    }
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
  if (!input.value) return;
  // PIANO KEYS (the CABBAGE toy): the key just typed plays its note instead of the click.
  const note = cheating('keys') ? keyNote(input.value.slice(-1)) : null;
  if (note && profile.settings.sound) pianoNote(freq(note));
  else snd('key');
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
  if ((mode !== 'dos' && mode !== 'game') || puzzleOpen || busy || boss) { idle.touch(Date.now()); return; }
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
  void startBilling();
  // Hand over from the loading screen in index.html once everything is in.
  await window.__loader?.finish();
  return boot();
});
