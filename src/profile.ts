// The player's profile: settings, best results per chapter, secrets found,
// and the Jotter notes. Kept apart from the game in progress (the "run"),
// so replaying a chapter never wipes your records.

import { RANKS, rankFor, type Rank, type State } from './engine/game';
import { LAST_CHAPTER, layoutOf } from './engine/chapters';
import { VARIANT_LETTERS } from './engine/variants';
import { newStreak, fixStreak, fixDailyResult, type Streak, type DailyResult } from './streak';
import { fixMail, newMail, type MailState } from './engine/mailstate';

import { fixWallet, fixPaidHints } from './entitlements';
import { fixDoor, newDoor, type DoorState } from './eggs/door';

export type Speed = 'slow' | 'normal' | 'fast' | 'instant';
/** green, amber, white are free; the rest are cosmetics bought in the shop (see entitlements.ts). */
export type Phosphor = 'green' | 'amber' | 'white' | 'mainframe' | 'plasma' | 'paper';

export interface Settings {
  sound: boolean;
  speed: Speed;
  phosphor: Phosphor;
  scanlines: boolean;
  vibrate: boolean;
  /** Show the PC starting up (BIOS, DOS) after the power button, or go straight to the game. */
  startup: boolean;
  /** BIOS SETUP (the DEL key at power on). */
  bios: Bios;
  /** The screensaver after two idle minutes. On unless switched off; saves from before it was added get it on. */
  screensaver: boolean;
  /** Cosmetics (shop). Whatever is chosen here only applies while it is owned. */
  crt: boolean;
  clicks: string;
  bootScreen: string;
}

/** Hint tokens. Free ones refill to 3 each UTC day; bought ones never expire. */
export interface TokenWallet { free: number; day: string; paid: number }

/** LOCKNET membership: active while `until` (ms since 1970) is in the future. */
export interface Membership { plan: 'monthly' | 'yearly'; until: number }

export interface Bios {
  /** Quick Power On Self Test: a shorter boot. */
  quickPost: boolean;
  /** The floppy drives' check (and noise) at power on. */
  floppySeek: boolean;
  /** Try drive A: before C: (no disk in it, so DOS complains). */
  bootFromA: boolean;
}

/** Cheat ids, in the order found. Ids this version does not know are kept, so an older game never forgets a newer one's. */
export interface CheatState { found: string[]; on: string[] }

export const BIOS_DEFAULTS: Bios = { quickPost: false, floppySeek: true, bootFromA: false };

export interface ChapterRecord {
  plays: number;
  done: boolean;
  bestTimeMs: number;
  bestMoves: number;
  fewestHints: number;
  bestRank: Rank;
  /** The layouts (variants, "A", "B"...) of this chapter that have been cleared. Older records have none: a cleared chapter counts as A. */
  layouts?: string[];
}

export interface Profile {
  v: 1;
  name: string;
  created: number;
  settings: Settings;
  chapters: Record<number, ChapterRecord>;
  secrets: string[];
  notes: string;
  /** Store products bought (disk02, pack01...). */
  owned: string[];
  /** The daily mail: what was opened and solved, and the log-on streak. Added later; old saves get an empty one. */
  mail: MailState;
  /** Deals started in Patience of the Ghost, so its shareware nag keeps its count between sessions. */
  patienceDeals: number;
  /** Achievement ids earned so far. Once an id is here it stays, whatever the records say later (see syncAchievements). */
  achieved: string[];
  /** Chapter numbers whose glyph the player has found (sorted, no repeats). Kept for good: a glyph is never lost. See src/engine/glyphs.ts. */
  glyphs: number[];
  /** Disk numbers whose seal the player has opened with UNSEAL (sorted, no repeats). */
  unsealed: number[];
  /** The daily disk streak (see streak.ts). */
  streak: Streak;
  /** The latest daily disk that was scored, or null. */
  daily: DailyResult | null;
  tokens: TokenWallet;
  member: Membership | null;
  /** Hint stages whose final line has been paid for, by "<chapter>:<layout>": a restart does not charge again. */
  paidHints: Record<string, string[]>;
  /** Cheats found with TRAINER.COM, and the ones switched on (src/eggs/cheats.ts). */
  cheats: CheatState;
  /** THE MERIDIAN, the door game on the BBS (src/eggs/door.ts). Added later; old saves start on floor 1. */
  door: DoorState;
}

export const SPEEDS: Speed[] = ['slow', 'normal', 'fast', 'instant'];
export const PHOSPHORS: Phosphor[] = ['green', 'amber', 'white'];
/** Every screen colour a save may name (free and shop); kept here so fixProfile need not import entitlements' lists. */
const ALL_PHOSPHOR_NAMES: Phosphor[] = [...PHOSPHORS, 'mainframe', 'plasma', 'paper'];
export const SPEED_MS: Record<Speed, number> = { slow: 14, normal: 4, fast: 1, instant: 0 };
export const SECRETS = ['panes', 'setup', 'bbs', 'patience', 'leaves'] as const;

