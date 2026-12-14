// The daily mail: what message belongs to which day, how a reply is checked,
// and the share line. Pure: no clock, no screen, no storage. The date comes in
// as a parameter, so every function here can be tested with any day.
//
// Mail comes in two streams (see docs/MAIL-FORMAT.md):
//   STORY  mail/story.yaml, written by hand, delivered relative to the PLAYER: story
//          day 1 arrives on their first log-on day, story day k on their k-th calendar
//          day since. Missed days wait in the inbox. After the last one, no more.
//   DAILY  one message a day for EVERYONE, picked from mail/pools.yaml by a seed made
//          from the global day number, so everyone gets the same one on the same date.

import { BRAND } from '../brand.ts';
import type { MailDay } from './mailstate.ts';
import { LAUNCH_EPOCH } from '../epoch.ts';

/**
 * Day 1 of the daily mail: the game's one launch date (src/epoch.ts, set with VITE_DAILY_EPOCH),
 * the same day #1 as the daily disk. Global day numbers count whole local calendar days from here,
 * so the same date gives the same daily message to every player (as Wordle does).
 *
 * NEVER CHANGE IT AFTER RELEASE: every stored daily record (d<day>) is a day number counted
 * from it. And the pools (mail/pools.yaml) are APPEND-ONLY: entries keep their id and their
 * place, new ones go at the end. See docs/MAIL-FORMAT.md.
 */
export const MAIL_EPOCH = LAUNCH_EPOCH;

export const MAIL_TYPES = ['riddle', 'challenge', 'hunt', 'lore'] as const;
export type MailType = (typeof MAIL_TYPES)[number];

/** Best first. Same names and order as RANKS in game.ts (a test keeps them in step). */
export const RANK_NAMES = ['GHOST', 'LOCKSMITH', 'SURVIVOR', 'LUCKY'] as const;
export type RankName = (typeof RANK_NAMES)[number];

/** What a chapter win must look like to meet a challenge. Every part given must hold. */
export interface Goal {
  /** At most this many moves. */
  moves?: number;
  /** Zero hints used. */
  no_hints?: boolean;
  /** At most this many seconds from start to escape. */
  seconds?: number;
  /** This rank or better. */
  rank?: RankName;
}

// ── Content, as written in the YAML ──────────────────────────────────────
export interface RawFile {
  /** Folders, outermost first. `<GUI>` and the other tags work here too. */
  dir: string[];
  /** Hand-written days: the whole 8.3 name. */
  name?: string;
  /** Pool entries: up to four letters; the generator adds the day number so two days never share a file. */
  base?: string;
  ext?: string;
  /** What TYPE shows. Leave it out for a program (see run). */
  text?: string[];
  /** The file is a program. 'fall' = the falling-letters program: running it shows `fall` on a cleared screen. */
  run?: 'fall';
  /** Up to 3 short lines (40 characters each) shown when a 'fall' program runs. Holds the answer. */
  fall?: string[];
}

export interface RawMail {
  /** Pool entries only: a stable id (r001, c004 ...), unique and never reused. A save remembers which entry a day was given. */
  id?: string;
  /** Story only: the story day, 1, 2, 3 ... */
  day?: number;
  type?: MailType;
  from?: string;
  subject: string;
  text: string[];
  answers?: string[];
  hint?: string;
  /** One quiet line (60 characters) the idle-screen screensaver may show. A nudge, never the answer. */
  saver?: string;
  /** What the sender says back once it is solved. */
  reply?: string[];
  chapter?: number;
  goal?: Goal;
  file?: RawFile;
}

export interface Pools {
  senders: Record<MailType, string[]>;
  riddles: RawMail[];
  challenges: RawMail[];
  hunts: RawMail[];
  lore: RawMail[];
}

/** The story: its days in order. The pools feed the daily stream. */
export interface Book { story: RawMail[]; pools: Pools }

