// The pages of the main menu: MAIN, CHAPTERS, PROGRESS, SETTINGS, USER,
// HELP and ABOUT, plus yes/no and message boxes.

import { CHEATS, foundCheats, isOn } from '../eggs/cheats';
import type { Menu, Page, Item } from './menu';
import { CHAPTER_META, LAST_CHAPTER } from '../engine/chapters';
import { statusFor, fmtTime, type State } from '../engine/game';
import {
  isUnlocked, chaptersDone, exportCode, importCode, keepPurchases, SPEEDS, PHOSPHORS, SECRETS,
  type Membership, type Profile,
} from '../profile';

import { chooseRun, dailyPage, layoutsSeen } from './dailyPages';
import { streakLine, streakToday } from '../daily';
import { storePage, badgeLines, insertDiskPage } from './storePages';
import { gateOf } from '../diskgate';
import { lockedAfterHelp } from '../session';
import { cosmeticItems, screenPage, themeName } from './cosmeticSettings';
import { ALL_PHOSPHORS, effectivePhosphor, hasTheme, isSupporter } from '../entitlements';
import type { Billing } from '../billing';
import type { Challenge, Entitlements } from '../locknet/api';
import type { Collected } from '../locknet/collect';
import { locknetEnabled } from '../locknet';
import { loggedIn, session } from '../locknet/session';
import { locknetPage, openWeekly } from './locknetPages';
import { inboxPage, unreadOf, menuMailLine, newMailText, newLabel } from './mailPages';
import { achievements, unlockedCount } from '../engine/achievements';
import { glyphCounts } from '../engine/glyphs';
import { solvedCount } from '../engine/mailstate';
import { BOOK } from '../engine/mailbook';
import { legalItems } from './legalLinks';
import { BRAND as B } from '../brand';

export interface App {
  menu: Menu;
  profile: Profile;
  billing: Billing;
  /**
   * Collect the hint packs the logged-in LOCKNET account paid for and never received, and add their tokens to the profile
   * (already saved when it resolves). Does nothing when nobody is logged in. Pass the entitlements if they were just fetched.
   */
  collectTokens(ent?: Entitlements): Promise<Collected>;
  /**
   * The membership this device's own store receipts vouch for (src/billing.ts, storeMembership), or null. "Sync purchases" may take a
   * membership away only when this cannot vouch for it: the LOCKNET account is the authority on what it sold.
   */
  heldMembership(): Promise<Membership | null>;
  run(): State | null;
  device: boolean;
  /** The clock. A function so the date comes from one place. */
  now(): Date;
  continueGame(): void;
  /** Start chapter n in a random layout, or in the classic layout A (`classic`). */
  startChapter(n: number, classic?: boolean): void;
  /** Start a daily disk, today's unless a day is given (the story run is put aside and comes back with the menu). */
  startDaily(day?: number): void;
  /** Start this week's LOCKNET challenge (its chapter and seed). The story run is put aside, as for the daily disk. */
  startWeekly(c: Challenge): void;
  /** The unfinished daily disk, for the cloud save. */
  savedDaily(): State | null;
  toDos(): void;
  saveProfile(): void;
  applySettings(): void;
  eraseAll(): void;
  importData(p: Profile, r: State | null, daily?: State | null): void;
  copy(text: string): Promise<boolean>;
  paste(): Promise<string | null>;
}

const back = (app: App): Item => ({ label: 'Back', act: () => app.menu.back(), info: () => 'Return to the previous menu.' });

const onOff = (b: boolean) => (b ? 'ON ' : 'OFF');
const cycleIn = <T>(list: readonly T[], cur: T, dir: number) => list[(list.indexOf(cur) + dir + list.length) % list.length];

/** A box with a message and an OK button. */
export function message(app: App, title: string, lines: string[], then?: () => void): Page {
  return {
    title, body: () => lines,
    items: () => [{ label: 'OK', act: () => { app.menu.back(); then?.(); } }],
  };
}

