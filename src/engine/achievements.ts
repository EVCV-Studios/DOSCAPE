// The achievements log: what the player has earned, worked out from the profile
// (no extra stored state). It shows as C:\ACHIEVE.LOG on the DOS drive and in
// PROGRESS, and later maps to Steam, Google Play Games and Game Center.
//
// NEVER RENAME OR REUSE AN ID BELOW. The ids are the stable names the stores
// and any saved data will use; titles can change freely, ids cannot.
//   first_escape  chapter_NN  ghost_any  found_panes  found_setup
//   mail_first  mail_solved_10  streak_7  streak_30  challenge_first  hunt_first
//   bbs-connect  patience-register  patience-win  leaves-run
//   glyph_first  glyphs_disk1  unseal_disk1  disk0-escape  disk0-night
// Only the optional secrets are hidden. Story steps never are (a chapter's NAME shows only once
// that chapter is unlocked, so the log never spoils the next one).
// Once earned, an id is kept in the profile (p.achieved): an achievement never goes away again, even
// if the records it was worked out from change.

import { CHAPTER_META } from './chapters';
import type { Book, MailType } from './mail';
import { BOOK } from './mailbook';
import { msgOf, solvedCount } from './mailstate';
import type { ExtraFile } from './dos';
import type { Profile } from '../profile';
import { BRAND } from '../brand';

export interface Achievement {
  id: string;
  title: string;
  /** A secret: the title reads ?????? until it is unlocked. */
  hidden: boolean;
  unlocked: boolean;
  /** A chapter that is not unlocked yet: the title reads ?????? too, so it never spoils the chapter. */
  veiled: boolean;
}

/** What the achievements need from the game's content; the defaults are the real game. */
export interface AchieveEnv {
  chapters: { n: number; title: string }[];
  /** What kind of message a mail key (s5, d42) holds. */
  typeOf(key: string): MailType | undefined;
  /** The mail, for counting what was solved. */
  book: Book;
}

const defaultEnv = (p: Profile): AchieveEnv => ({
  chapters: CHAPTER_META.map((c) => ({ n: c.n, title: c.title })),
  typeOf: (key) => msgOf(p.mail, BOOK, key)?.type,
  book: BOOK,
});

/** The chapters whose glyph the player found, and the disks they unsealed (a damaged save may hold anything). */
const glyphsOf = (p: Profile): number[] => (Array.isArray(p.glyphs) ? p.glyphs : []);
const unsealedOf = (p: Profile): number[] => (Array.isArray(p.unsealed) ? p.unsealed : []);

/** Has the player solved a message of this type? */
function solvedType(p: Profile, env: AchieveEnv, type: MailType): boolean {
  return Object.entries(p.mail.msgs).some(([k, r]) => r.solved && env.typeOf(k) === type);
}