export type Stream = 'story' | 'daily';
/** Which message: story day n, or global day n of the daily stream. */
export interface MailRef { stream: Stream; n: number }

/** The key a message is stored under in the profile: s5 (story day 5) or d42 (daily, global day 42). */
export const keyOf = (stream: Stream, n: number) => (stream === 'story' ? 's' : 'd') + n;

export function parseKey(key: string): MailRef | null {
  const m = /^([sd])([1-9][0-9]{0,5})$/.exec(key);
  return m ? { stream: m[1] === 's' ? 'story' : 'daily', n: Number(m[2]) } : null;
}

/** One day's message, ready to show: tags filled in, the file named. */
export interface Mail {
  /** The profile key: s5 or d42. */
  key: string;
  stream: Stream;
  /** The story day (1..), or the global day number for the daily stream. */
  n: number;
  type: MailType;
  from: string;
  subject: string;
  body: string[];
  /** Riddles and hunts. Empty for the others. */
  answers: string[];
  hint?: string;
  saver?: string;
  reply: string[];
  chapter?: number;
  goal?: Goal;
  file?: { dir: string[]; name: string; text?: string[]; run?: 'fall'; fall?: string[] };
  /** Daily only: the id of the pool entry this day was given, and its sender as written (tags not filled). A save keeps both. */
  pick?: string;
  sender?: string;
}

/** Merge the loaded mail/*.yaml files (one story, one pools) into a Book. */
export function loadBook(files: unknown[]): Book {
  let story: RawMail[] | undefined;
  let pools: Pools | undefined;
  for (const f of files as { kind?: string; days?: RawMail[] }[]) {
    if (f?.kind === 'story' && Array.isArray(f.days)) story = f.days;
    else if (f?.kind === 'pools') pools = f as unknown as Pools;
  }
  if (!story || !pools) throw new Error('mail/ needs a story file (kind: story) and a pools file (kind: pools)');
  return { story, pools };
}

/**
 * The phone number of the board (the BBS). Story day 5's mail gives it to the player, who dials it
 * at the DOS prompt with `ATDT 555-0193`. The BBS program imports this, so there is one copy.
 */
export const BBS_NUMBER = '555-0193';

/**
 * The phone number of the shop (Mail order), dialled the same way. Not a secret: it is in MODEM.TXT,
 * on the Mail order page and in story day 5's mail. Only a second way in, beside the menu.
 */
export const SHOP_NUMBER = '555-0150';

/** The registration code for the shareware card game "PATIENCE OF THE GHOST" (on the PANES desktop). Story day 12's mail gives it. */
export const PATIENCE_CODE = 'GHOST-4417';

// ── Tags ─────────────────────────────────────────────────────────────────
// Content never hard-codes a name: <NET> becomes BRAND.net, and so on. <BBS> is the board's phone number, <SHOP> the shop's, <PATIENCE> the card game's code.
export const TAGS: Record<string, string> = {
  NET: BRAND.net, COMPANY: BRAND.company, PC: BRAND.pc, GUI: BRAND.gui, EXE: BRAND.exe, GAME: BRAND.game, BBS: BBS_NUMBER, SHOP: SHOP_NUMBER, PATIENCE: PATIENCE_CODE,
};
/** Tags that only mean something with a message around them. */
export const MESSAGE_TAGS = ['DAY', 'FILE'] as const;
export const TAG_RE = /<([A-Z]+)>/g;

export function fillTags(s: string, extra: Record<string, string> = {}): string {
  return s.replace(TAG_RE, (m, k: string) => extra[k] ?? TAGS[k] ?? m);
}

// ── Days and dates ───────────────────────────────────────────────────────
const [EY, EM, ED] = MAIL_EPOCH.split('-').map(Number);
const MS_DAY = 86_400_000;
/** Whole days since 1970, from a calendar date. UTC arithmetic, so a clock change never shifts it. */
const dayCount = (y: number, m0: number, d: number) => Date.UTC(y, m0, d) / MS_DAY;