export function newProfile(now = Date.now()): Profile {
  return {
    v: 1, name: 'PLAYER', created: now,
    settings: { sound: true, speed: 'normal', phosphor: 'green', scanlines: true, vibrate: true, startup: true, bios: { ...BIOS_DEFAULTS },
      screensaver: true, crt: false, clicks: 'default', bootScreen: 'default' },
    chapters: {}, secrets: [], notes: '', owned: [], mail: newMail(), patienceDeals: 0, achieved: [],
    glyphs: [], unsealed: [],
    streak: newStreak(), daily: null,
    tokens: { free: 3, day: '', paid: 0 }, member: null, paidHints: {},
    cheats: { found: [], on: [] },
    door: newDoor(),
  };
}

const isRec = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
/** A whole number, 0 or more. Anything else is 0. */
const whole = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
const flag = (x: unknown, def: boolean) => (typeof x === 'boolean' ? x : def);

export const NAME_MAX = 12;
/** A name from a save that may be hand-edited: text with no control characters, single spaces, at most 12 characters, never empty. */
export function fixName(x: unknown): string {
  const t = typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim() : '';
  return t || 'PLAYER';
}

/** A list of chapter or disk numbers from a save that may be damaged: whole numbers 1 to 9999, no repeats, in order, at most 1000. */
function fixNumbers(x: unknown): number[] {
  if (!Array.isArray(x)) return [];
  const ok = x.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 9999);
  return [...new Set(ok)].sort((a, b) => a - b).slice(0, 1000);
}

/** Chapter records rebuilt field by field: null, non-objects and junk numbers cannot get through. */
function fixChapters(x: unknown): Record<number, ChapterRecord> {
  const out: Record<number, ChapterRecord> = {};
  if (!isRec(x)) return out;
  for (const [k, v] of Object.entries(x)) {
    const n = Number(k);
    if (!Number.isInteger(n) || n < 1 || n > 9999 || !isRec(v)) continue;
    out[n] = {
      plays: whole(v.plays), done: v.done === true, bestTimeMs: whole(v.bestTimeMs), bestMoves: whole(v.bestMoves),
      fewestHints: whole(v.fewestHints), bestRank: (RANKS as readonly string[]).includes(v.bestRank as string) ? (v.bestRank as Rank) : 'LUCKY',
    };
    // Only for a cleared chapter, and only real layout names. With none left the record is like an old one: cleared as A.
    const seen = v.layouts;
    const layouts = v.done === true && Array.isArray(seen) ? VARIANT_LETTERS.filter((l) => seen.includes(l)) : [];
    if (layouts.length) out[n].layouts = layouts;
  }
  return out;
}

/** Cheats from a save that may be damaged: short texts, no repeats, and only a found cheat can be on. */
function fixCheats(x: unknown): CheatState {
  const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((i): i is string => typeof i === 'string' && i.length > 0 && i.length <= 40))].slice(0, 200) : []);
  const c = isRec(x) ? x : {};
  const found = ids(c.found);
  return { found, on: ids(c.on).filter((i) => found.includes(i)) };
}

/** Shop names renamed before release (December 2026), so saves made with the old names still work. */
const RENAMED: Record<string, string> = {
  ibmblue: 'mainframe', modelm: 'spring', pentium: '1995',
  theme_ibmblue: 'theme_mainframe', clicks_modelm: 'clicks_spring', boot_pentium: 'boot_1995',
};
const renamed = (x: unknown) => (typeof x === 'string' && Object.hasOwn(RENAMED, x) ? RENAMED[x] : x);

function fixSettings(x: unknown): Settings {
  const b = newProfile().settings;
  const s0: Record<string, unknown> = isRec(x) ? x : {};
  const s: Record<string, unknown> = { ...s0, phosphor: renamed(s0.phosphor), clicks: renamed(s0.clicks), bootScreen: renamed(s0.bootScreen) };
  const bi = isRec(s.bios) ? s.bios : {};
  return {
    sound: flag(s.sound, b.sound),
    speed: (SPEEDS as readonly unknown[]).includes(s.speed) ? (s.speed as Speed) : b.speed,
    // Any known screen colour, bought ones included: whether it is owned is checked when it is shown (entitlements.ts).
    phosphor: (ALL_PHOSPHOR_NAMES as readonly unknown[]).includes(s.phosphor) ? (s.phosphor as Phosphor) : b.phosphor,
    scanlines: flag(s.scanlines, b.scanlines),
    vibrate: flag(s.vibrate, b.vibrate),
    startup: flag(s.startup, b.startup),
    screensaver: flag(s.screensaver, b.screensaver),
    crt: flag(s.crt, b.crt),
    clicks: typeof s.clicks === 'string' && s.clicks.length <= 40 ? s.clicks : b.clicks,
    bootScreen: typeof s.bootScreen === 'string' && s.bootScreen.length <= 40 ? s.bootScreen : b.bootScreen,
    bios: { quickPost: flag(bi.quickPost, BIOS_DEFAULTS.quickPost), floppySeek: flag(bi.floppySeek, BIOS_DEFAULTS.floppySeek), bootFromA: flag(bi.bootFromA, BIOS_DEFAULTS.bootFromA) },
  };
}

