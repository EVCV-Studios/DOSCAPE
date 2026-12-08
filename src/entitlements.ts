// What the player has: the single source of truth. Ask here (ownsDisk, isMember,
// hintTokens, hasCosmetic...) instead of reading profile.owned directly.
//
// Everything takes the profile and the time, so it is plain data in, plain answer
// out. Nothing here talks to a store: billing.ts (PreviewBilling now, Apple, Google
// and Stripe later) only reports what was bought, and grantProduct records it.

import { stage, type HintGate, type State } from './engine/game';
import { layoutOf } from './engine/chapters';
import type { Membership, Phosphor, Profile, TokenWallet } from './profile';
import { DISKS, grantedIds, type Product } from './store';

export const FREE_DAILY_TOKENS = 3;
const DAY_MS = 86_400_000;

/** The screens that come free. */
export const FREE_PHOSPHORS: readonly Phosphor[] = ['green', 'amber', 'white'];
/** The premium screens, in the order Settings lists them. */
export const PREMIUM_PHOSPHORS: readonly Phosphor[] = ['ibmblue', 'plasma', 'paper'];
export const ALL_PHOSPHORS: readonly Phosphor[] = [...FREE_PHOSPHORS, ...PREMIUM_PHOSPHORS];

// ── Membership (LOCKNET) ─────────────────────────────────────────────────
export type MemberStatus = 'none' | 'active' | 'expired';

export function memberStatus(p: Profile, now = Date.now()): MemberStatus {
  if (!p.member) return 'none';
  return p.member.until > now ? 'active' : 'expired';
}

/** A member while the end date is still in the future. At the exact end moment, membership is over. */
export const isMember = (p: Profile, now = Date.now()) => memberStatus(p, now) === 'active';

/** Whole days left, rounded up (0 when not a member). */
export const memberDaysLeft = (p: Profile, now = Date.now()) =>
  isMember(p, now) ? Math.ceil((p.member!.until - now) / DAY_MS) : 0;

/** The Daily archive (past Daily Disks) is a member perk. */
export const hasDailyArchive = (p: Profile, now = Date.now()) => isMember(p, now);

export const isSupporter = (p: Profile) => p.owned.includes('supporter');

// ── Disks and everything else you can own ────────────────────────────────
/** Disk 1 is free; a member has every disk that is out (not the "soon" ones); anyone has what they bought. */
export function ownsDisk(p: Profile, id: string, now = Date.now()): boolean {
  if (id === 'disk01' || p.owned.includes(id)) return true;
  const disk = DISKS.find((d) => d.id === id);
  return !!disk && disk.status !== 'soon' && isMember(p, now);
}

/** Does the player have this product? Disks count membership; everything else is plain ownership. */
export function ownsProduct(p: Profile, id: string, now = Date.now()): boolean {
  if (DISKS.some((d) => d.id === id)) return ownsDisk(p, id, now);
  return p.owned.includes(id);
}

// ── Hint tokens ──────────────────────────────────────────────────────────
/** The UTC calendar day, "2026-11-29". Free tokens refill when this changes. */
export const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Milliseconds until the next UTC midnight. */
export const msToRefill = (now: number) => DAY_MS - (now % DAY_MS);

/** Free tokens as of `now`: refilled to 3 (not added to) when the UTC day has moved on. */
function freeNow(w: TokenWallet, now: number): number {
  return w.day < utcDay(now) ? FREE_DAILY_TOKENS : w.free;
}

export interface Balance { free: number; paid: number; unlimited: boolean }

export function tokenBalance(p: Profile, now = Date.now()): Balance {
  return { free: freeNow(p.tokens, now), paid: p.tokens.paid, unlimited: isMember(p, now) };
}

/** How many hint tokens the player can spend right now (Infinity for a member). */
export function hintTokens(p: Profile, now = Date.now()): number {
  const b = tokenBalance(p, now);
  return b.unlimited ? Infinity : b.free + b.paid;
}

/**
 * Pay one token. A member pays nothing. Otherwise the day's free tokens go first, then bought
 * ones. Returns false (and changes nothing) when there are none.
 */
export function spendHintToken(p: Profile, now = Date.now()): boolean {
  if (isMember(p, now)) return true;
  const w = p.tokens;
  const today = utcDay(now);
  if (w.day < today) { w.free = FREE_DAILY_TOKENS; w.day = today; } // the daily refill
  if (w.free > 0) { w.free--; return true; }
  if (w.paid > 0) { w.paid--; return true; }
  return false;
}