/**
 * Today's day number: 1 on the epoch date, 2 the day after, and so on, by the
 * player's local calendar (a late night counts for the date on their wall).
 * Before the epoch it stays 1.
 */
export function dayNumber(now: Date): number {
  const diff = dayCount(now.getFullYear(), now.getMonth(), now.getDate()) - dayCount(EY, EM - 1, ED);
  return Math.max(1, Math.round(diff) + 1);
}

/** The calendar date of a day number, in UTC fields (read with getUTC*). */
export const dateOfDay = (day: number) => new Date(Date.UTC(EY, EM - 1, ED + Math.max(1, day) - 1));

const two = (n: number) => String(n).padStart(2, '0');

/** 1993 DOS style: MM-DD-YY. */
export function dosDate(day: number): string {
  const d = dateOfDay(day);
  return `${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}-${two(d.getUTCFullYear() % 100)}`;
}

/** A believable time of day for a message's file in a directory listing. */
export function dosTime(day: number): string {
  const h = 1 + ((day * 5) % 12);
  return `${h}:${two((day * 17) % 60)}${day % 2 ? 'a' : 'p'}`;
}

// ── The generator ────────────────────────────────────────────────────────
/** A small, fast seeded random number generator. Same seed, same numbers, on every device. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How the generator mixes the types: mostly riddles, with the rest evenly. */
const MIX: [MailType, number][] = [['riddle', 0.4], ['challenge', 0.2], ['hunt', 0.2], ['lore', 0.2]];

function poolOf(book: Book, type: MailType): RawMail[] {
  const p = book.pools;
  return type === 'riddle' ? p.riddles : type === 'challenge' ? p.challenges : type === 'hunt' ? p.hunts : p.lore;
}

/** How many story days are written. After the last, no more story mail arrives. */
export const storyLength = (book: Book) => book.story.reduce((m, e) => Math.max(m, e.day ?? 0), 0);

function build(raw: RawMail, stream: Stream, day: number, type: MailType, from: string): Mail {
  const hasFile = !!raw.file;
  const fileName = raw.file
    ? raw.file.name ?? `${raw.file.base ?? ''}${String(day % 10000).padStart(4, '0')}.${raw.file.ext ?? 'TXT'}`
    : '';
  const tags = { DAY: String(day), FILE: fileName };
  const fill = (s: string) => fillTags(s, tags);
  return {
    key: keyOf(stream, day), stream, n: day, type, from: fill(from), subject: fill(raw.subject), body: raw.text.map(fill),
    ...(stream === 'daily' ? { pick: raw.id, sender: from } : {}),
    answers: [...(raw.answers ?? [])],
    hint: raw.hint ? fill(raw.hint) : undefined,
    saver: raw.saver ? fill(raw.saver) : undefined,
    reply: (raw.reply ?? []).map(fill),
    chapter: raw.chapter,
    goal: raw.goal ? { ...raw.goal } : undefined,
    file: hasFile
      ? {
        dir: raw.file!.dir.map(fill), name: fileName, text: raw.file!.text?.map(fill),
        run: raw.file!.run, fall: raw.file!.fall?.map(fill),
      }
      : undefined,
  };
}

/** Story day k (1..storyLength), or undefined past the end of the story. */
export function storyMail(book: Book, k: number): Mail | undefined {
  const hand = book.story.find((m) => m.day === k);
  return hand ? build(hand, 'story', k, hand.type!, hand.from!) : undefined;
}

/** Which pool entry a day was given, and its sender as written. What a save remembers. */
export interface DailySnap { pick: string; sender: string }

/** Every pool entry with the type of its pool, in a fixed order. */
function allEntries(book: Book): { type: MailType; entry: RawMail }[] {
  return MAIL_TYPES.flatMap((type) => poolOf(book, type).map((entry) => ({ type, entry })));
}