/** Fill in anything an older or hand-edited profile is missing, and repair what is damaged. */
export function fixProfile(p: Partial<Profile> | null | undefined): Profile {
  const base = newProfile();
  if (!isRec(p) || p.v !== 1) return base;
  return {
    ...base, ...p,
    v: 1,
    name: fixName(p.name),
    created: typeof p.created === 'number' && Number.isFinite(p.created) && p.created >= 0 ? p.created : base.created,
    settings: fixSettings(p.settings),
    chapters: fixChapters(p.chapters),
    secrets: Array.isArray(p.secrets) ? p.secrets.filter((x) => typeof x === 'string') : [],
    notes: typeof p.notes === 'string' ? p.notes : '',
    owned: Array.isArray(p.owned) ? p.owned.filter((x) => typeof x === 'string').map((x) => renamed(x) as string) : [],
    mail: fixMail(p.mail),
    patienceDeals: whole(p.patienceDeals),
    achieved: Array.isArray(p.achieved) ? [...new Set(p.achieved.filter((x): x is string => typeof x === 'string' && x.length <= 40))].slice(0, 200) : [],
    glyphs: fixNumbers(p.glyphs),
    unsealed: fixNumbers(p.unsealed),
    streak: fixStreak(p.streak),
    daily: fixDailyResult(p.daily),
    ...fixWallet(p),
    paidHints: fixPaidHints(p.paidHints),
    cheats: fixCheats(p.cheats),
    door: fixDoor(p.door),
  };
}

/** The layouts of a chapter the player has cleared (a chapter cleared before layouts existed was cleared as A). */
export const layoutsCleared = (r: ChapterRecord | undefined): string[] => r?.layouts ?? (r?.done ? ['A'] : []);

export const isUnlocked = (p: Profile, n: number) => n === 1 || !!p.chapters[n - 1]?.done;

export function noteStarted(p: Profile, n: number) {
  const r = p.chapters[n] ?? { plays: 0, done: false, bestTimeMs: 0, bestMoves: 0, fewestHints: 0, bestRank: 'LUCKY' };
  r.plays++;
  p.chapters[n] = r;
}

/** Store a finished chapter, keeping the best of each stat. */
export function recordWin(p: Profile, s: State) {
  const n = s.chapter ?? 1;
  const r = p.chapters[n] ?? { plays: 1, done: false, bestTimeMs: 0, bestMoves: 0, fewestHints: 0, bestRank: 'LUCKY' as Rank };
  const time = Math.max(0, s.finishedAt - s.startedAt);
  const rank = rankFor(s);
  r.layouts = [...new Set([...layoutsCleared(r), layoutOf(s)])].sort();
  if (!r.done) {
    Object.assign(r, { done: true, bestTimeMs: time, bestMoves: s.moves, fewestHints: s.hints, bestRank: rank });
  } else {
    r.bestTimeMs = Math.min(r.bestTimeMs, time);
    r.bestMoves = Math.min(r.bestMoves, s.moves);
    r.fewestHints = Math.min(r.fewestHints, s.hints);
    if (RANKS.indexOf(rank) < RANKS.indexOf(r.bestRank)) r.bestRank = rank;
  }
  p.chapters[n] = r;
}

export const chaptersDone = (p: Profile) =>
  Array.from({ length: LAST_CHAPTER }, (_, i) => i + 1).filter((n) => p.chapters[n]?.done).length;

// ── Save codes: copy your whole save to another device ───────────────────
const PREFIX = 'LKD1-';

export function exportCode(p: Profile, run: State | null): string {
  const json = JSON.stringify({ p, r: run });
  return PREFIX + btoa(unescape(encodeURIComponent(json)));
}

export function importCode(code: string): { p: Profile; r: State | null } | null {
  const c = code.trim().replace(/\s+/g, '');
  if (!c.startsWith(PREFIX)) return null;
  try {
    const data = JSON.parse(decodeURIComponent(escape(atob(c.slice(PREFIX.length)))));
    if (!data || typeof data !== 'object' || !data.p || data.p.v !== 1) return null;
    const r = data.r && data.r.v === 1 ? (data.r as State) : null;
    return { p: fixProfile(data.p), r };
  } catch { return null; }
}

/**
 * A save code moves progress, never purchases: anyone can edit the code, so the imported profile keeps
 * this device's own purchases, membership and bought hint tokens. Purchases come back through the store's
 * Restore, or a LOCKNET account.
 */
export function keepPurchases(imported: Profile, current: Profile): Profile {
  return {
    ...imported,
    owned: [...current.owned],
    member: current.member ? { ...current.member } : null,
    tokens: { ...imported.tokens, paid: current.tokens.paid },
  };
}
