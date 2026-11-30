// The player's profile: settings, best results per chapter, secrets found,
// and the Jotter notes. Kept apart from the game in progress (the "run"),
// so replaying a chapter never wipes your records.

import { RANKS, rankFor, type Rank, type State } from './engine/game';
import { LAST_CHAPTER, layoutOf } from './engine/chapters';
import { newStreak, fixStreak, fixDailyResult, type Streak, type DailyResult } from './streak';

import { fixWallet, fixPaidHints } from './entitlements';

export type Speed = 'slow' | 'normal' | 'fast' | 'instant';
/** green, amber, white are free; the rest are cosmetics bought in the shop (see entitlements.ts). */
export type Phosphor = 'green' | 'amber' | 'white' | 'ibmblue' | 'plasma' | 'paper';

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
  /** The daily disk streak (see streak.ts). */
  streak: Streak;
  /** The latest daily disk that was scored, or null. */
  daily: DailyResult | null;
  tokens: TokenWallet;
  member: Membership | null;
  /** Hint stages whose final line has been paid for, by "<chapter>:<layout>": a restart does not charge again. */
  paidHints: Record<string, string[]>;
}

export const SPEEDS: Speed[] = ['slow', 'normal', 'fast', 'instant'];
export const PHOSPHORS: Phosphor[] = ['green', 'amber', 'white'];
export const SPEED_MS: Record<Speed, number> = { slow: 14, normal: 4, fast: 1, instant: 0 };
export const SECRETS = ['panes', 'setup'] as const;

export function newProfile(now = Date.now()): Profile {
  return {
    v: 1, name: 'PLAYER', created: now,
    settings: { sound: true, speed: 'normal', phosphor: 'green', scanlines: true, vibrate: true, startup: true, bios: { ...BIOS_DEFAULTS },
      crt: false, clicks: 'default', bootScreen: 'default' },
    chapters: {}, secrets: [], notes: '', owned: [],
    streak: newStreak(), daily: null,
    tokens: { free: 3, day: '', paid: 0 }, member: null, paidHints: {},
  };
}

/** Fill in anything an older or hand-edited profile is missing. */
export function fixProfile(p: Partial<Profile> | null | undefined): Profile {
  const base = newProfile();
  if (!p || p.v !== 1) return base;
  return {
    ...base, ...p,
    settings: { ...base.settings, ...(p.settings ?? {}), bios: { ...BIOS_DEFAULTS, ...(p.settings?.bios ?? {}) } },
    chapters: { ...(p.chapters ?? {}) },
    secrets: Array.isArray(p.secrets) ? p.secrets : [],
    notes: typeof p.notes === 'string' ? p.notes : '',
    owned: Array.isArray(p.owned) ? p.owned.filter((x) => typeof x === 'string') : [],
    streak: fixStreak(p.streak),
    daily: fixDailyResult(p.daily),
    ...fixWallet(p),
    paidHints: fixPaidHints(p.paidHints),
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