/** What the generator picks for a day, from the seed alone. */
function generate(book: Book, d: number): { type: MailType; entry: RawMail; sender: string } {
  const rng = mulberry32(d);
  const roll = rng();
  let acc = 0;
  let type: MailType = 'lore';
  for (const [t, w] of MIX) { acc += w; if (roll < acc) { type = t; break; } }
  const pool = poolOf(book, type);
  const entry = pool[Math.floor(rng() * pool.length)];
  const senders = book.pools.senders[type];
  const sender = entry.from ?? senders[Math.floor(rng() * senders.length)];
  return { type, entry, sender };
}

const dayOfArg = (day: number) => (Number.isFinite(day) ? Math.max(1, Math.floor(day)) : 1);

/** The pick the generator makes for a global day (its pool entry's id and sender), to be stored in the save. */
export function dailyPick(book: Book, day: number): DailySnap {
  const g = generate(book, dayOfArg(day));
  return { pick: g.entry.id ?? '', sender: g.sender };
}

/**
 * The daily message for a global day number. From the seed (the day number), the same day
 * gives the same message on every device, as long as the pools have not changed. A save
 * therefore stores the pool entry id and sender each day was given (`snap`), and every stored
 * day resolves from that, so appending to the pools never rewrites a day the player has seen.
 * A snap whose entry no longer exists falls back to the seed.
 */
export function dailyMail(book: Book, day: number, snap?: Partial<DailySnap>): Mail {
  const d = dayOfArg(day);
  if (snap?.pick) {
    const hit = allEntries(book).find((e) => e.entry.id === snap.pick);
    if (hit) {
      const senders = book.pools.senders[hit.type];
      const sender = hit.entry.from ?? (typeof snap.sender === 'string' && snap.sender ? snap.sender : senders[d % senders.length]);
      return build(hit.entry, 'daily', d, hit.type, sender);
    }
  }
  const g = generate(book, d);
  return build(g.entry, 'daily', d, g.type, g.sender);
}

/** A message by its profile key (s5, d42), or undefined if there is no such message. */
export function mailByKey(book: Book, key: string): Mail | undefined {
  const ref = parseKey(key);
  if (!ref) return undefined;
  return ref.stream === 'story' ? storyMail(book, ref.n) : dailyMail(book, ref.n);
}