/** Yes / No. "No" is first, so ENTER on its own never destroys anything. */
export function confirm(app: App, title: string, lines: string[], yes: () => void): Page {
  return {
    title, body: () => lines,
    items: () => [
      { label: 'No', act: () => app.menu.back() },
      { label: 'Yes', act: () => yes() },
    ],
  };
}

function runSummary(s: State | null): string {
  if (!s) return 'No game in progress.';
  const ch = s.chapter ?? 1;
  if (s.mode === 'won') return ch < LAST_CHAPTER ? `Chapter ${ch} complete.` : `Chapter ${ch} complete. The story continues on the next disk.`;
  return `Chapter ${ch}, ${statusFor(s)[0].toLowerCase()}, ${s.moves} move${s.moves === 1 ? '' : 's'}.`;
}

function canContinue(app: App): boolean {
  // At the end of the last chapter, Continue asks for the next disk. After a helped win whose next
  // chapter is still locked there is nothing to continue to (src/session.ts).
  const s = app.run();
  return !!s && !lockedAfterHelp(app.profile, s);
}

// ── MAIN ────────────────────────────────────────────────────────────────
export function mainPage(app: App): Page {
  return {
    title: 'MAIN MENU',
    back: () => {},
    body: () => [
      `Logged in as ${app.profile.name}.`,
      streakLine(app.profile, Date.now()),
      ...badgeLines(app.profile),
      // With the start-up skipped there is no boot screen to say it. (The Mail item is right below: no "Type MAIL".)
      ...(!app.profile.settings.startup && unreadOf(app) > 0 ? [menuMailLine(unreadOf(app))] : []),
    ],
    items: () => [
      {
        label: 'Continue', disabled: () => !canContinue(app), act: () => app.continueGame(),
        info: () => runSummary(app.run()),
      },
      {
        label: 'New game',
        info: () => 'Start again from Chapter 1. Your best times are kept.',
        act: () => {
          const s = app.run();
          if (s && s.mode !== 'won') {
            app.menu.open(confirm(app, 'NEW GAME', ['You have a game in progress:', runSummary(s), '', 'Start again from Chapter 1 and lose it?'], () => chooseRun(app, 1)));
          } else chooseRun(app, 1);
        },
      },
      {
        label: 'Mail', value: () => (unreadOf(app) > 0 ? `${newLabel(unreadOf(app))} NEW` : ''),
        act: () => app.menu.open(inboxPage(app)), info: () => `${newMailText(unreadOf(app))} One message a day, from ${B.net}.`,
      },
      { label: 'Daily disk', act: () => app.menu.open(dailyPage(app)), info: () => `A free puzzle every day. ${streakLine(app.profile, Date.now())}.` },
      ...(locknetEnabled ? [{ label: 'Weekly challenge', act: () => openWeekly(app), info: () => `The same chapter and layout for everyone this week. Fewest moves tops the ${B.net} board.` } satisfies Item] : []),
      { label: 'Chapters', act: () => app.menu.open(chaptersPage(app)), info: () => `${chaptersDone(app.profile)} of ${LAST_CHAPTER} escaped. Replay any chapter you have finished.` },
      { label: 'Mail order', act: () => app.menu.open(storePage(app)), info: () => `More story disks and ${B.gui} games from ${B.company}.` },
      { label: 'Progress', act: () => app.menu.open(progressPage(app)), info: () => 'Best times, ranks and secrets found.' },
      { label: 'Settings', act: () => app.menu.open(settingsPage(app)), info: () => 'Sound, text speed, screen colour.' },
      { label: 'User', act: () => app.menu.open(userPage(app)), info: () => 'Your name, and moving your save to another device.' },
      { label: 'Help', act: () => app.menu.open(helpPage(app)), info: () => 'How to play.' },
      { label: 'About', act: () => app.menu.open(aboutPage(app)), info: () => 'Version and credits.' },
      { label: 'Exit to DOS', act: () => app.toDos(), info: () => `Leave to the C:\\> prompt. Type ${B.exe} to come back.` },
    ],
  };
}