/** "5h 12m" / "42m": for the out-of-tokens message. */
export function untilRefill(now: number): string {
  const mins = Math.max(1, Math.ceil(msToRefill(now) / 60_000));
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m` : `${mins}m`;
}

/** The key of a chapter and layout in `Profile.paidHints`. */
export const paidHintKey = (run: Pick<State, 'chapter' | 'seed'>): string => `${run.chapter ?? 1}:${layoutOf(run)}`;

/**
 * The gate to give the engine's `step`: it charges a token for the final line of a hint stage.
 * `onChange` is called after a token is spent, so the caller can save the profile.
 * Pass the `run` being played and a stage that was paid for once (even before a restart of the same
 * chapter and layout) is not charged again.
 */
export function hintGate(p: Profile, now = Date.now(), onChange?: () => void, run?: State): HintGate {
  return {
    charge() {
      const key = run ? paidHintKey(run) : '';
      const st = run ? stage(run) : '';
      if (run && p.paidHints[key]?.includes(st)) return { ok: true, note: '(Already paid for: no token used.)' };
      if (!spendHintToken(p, now)) {
        return {
          ok: false,
          lines: [
            'The last line of a hint tells you exactly what to type.',
            'It costs 1 HINT TOKEN, and you have none left.',
            '',
            `  FREE TOKENS ... ${FREE_DAILY_TOKENS} more at 00:00 UTC (in ${untilRefill(now)})`,
            '  MORE NOW ...... type MENU, then Mail order > Hint tokens',
            '                  (or join LOCKNET for unlimited hints)',
          ],
        };
      }
      if (run && !isMember(p, now)) (p.paidHints[key] ??= []).push(st); // a member paid nothing, so nothing is remembered
      onChange?.();
      if (isMember(p, now)) return { ok: true, note: '(LOCKNET member: no token used.)' };
      const b = tokenBalance(p, now);
      return { ok: true, note: `(1 hint token used. ${b.free + b.paid} left.)` };
    },
  };
}

// ── Cosmetics ────────────────────────────────────────────────────────────
/** The free themes are always available; a premium one needs its product (`theme_plasma`...). */
export function hasTheme(p: Profile, t: Phosphor): boolean {
  return (FREE_PHOSPHORS as readonly string[]).includes(t) || p.owned.includes(`theme_${t}`);
}

/** Any cosmetic by product id. */
export const hasCosmetic = (p: Profile, id: string) => p.owned.includes(id);

/** The screen colour to draw: the chosen theme, or green if it is not (or no longer) owned. */
export function effectivePhosphor(p: Profile): Phosphor {
  const t = p.settings.phosphor;
  return (ALL_PHOSPHORS as readonly string[]).includes(t) && hasTheme(p, t) ? t : 'green';
}

export const effectiveCrt = (p: Profile) => !!p.settings.crt && hasCosmetic(p, 'fx_crt');

/** 'default', or an owned click set ('modelm', 'typewriter'). */
export function effectiveClicks(p: Profile): string {
  const c = p.settings.clicks;
  return c !== 'default' && hasCosmetic(p, `clicks_${c}`) ? c : 'default';
}

/** 'default', or an owned boot screen ('pentium', '286'). */
export function effectiveBootScreen(p: Profile): string {
  const b = p.settings.bootScreen;
  return b !== 'default' && hasCosmetic(p, `boot_${b}`) ? b : 'default';
}

// ── Recording a purchase ─────────────────────────────────────────────────
/** Put a bought product into the profile. Tokens are added; membership is extended; the rest is owned. */
export function grantProduct(p: Profile, product: Product, now = Date.now()): void {
  for (const id of grantedIds(product)) if (!p.owned.includes(id)) p.owned.push(id);
  if (product.tokens) p.tokens.paid += product.tokens;
  if (product.days) {
    // Buying while already a member adds on to the end of the current period.
    const from = isMember(p, now) ? p.member!.until : now;
    p.member = { plan: product.days >= 365 ? 'yearly' : 'monthly', until: from + product.days * DAY_MS };
  }
}

/**
 * What the store says the account has: non-consumable product ids and the current membership.
 * Applying it never adds tokens (they are consumable) and never shortens a membership.
 * Returns the ids that were not owned before.
 */
export interface Restored { owned: string[]; member: Membership | null }

export function applyRestore(p: Profile, r: Restored, now = Date.now()): string[] {
  const added: string[] = [];
  for (const id of r.owned) if (!p.owned.includes(id)) { p.owned.push(id); added.push(id); }
  if (r.member && r.member.until > now && (!p.member || r.member.until > p.member.until)) {
    p.member = { ...r.member };
    added.push(r.member.plan === 'yearly' ? 'locknet_yearly' : 'locknet_monthly');
  }
  return added;
}

// ── Server-verified grants ───────────────────────────────────────────────
/** What the LOCKNET server says one verified purchase (or this account) is worth. */
export interface Grants { owned: string[]; member: Membership | null; tokens: number }

/**
 * Apply a server's verified grants. Ownership is added, a membership end date comes from the
 * server (never shortening what the player already has), and `tokens` are added to the paid wallet.
 * Returns the product ids that were not owned before.
 */
export function applyGrants(p: Profile, g: Grants, now = Date.now()): string[] {
  const added = applyRestore(p, { owned: g.owned, member: g.member }, now);
  if (g.tokens > 0) p.tokens.paid += Math.floor(g.tokens);
  return added;
}

// ── Old and hand-edited profiles ─────────────────────────────────────────
/** The paid-hint record of a loaded profile: only lists of stage names under text keys survive. */
export function fixPaidHints(v: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, list] of Object.entries(v)) {
    if (Array.isArray(list)) out[k] = [...new Set(list.filter((x): x is string => typeof x === 'string'))];
  }
  return out;
}

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);

/** The token wallet and membership of a loaded profile, with defaults for anything missing or damaged. */
export function fixWallet(p: Partial<Profile>): { tokens: TokenWallet; member: Membership | null } {
  const t = (p.tokens ?? {}) as Partial<TokenWallet>;
  const tokens: TokenWallet = {
    free: Math.min(FREE_DAILY_TOKENS, num(t.free, FREE_DAILY_TOKENS)),
    day: typeof t.day === 'string' ? t.day : '',
    paid: num(t.paid, 0),
  };
  const m = p.member as Partial<Membership> | null | undefined;
  const member: Membership | null = m && typeof m.until === 'number' && Number.isFinite(m.until)
    ? { plan: m.plan === 'yearly' ? 'yearly' : 'monthly', until: m.until }
    : null;
  return { tokens, member };
}