// ── Replies ──────────────────────────────────────────────────────────────
/** Lower case, no punctuation, single spaces. */
export function wordsOf(s: string): string {
  return s.toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * What a reply is compared as: case, spaces and punctuation do not matter, nor
 * does a lead-in such as "it is a" or "the". "It's the Clock!" equals "clock".
 */
export function normaliseAnswer(s: string): string {
  return wordsOf(s)
    .replace(/^(?:(?:the answer is|it is|its|it was|is it|answer) )/, '')
    .replace(/^(?:(?:a|an|the) )+/, '')
    .replace(/ /g, '');
}

export function isAnswer(msg: Pick<Mail, 'answers'>, reply: string): boolean {
  const r = normaliseAnswer(reply);
  return r !== '' && msg.answers.some((a) => normaliseAnswer(a) === r);
}

/** Wrong replies needed before a riddle's hint line appears. */
export const HINT_AFTER = 3;

export const canReply = (msg: Pick<Mail, 'type'>) => msg.type === 'riddle' || msg.type === 'hunt';

// ── Challenges ───────────────────────────────────────────────────────────
/** What a finished chapter looked like, for checking a goal. */
export interface WinInfo {
  chapter: number;
  moves: number;
  hints: number;
  ms: number;
  rank: RankName;
  /** When it ended (ms since 1970). */
  at: number;
}

export function goalMet(goal: Goal, w: WinInfo): boolean {
  if (goal.moves !== undefined && w.moves > goal.moves) return false;
  if (goal.no_hints && w.hints > 0) return false;
  if (goal.seconds !== undefined && w.ms > goal.seconds * 1000) return false;
  if (goal.rank && RANK_NAMES.indexOf(w.rank) > RANK_NAMES.indexOf(goal.rank)) return false;
  return true;
}

/** "Escape THE CELL in 90 moves or fewer, with no hints." */
export function goalText(goal: Goal, title: string): string {
  const parts: string[] = [];
  if (goal.moves !== undefined) parts.push(`in ${goal.moves} moves or fewer`);
  if (goal.seconds !== undefined) {
    const s = goal.seconds;
    parts.push(`in ${s % 60 === 0 ? `${s / 60} minute${s === 60 ? '' : 's'}` : `${s} seconds`} or less`);
  }
  if (goal.rank) parts.push(`with the rank ${goal.rank} or better`);
  if (goal.no_hints) parts.push('with no hints');
  return `Escape ${title} ${parts.join(', ')}.`;
}

// ── The share line ───────────────────────────────────────────────────────
/**
 * One spoiler-free line to paste anywhere. Never holds the answer.
 *   DOSCAPE MAIL #42 ░░▓ solved in 3 tries · 12 days running   (daily, global day 42)
 *   DOSCAPE STORY 5/30 ▓ read · 12 days running                 (story)
 * Each wrong reply is a light block, the right one a dark block.
 */
export function shareLine(msg: Pick<Mail, 'stream' | 'n' | 'type'>, rec: MailDay | undefined, streak: number, storyTotal = 0): string {
  // The daily message has a number everyone shares; a story message only says how far along it is.
  const head = msg.stream === 'daily' ? `${BRAND.game} MAIL #${msg.n}` : `${BRAND.game} STORY ${msg.n}/${storyTotal}`;
  let mid: string;
  if (msg.type === 'lore') mid = rec?.opened ? '\u2593 read' : '\u2591 not read yet';
  else if (!rec?.solved) mid = '\u2591 not solved yet';
  else if (msg.type === 'challenge') mid = '\u2593 goal met';
  else {
    const wrong = rec.tries;
    const blocks = '\u2591'.repeat(Math.min(wrong, 6)) + '\u2593' + (wrong > 6 ? '+' : '');
    mid = `${blocks} solved in ${wrong + 1} ${wrong === 0 ? 'try' : 'tries'}`;
  }
  const tail = streak > 0 ? ` \u00b7 ${streak} day${streak === 1 ? '' : 's'} running` : '';
  return `${head} ${mid}${tail}`;
}

// ── Reflowing a message to the screen ────────────────────────────────────
/**
 * A line that must keep its own line break: indented, a list item ("- bread", "1. DUFF"), or with a run of
 * spaces inside it (a table, a signature). Everything else is prose.
 */
export const isPreformatted = (l: string) => /^\s/.test(l) || /\S {2,}\S/.test(l) || /^(?:[-*]|\d+[.)]) /.test(l);

/** Greedy word wrap. A word longer than the width is cut. */
export function wrapWords(text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (let w of text.split(/\s+/).filter(Boolean)) {
    while (w.length > width) {
      if (line) { out.push(line); line = ''; }
      out.push(w.slice(0, width));
      w = w.slice(width);
    }
    if (!line) line = w;
    else if (line.length + 1 + w.length <= width) line += ' ' + w;
    else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  return out;
}

/**
 * A message body, laid out for a screen `width` characters wide. The text is written in short lines, but a
 * narrow screen would wrap each of them a second time and leave them ragged. So the lines of each paragraph
 * (a blank line ends one) are joined and wrapped again to the real width. A preformatted line (see
 * isPreformatted) keeps its own line, and ends the paragraph before it.
 */
export function reflow(lines: string[], width: number): string[] {
  const out: string[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push(...wrapWords(para.join(' '), width));
    para = [];
  };
  for (const l of lines) {
    if (!l.trim()) { flush(); out.push(''); }
    else if (isPreformatted(l)) { flush(); out.push(l); }
    else para.push(l.trim());
  }
  flush();
  return out;
}