// ── CHAPTERS ────────────────────────────────────────────────────────────
function chaptersPage(app: App): Page {
  return {
    title: 'CHAPTERS',
    body: () => (isOn(app.profile, 'skip')
      ? ['CHAPTER SKIP is on: any chapter on a disk you own.', 'Games played with it on do not count.']
      : ['Finish a chapter to unlock the next one.']),
    items: () => [
      ...CHAPTER_META.map((c): Item => {
        const rec = app.profile.chapters[c.n];
        const g = gateOf(app.profile, c.n);
        // CHAPTER SKIP opens every chapter here, but only to play: the disk must still be owned, and nothing is recorded.
        const open = g.unlocked || isOn(app.profile, 'skip');
        // Unlocked by progress but on a disk the player does not have: shown as that disk, and picking it asks for the disk.
        const noDisk = open && !g.owned;
        return {
          label: open ? c.title : '????????',
          value: () => (!open ? '[LOCKED]' : noDisk ? `[DISK ${g.disk}]` : rec?.done ? rec.bestRank : 'NEW'),
          disabled: () => !open,
          info: () => (!open ? `Finish Chapter ${c.n - 1} to unlock.` : noDisk ? `On DISK ${g.disk}. Insert the disk to play it, or order it.` : c.blurb),
          act: () => {
            const pick = () => {
              const s = app.run();
              const busy = s && s.mode !== 'won';
              if (busy) {
                app.menu.open(confirm(app, `CHAPTER ${c.n}`, [
                  `Start Chapter ${c.n}: ${c.title}?`, '', 'Your game in progress will be replaced:', runSummary(s),
                ], () => chooseRun(app, c.n)));
              } else chooseRun(app, c.n);
            };
            // Retry on the insert-disk page picks the chapter again, asking before it replaces a run.
            if (noDisk) { app.menu.open(insertDiskPage(app, g.disk, c.n, pick)); return; }
            pick();
          },
        };
      }),
      { label: 'More chapters...', value: () => 'DISK 2', info: () => `The story continues on more disks. Opens the ${B.company} catalog.`, act: () => app.menu.open(storePage(app)) },
      back(app),
    ],
  };
}

// ── PROGRESS ────────────────────────────────────────────────────────────
function progressPage(app: App): Page {
  return {
    title: 'PROGRESS',
    body: () => {
      const p = app.profile;
      const lines = ['CH  TIME     MOVES  HINTS  RANK', '──  ───────  ─────  ─────  ─────────'];
      for (const c of CHAPTER_META) {
        const r = p.chapters[c.n];
        const g = gateOf(p, c.n);
        if (!g.unlocked) lines.push(`${c.n}   locked`);
        else if (!g.owned) lines.push(`${c.n}   DISK ${g.disk}`);
        else if (!r?.done) lines.push(`${c.n}   ${r?.plays ? 'not escaped yet' : 'not played'}`);
        else lines.push(`${c.n}   ${fmtTime(r.bestTimeMs).padEnd(7)}  ${String(r.bestMoves).padStart(5)}  ${String(r.fewestHints).padStart(5)}  ${r.bestRank}`);
      }
      for (const c of CHAPTER_META) { const seen = layoutsSeen(app, c.n); if (seen && p.chapters[c.n]?.done) lines.push(`Chapter ${c.n}: ${seen}`); }
      const found = p.secrets.filter((s) => (SECRETS as readonly string[]).includes(s)).length;
      lines.push('', `Chapters escaped .. ${chaptersDone(p)} of ${LAST_CHAPTER}`);
      lines.push(`Secrets found ..... ${found} of ${SECRETS.length}`);
      const cheats = foundCheats(p).length;
      if (cheats) lines.push(`Cheats found ...... ${cheats} of ${CHEATS.length}`); // not a word about them until the first
      const ach = achievements(p);
      lines.push(`Achievements ...... ${unlockedCount(ach)} of ${ach.length}`);
      const gl = glyphCounts(p);
      if (gl.total > 0) lines.push(`Glyphs found ...... ${gl.found} of ${gl.total}`);
      // Only puzzles count (a riddle answered, a hunt found, a challenge met); reading lore does not.
      lines.push(`Mail solved ....... ${solvedCount(p.mail, BOOK)}`);
      lines.push(`Days running ...... ${streakToday(p, app.now().getTime())} (best ${p.streak.best})`);
      lines.push('', 'Ranks, best first: GHOST (no hints, few moves), LOCKSMITH, SURVIVOR, LUCKY.');
      return lines;
    },
    items: () => [back(app)],
  };
}

