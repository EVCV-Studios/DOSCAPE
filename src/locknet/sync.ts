// Cloud save, the game's side: what to upload, and how to put a downloaded save into the profile.
// Plain functions on plain data (no network, no screen), so they can be tested alone.
//
// The one rule: what a player OWNS (owned, member, paid hint tokens) never goes up and never
// comes down in a save. LOCKNET keeps it separately, from purchases it verified itself.

import { chaptersDone, fixProfile, type Membership, type Profile } from '../profile';
import { LAST_CHAPTER } from '../engine/chapters';
import { applyRestore } from '../entitlements';
import type { State } from '../engine/game';
import type { CloudSave, Entitlements } from './api';

/** The profile as it is uploaded: without owned, member or paid tokens (the service would cut them anyway). */
export function forUpload(p: Profile): Record<string, unknown> {
  const { owned: _owned, member: _member, ...rest } = p;
  void _owned; void _member;
  return { ...rest, tokens: { free: p.tokens.free, day: p.tokens.day } };
}

/**
 * The profile to keep after "KEEP LOCKNET": everything from the cloud copy except the parts that
 * are about money. Purchases, membership and the token wallet stay as this device has them.
 */
export function applyCloud(local: Profile, save: Pick<CloudSave, 'profile'>): Profile {
  return fixProfile({ ...(save.profile as Partial<Profile>), owned: local.owned, member: local.member, tokens: local.tokens });
}

/** A game in progress from the cloud, if it looks like one. */
export const cloudRun = (r: unknown): State | null =>
  r && typeof r === 'object' && !Array.isArray(r) && (r as State).v === 1 ? ({ ...(r as State) }) : null;

/** One line saying what a save holds, for the "which one do you keep?" screen. */
export function summarise(profile: unknown, run: unknown): string {
  const p = fixProfile(profile as Partial<Profile>);
  const r = cloudRun(run);
  const where = r ? `, now in chapter ${r.chapter ?? 1}` : '';
  return `${p.name}: ${chaptersDone(p)} of ${LAST_CHAPTER} chapters escaped${where}`;
}

/** "2026-11-30 14:05 UTC" */
export const stamp = (ms: number): string => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

/**
 * Put what the account owns (from LOCKNET's purchase records) into the profile: disks and packs
 * are added and what LOCKNET lists as refunded is taken back out. It never adds hint tokens, and it removes
 * only what the account itself bought and had refunded: nothing else on this device is touched.
 *
 * The account is AUTHORITATIVE for a membership (Restore, in billing.ts, only ever extends one): a longer end from the account is
 * taken, and if the account says no membership or a shorter one (refunded, charged back, cancelled and ended) the device takes
 * the account's word, UNLESS it can vouch for more itself. `held` is what the device's own store receipts support (storeMembership: a
 * subscription bought while signed out, or one the account never held): the device keeps the longer of the account's end and that,
 * and never more than it has evidence for. Returns the product ids that were added and removed, and `memberCut` when a membership was
 * ended or shortened.
 */
export function applyEntitlements(
  profile: Profile, ent: Entitlements, now = Date.now(), held: Membership | null = null,
): { added: string[]; removed: string[]; memberCut?: 'ended' | 'shortened' } {
  const added = applyRestore(profile, { owned: ent.owned, member: ent.member }, now);
  const refunded = new Set(ent.revoked ?? []);
  const removed = profile.owned.filter((id) => refunded.has(id) && !ent.owned.includes(id));
  if (removed.length) profile.owned = profile.owned.filter((id) => !removed.includes(id));

  let memberCut: 'ended' | 'shortened' | undefined;
  const server = ent.member && ent.member.until > now ? ent.member : null;
  const own = held && held.until > now ? held : null;
  const support = server && own ? (own.until > server.until ? own : server) : (server ?? own);
  if (profile.member && profile.member.until > now && (!support || profile.member.until > support.until)) {
    memberCut = support ? 'shortened' : 'ended';
    profile.member = support ? { ...support } : null;
  }
  return { added, removed, ...(memberCut ? { memberCut } : {}) };
}