export function achievements(p: Profile, env: AchieveEnv = defaultEnv(p)): Achievement[] {
  const done = (n: number) => !!p.chapters[n]?.done;
  const kept = new Set(Array.isArray(p.achieved) ? p.achieved : []);
  const a = (id: string, title: string, earned: boolean, hidden = false, veiled = false): Achievement => {
    const unlocked = earned || kept.has(id);
    return { id, title, hidden, unlocked, veiled: veiled && !unlocked };
  };
  return [
    a('first_escape', 'FIRST ESCAPE', env.chapters.some((c) => done(c.n))),
    // A chapter's name is shown once the chapter can be played (the one before it is escaped).
    ...env.chapters.map((c) => a(`chapter_${String(c.n).padStart(2, '0')}`, `ESCAPED ${c.title}`, done(c.n), false, !(c.n <= 1 || done(c.n - 1)))),
    a('ghost_any', 'GHOST: ESCAPED WITH NO HINTS, FAST', Object.values(p.chapters).some((r) => r?.done && r.bestRank === 'GHOST')),
    a('found_panes', `FOUND ${BRAND.gui}`, p.secrets.includes('panes'), true),
    a('found_setup', `FOUND ${BRAND.bios} SETUP`, p.secrets.includes('setup'), true),
    a('mail_first', 'OPENED YOUR FIRST MAIL', Object.values(p.mail.msgs).some((r) => r.opened > 0)),
    // Only puzzles (riddle, hunt, challenge) count; reading lore does not.
    a('mail_solved_10', 'SOLVED 10 MAIL', solvedCount(p.mail, env.book) >= 10),
    // The one daily streak: opening the day's mail or finishing the daily disk keeps it going.
    a('streak_7', '7 DAYS RUNNING', p.streak.best >= 7),
    a('streak_30', '30 DAYS RUNNING', p.streak.best >= 30),
    a('challenge_first', 'FIRST MAIL CHALLENGE MET', solvedType(p, env, 'challenge')),
    a('hunt_first', 'FIRST HUNT SOLVED', solvedType(p, env, 'hunt')),
    // The optional programs. 'patience-win' is a flag in p.secrets that is not in SECRETS, so it does not count as a secret found.
    a('bbs-connect', 'ONLINE', p.secrets.includes('bbs'), true),
    a('patience-register', 'PAID IN FULL', p.secrets.includes('patience'), true),
    a('patience-win', 'THE GHOST BOWS', p.secrets.includes('patience-win'), true),
    a('leaves-run', 'AUTUMN', p.secrets.includes('leaves'), true),
    // The glyph hunt (src/engine/glyphs.ts). Finding one is a story step; the disk-wide ones are secrets, so the log does not give the hunt away.
    a('glyph_first', 'FOUND A GLYPH', glyphsOf(p).length > 0),
    a('glyphs_disk1', 'ALL TEN GLYPHS OF DISK 1', Array.from({ length: 10 }, (_, i) => i + 1).every((n) => glyphsOf(p).includes(n)), true),
    a('unseal_disk1', 'OPENED THE SEAL', unsealedOf(p).includes(1), true),
    // Disk 0, the secret level on the magazine's cover disk (src/disk0.ts). Like 'patience-win', a flag in p.secrets that is not in SECRETS.
    a('disk0-escape', 'UNIT 7 IS ON', p.secrets.includes('disk0'), true),
    a('disk0-night', 'CLOCKED OFF', p.secrets.includes('disk0-night'), true),
  ];
}

export const unlockedCount = (list: Achievement[]) => list.filter((x) => x.unlocked).length;

/** How a list shows: secrets and chapters not unlocked yet read "??????". */
export const shownTitle = (x: Achievement) => ((x.hidden && !x.unlocked) || x.veiled ? '??????' : x.title);

/**
 * Remember every achievement earned so far in the profile, so it can never be lost. Returns the ids
 * that are new. Call it before saving the profile.
 */
export function syncAchievements(p: Profile, env?: AchieveEnv): string[] {
  if (!Array.isArray(p.achieved)) p.achieved = [];
  const have = new Set(p.achieved);
  const fresh: string[] = [];
  for (const x of achievements(p, env)) {
    if (x.unlocked && !have.has(x.id)) { p.achieved.push(x.id); fresh.push(x.id); }
  }
  return fresh;
}

/** The text of C:\ACHIEVE.LOG. */
export function achieveLogText(p: Profile, env?: AchieveEnv): string[] {
  const list = achievements(p, env);
  return [
    `${BRAND.net} ACHIEVEMENT LOG`,
    `USER: ${p.name}`,
    '================================',
    ...list.map((x) => `[${x.unlocked ? 'X' : ' '}] ${shownTitle(x)}`),
    '================================',
    `${unlockedCount(list)} OF ${list.length} UNLOCKED`,
  ];
}

export const achieveLogFile = (p: Profile, env?: AchieveEnv): ExtraFile => ({ dir: [], name: 'ACHIEVE.LOG', text: achieveLogText(p, env) });