// ── SETTINGS ────────────────────────────────────────────────────────────
function settingsPage(app: App): Page {
  const st = () => app.profile.settings;
  const changed = () => { app.saveProfile(); app.applySettings(); };
  const items = (): Item[] => [
    {
      label: 'Sound', value: () => onOff(st().sound),
      info: () => 'PC speaker beeps when you type.',
      cycle: () => { st().sound = !st().sound; changed(); },
    },
    {
      label: 'Text speed', value: () => st().speed.toUpperCase(),
      info: () => 'How fast text types out. You can always tap to skip.',
      cycle: (d) => { st().speed = cycleIn(SPEEDS, st().speed, d); changed(); },
    },
    {
      label: 'Phosphor', value: () => themeName(effectivePhosphor(app.profile)),
      info: () => 'The colour of your monitor. ←→ pick green, amber, white or any you own. ENTER shows them all, with the premium ones.',
      act: () => app.menu.open(screenPage(app, changed)),
      cycle: (d) => {
        const mine = ALL_PHOSPHORS.filter((t) => hasTheme(app.profile, t));
        st().phosphor = cycleIn(mine, effectivePhosphor(app.profile), d); changed();
      },
    },
    {
      label: 'Start-up', value: () => (st().startup ? 'SHOW' : 'SKIP'),
      info: () => st().startup
        ? 'The PC starts up like it\'s 1993, then waits at C:\\>.'
        : 'Press the power button and go straight to this menu.',
      cycle: () => { st().startup = !st().startup; changed(); },
    },
    {
      label: 'Scanlines', value: () => onOff(st().scanlines),
      info: () => 'The fine dark lines of an old CRT screen.',
      cycle: () => { st().scanlines = !st().scanlines; changed(); },
    },
    {
      label: 'Screensaver', value: () => onOff(st().screensaver),
      info: () => 'Drifting characters after two idle minutes. Any key or tap wakes it.',
      cycle: () => { st().screensaver = !st().screensaver; changed(); },
    },
  ];
  return {
    title: 'SETTINGS',
    body: () => ['ENTER or ←→ to change.'],
    items: () => [
      ...items(),
      ...(app.device ? [{
        label: 'Key buzz', value: () => onOff(st().vibrate),
        info: () => 'A tiny vibration when you press a key.',
        cycle: () => { st().vibrate = !st().vibrate; changed(); },
      } satisfies Item] : []),
      ...cosmeticItems(app, changed),
      back(app),
    ],
  };
}

// ── USER ────────────────────────────────────────────────────────────────
function userPage(app: App): Page {
  return {
    title: 'USER',
    body: () => [
      `Name: ${app.profile.name}`,
      '',
      'Your progress is saved on this device. To move it to another device, export a save code here and import it there.',
      ...(locknetEnabled ? [loggedIn() ? `${B.net}: logged in as ${session()!.handle}.` : `${B.net}: playing offline.`] : ['Online accounts are planned for later.']),
    ],
    items: () => [
      { label: 'Change name', act: () => app.menu.open(namePage(app)), info: () => 'Up to 12 letters or numbers.' },
      ...(locknetEnabled ? [{ label: B.net, value: () => (loggedIn() ? session()!.handle : 'OFFLINE'), act: () => app.menu.open(locknetPage(app)), info: () => 'Your online account: cloud save and the weekly leaderboard.' } satisfies Item] : []),
      {
        label: 'Export save code',
        info: () => 'Copies a code holding your whole save to the clipboard.',
        act: async () => {
          const code = exportCode(app.profile, app.run());
          const ok = await app.copy(code);
          app.menu.open(message(app, 'EXPORT', ok
            ? ['Save code copied to the clipboard.', '', 'Paste it somewhere safe, or into IMPORT on your other device.']
            : ['Could not reach the clipboard. Your code:', '', code]));
        },
      },
      {
        label: 'Import save code',
        info: () => 'Reads a save code from the clipboard and loads it.',
        act: async () => {
          const text = await app.paste();
          const data = text ? importCode(text) : null;
          if (!data) {
            app.menu.open(message(app, 'IMPORT', ['No save code found on the clipboard.', '', 'Copy the code (it starts with LKD1-) and try again.']));
            return;
          }
          app.menu.open(confirm(app, 'IMPORT', [
            `Found a save for ${data.p.name}: ${chaptersDone(data.p)} of ${LAST_CHAPTER} chapters escaped.`,
            '', 'This replaces everything on this device. Load it?',
            'Purchases stay with this device (use Restore purchases on the other one).',
          ], () => {
            app.importData(keepPurchases(data.p, app.profile), data.r);
            app.menu.open(message(app, 'IMPORT', ['Save loaded.'], () => app.menu.back()), true);
          }));
        },
      },
      {
        label: 'Erase all data',
        info: () => 'Wipes progress, records, settings and notes.',
        act: () => app.menu.open(confirm(app, 'ERASE ALL DATA', [
          'This erases every save, record, setting and note on this device.', '', 'It cannot be undone. Are you sure?',
        ], () => app.eraseAll())),
      },
      back(app),
    ],
  };
}

function namePage(app: App): Page {
  return {
    title: 'CHANGE NAME',
    body: () => ['Type a name, then press ENTER.'],
    input: {
      label: 'Name:', max: 12, value: app.profile.name, allowed: /^[A-Z0-9 ]$/,
      done: (v) => {
        if (v) { app.profile.name = v; app.saveProfile(); }
        app.menu.back();
      },
    },
    items: () => [],
  };
}

// ── HELP / ABOUT ────────────────────────────────────────────────────────
export function helpPage(app: App, n = 1): Page {
  const pages: string[][] = [
    [
      `${B.game} is a text adventure. You read where you are, then type what to do.`,
      '',
      'Rooms are bigger than they first look. Walk around with N, S, E, W, UP and DOWN to find things.',
      '',
      'EXAMINE everything. SEARCH things. TAKE what you can. USE X ON Y.',
      '',
      'Every answer is somewhere in the game. You never need to look anything up.',
    ],
    [
      'IN THE GAME',
      '  HELP ....... list of commands',
      '  HINT ....... a nudge (costs rank)',
      '  MENU ....... back to this menu',
      '  INVENTORY .. what you carry (I)',
      '',
      'IN MENUS',
      '  ↑↓ or tap to choose, ENTER to pick, ESC to go back, numbers jump straight to an item.',
      '',
      'Your game saves after every move.',
    ],
  ];
  return {
    title: `HELP  ${n}/${pages.length}`,
    body: () => pages[n - 1],
    items: () => [
      ...(n < pages.length ? [{ label: 'Next page', act: () => app.menu.open(helpPage(app, n + 1), true) }] : []),
      ...(n > 1 ? [{ label: 'Previous page', act: () => app.menu.open(helpPage(app, n - 1), true) }] : []),
      back(app),
    ],
  };
}

function aboutPage(app: App): Page {
  return {
    title: 'ABOUT',
    body: () => [
      `${B.game}  version ${B.version}`,
      `${B.tagline[0].toUpperCase()}${B.tagline.slice(1)}. ${B.slogan}`,
      '',
      `Published by ${B.publisher}.`,
      `© ${new Date().getFullYear()} ${B.owner}. All rights reserved.`,
      '',
      'Screen font: VGA 8x16 from the Oldschool PC Font Pack by VileR (int10h.org), CC BY-SA 4.0.',
      '',
      'This machine has more on its hard drive than you might think.',
      ...(isSupporter(app.profile) ? ['', `SUPPORTERS: ${app.profile.name}. Thank you for backing ${B.game}.`] : []),
    ],
    items: () => [...legalItems(), back(app)],
  };
}
