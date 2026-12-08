// The mail, in two streams: the STORY (hand-written, delivered relative to the player)
// and the DAILY message (generated from a seed, the same for everyone on the same date).
// Every hand-written day and a year of generated days are checked.

import { describe, it, expect } from 'vitest';
import {
  MAIL_EPOCH, BBS_NUMBER, PATIENCE_CODE, dayNumber, dosDate, dateOfDay, storyMail, dailyMail, mailByKey, keyOf, parseKey,
  storyLength, isAnswer, normaliseAnswer, shareLine, goalMet, goalText, mulberry32, wordsOf, RANK_NAMES, MAIL_TYPES, isPreformatted,
  type Book, type Mail, type RawMail,
} from '../src/engine/mail';
import { BOOK } from '../src/engine/mailbook';
import { validateMail, MINIMUMS, MAX_LINE, MAX_PROSE, SAVER_MAX, type MailContext } from '../src/engine/mailcheck';
import {
  newMail, fixMail, bumpStreak, streakNow, openMessage, sendReply, unreadCount, newLabel, newMailText,
  checkChallenges, inboxRefs, ensureFirstDay, solvedCount, huntFiles, arrivalDay, type MailState,
} from '../src/engine/mailstate';
import { achievements, achieveLogText, unlockedCount } from '../src/engine/achievements';
import { dosExtras } from '../src/engine/extras';
import { saverLine } from '../src/engine/saver';
import { dosStep, HELP } from '../src/engine/dos';
import { newProfile, fixProfile, exportCode, importCode, recordWin, type Profile } from '../src/profile';
import { noteWin } from '../src/session';
import { getChapter, startChapter } from '../src/engine/chapters';
import { step, solvePuzzle, RANKS } from '../src/engine/game';
import { BRAND } from '../src/brand';

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const FILES = import.meta.glob('/mail/*.yaml', { eager: true, import: 'default' }) as Record<string, Data>;
const STORY = Object.values(FILES).find((f) => f.kind === 'story')!;
const POOLS = Object.values(FILES).find((f) => f.kind === 'pools')!;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** The chapters as the build sees them: which exist, and the shortest known win. */
const CTX: MailContext = { chapters: {} };
for (const n of [1, 2]) {
  const ch = getChapter(n)!;
  CTX.chapters[n] = { par: ch.par, minMoves: ch.solution.filter((c) => typeof c === 'string').length };
}

const S = (k: number) => storyMail(BOOK, k)!;
const D = (d: number) => dailyMail(BOOK, d);
const LAST = storyLength(BOOK);
const STORY_DAYS = Array.from({ length: LAST }, (_, i) => i + 1);
const YEAR = Array.from({ length: 365 }, (_, i) => i + 1);
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const rec = (m: MailState, key: string) => m.msgs[key];

/** A profile whose first log-on was global day `first`. */
function playerFrom(first: number): Profile {
  const p = newProfile(0);
  ensureFirstDay(p.mail, first);
  return p;
}
/** A profile that has opened one message, on global day `today`. */
function opened(msg: Mail, today: number, now = 1_000_000, first = today): Profile {
  const p = playerFrom(first);
  openMessage(p.mail, msg, today, now);
  return p;
}
const refKeys = (p: Profile, today: number) => inboxRefs(p.mail, BOOK, today).map((r) => keyOf(r.stream, r.n));

describe('the day number', () => {
  it('counts whole local calendar days from the epoch, and never goes below 1', () => {
    expect(MAIL_EPOCH).toBe('2026-12-01');
    expect(dayNumber(at(2026, 12, 1))).toBe(1);
    expect(dayNumber(at(2026, 12, 2))).toBe(2);
    expect(dayNumber(at(2026, 12, 8))).toBe(8);
    expect(dayNumber(at(2027, 1, 1))).toBe(32);
    expect(dayNumber(at(2027, 6, 1))).toBe(183);
    expect(dayNumber(at(2026, 11, 30))).toBe(1);
    expect(dayNumber(at(2020, 6, 1))).toBe(1);
  });
  it('is by the calendar date on the wall: 00:01 and 23:59 are the same day', () => {
    expect(dayNumber(at(2026, 12, 5, 0, 1))).toBe(5);
    expect(dayNumber(at(2026, 12, 5, 23, 59))).toBe(5);
    expect(dayNumber(at(2026, 12, 6, 0, 0))).toBe(6);
  });
  it('goes up by exactly 1 each day all through 2027, daylight-saving changes included', () => {
    for (const h of [0, 1, 2, 3, 12, 23]) {
      let prev = dayNumber(new Date(2027, 0, 1, h, 30));
      for (let i = 1; i < 366; i++) {
        const n = dayNumber(new Date(2027, 0, 1 + i, h, 30));
        expect(n, `day ${i} at ${h}:30`).toBe(prev + 1);
        prev = n;
      }
    }
    for (const [m, d] of [[3, 14], [3, 28], [10, 31], [11, 7]]) {
      expect(dayNumber(new Date(2027, m - 1, d + 1, 0, 5)) - dayNumber(new Date(2027, m - 1, d, 23, 55))).toBe(1);
    }
  });
  it('turns a day number back into a 1993-style date', () => {
    expect(dosDate(1)).toBe('12-01-26');
    expect(dosDate(31)).toBe('12-31-26');
    expect(dosDate(32)).toBe('01-01-27');
    expect(dateOfDay(1).getUTCDate()).toBe(1);
  });
  it('keys messages by stream: s5 is story day 5, d42 is global day 42', () => {
    expect(keyOf('story', 5)).toBe('s5');
    expect(keyOf('daily', 42)).toBe('d42');
    expect(parseKey('s5')).toEqual({ stream: 'story', n: 5 });
    expect(parseKey('d42')).toEqual({ stream: 'daily', n: 42 });
    for (const bad of ['', 'x5', 's', 's0', 'd-1', 's5x', '5', 'sNaN']) expect(parseKey(bad), bad).toBeNull();
    expect(mailByKey(BOOK, 's5')).toEqual(S(5));
    expect(mailByKey(BOOK, 'd42')).toEqual(D(42));
    expect(mailByKey(BOOK, 's999')).toBeUndefined();
  });
});

/** Everything that makes a message playable. */
function checkMessage(m: Mail, label: string) {
  expect(m.from.trim(), label).not.toBe('');
  expect(m.subject.trim(), label).not.toBe('');
  expect(m.body.length, label).toBeGreaterThan(0);
  for (const l of [...m.body, ...m.reply, m.subject, m.from]) {
    // Prose is reflowed to the screen; a preformatted line keeps its own break and must fit the menu's text width.
    expect(l.length, `${label}: "${l}"`).toBeLessThanOrEqual(m.body.includes(l) || m.reply.includes(l) ? (isPreformatted(l) ? MAX_LINE : MAX_PROSE) : MAX_PROSE);
    expect(l, label).not.toMatch(/<[A-Z]+>/); // every tag was filled in
  }
  if (m.type === 'riddle' || m.type === 'hunt') {
    expect(m.answers.length, label).toBeGreaterThan(0);
    for (const a of m.answers) {
      expect(a.trim(), label).not.toBe('');
      expect(isAnswer(m, a), `${label}: its own answer "${a}" is refused`).toBe(true);
      expect(isAnswer(m, a.toUpperCase() + '!'), label).toBe(true);
    }
    expect(isAnswer(m, 'zzzz nothing'), label).toBe(false);
  }
  if (m.type === 'hunt') {
    const f = m.file!;
    expect(f.name, label).toMatch(/^[A-Z0-9_]{1,8}\.[A-Z0-9]{1,3}$/);
    f.dir.forEach((seg) => expect(seg, label).toMatch(/^[A-Z0-9_]{1,8}$/));
    const hay = ` ${wordsOf((f.run ? (f.fall ?? []) : (f.text ?? [])).join(' '))} `;
    expect(m.answers.some((a) => hay.includes(` ${wordsOf(a)} `)), `${label}: the answer is not in the file`).toBe(true);
    if (m.stream === 'daily') expect(m.body.join(' '), label).toContain(f.name);
  }
  if (m.type === 'challenge') {
    const facts = CTX.chapters[m.chapter!];
    expect(facts, `${label}: chapter ${m.chapter} does not exist`).toBeTruthy();
    const g = m.goal!;
    expect(Object.keys(g).length, label).toBeGreaterThan(0);
    if (g.moves !== undefined) expect(g.moves, label).toBeGreaterThanOrEqual(Math.max(1, facts.minMoves!));
    if (g.rank) expect(RANK_NAMES.slice(0, 3)).toContain(g.rank);
    expect(goalText(g, 'X'), label).toMatch(/^Escape X /);
  }
  if (m.saver) {
    expect(m.saver.length, label).toBeLessThanOrEqual(SAVER_MAX);
    for (const a of m.answers) expect(` ${wordsOf(m.saver)} `, `${label}: saver gives away "${a}"`).not.toContain(` ${wordsOf(a)} `);
  }
}

describe('the STORY stream: thirty hand-written days', () => {
  it('has at least 30 days, with no gaps, and passes the checker', () => {
    expect(LAST).toBeGreaterThanOrEqual(30);
    expect(STORY.days.map((d: RawMail) => d.day)).toEqual(STORY_DAYS);
    expect(validateMail(STORY, 'mail/story.yaml', CTX)).toEqual([]);
  });
  it('every day is a complete, solvable message', () => {
    for (const k of STORY_DAYS) checkMessage(S(k), `story ${k}`);
  });
  it('has no day past the end', () => {
    expect(storyMail(BOOK, LAST + 1)).toBeUndefined();
    expect(storyMail(BOOK, 0)).toBeUndefined();
  });
  it('shows its cast, uses every type, and gives every day a screensaver line', () => {
    const from = new Set(STORY_DAYS.map((k) => S(k).from));
    expect(from).toEqual(new Set([`SYSOP@${BRAND.net}`, 'NIGHTJAR', 'J. PELL (RECORDS)', `SYSTEM@${BRAND.net}`]));
    expect(new Set(STORY_DAYS.map((k) => S(k).type))).toEqual(new Set(MAIL_TYPES));
    for (const k of STORY_DAYS) {
      expect(S(k).stream).toBe('story');
      expect(S(k).saver, `story ${k}`).toBeTruthy();
    }
  });
  it('story day 5 is the sysop giving the board phone number', () => {
    const m = S(5);
    expect(BBS_NUMBER).toBe('555-0193');
    expect(m.type).toBe('lore');
    expect(m.from).toBe(`SYSOP@${BRAND.net}`);
    expect(m.body.join('\n')).toContain(`ATDT ${BBS_NUMBER}`);
  });
  it('story day 12 gives the card game code, from someone who is not the sysop', () => {
    const m = S(12);
    expect(PATIENCE_CODE).toBe('GHOST-4417');
    expect(m.type).toBe('lore');
    expect(m.from).not.toMatch(/SYSOP/);
    expect(m.body.join('\n')).toContain(PATIENCE_CODE);
  });
  it('story day 20 is the LEAVES.COM attachment', () => {
    expect(S(20).file).toMatchObject({ dir: ['TEMP'], name: 'LEAVES.COM', run: 'fall' });
  });
});

describe('the DAILY stream: one message a day for everyone', () => {
  it('gives every one of 365 days a valid message, all made by the generator', () => {
    for (const d of YEAR) {
      const m = D(d);
      checkMessage(m, `daily ${d}`);
      expect(m.stream).toBe('daily');
      expect(m.n).toBe(d);
      expect(m.key).toBe(`d${d}`);
    }
  });
  it('is deterministic per global day: the same day is the same message', () => {
    for (const d of [1, 5, 31, 100, 183, 365, 1000]) {
      expect(D(d)).toEqual(D(d));
      expect(dailyMail(clone(BOOK), d)).toEqual(D(d));
    }
    expect(JSON.stringify(YEAR.map(D))).toBe(JSON.stringify(YEAR.map(D)));
    const a = mulberry32(42), b = mulberry32(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
  it('is the same for two players who start on different days, on the same date', () => {
    const early = playerFrom(10), late = playerFrom(90);
    expect(mailByKey(BOOK, 'd100')).toEqual(mailByKey(BOOK, 'd100'));
    expect(refKeys(early, 100)).toContain('d100');
    expect(refKeys(late, 100)).toContain('d100');
    expect(D(100).subject).toBe(D(100).subject);
  });
  it('mixes all four types over a year, with no day the same as the next', () => {
    const msgs = YEAR.map(D);
    const count = (t: string) => msgs.filter((m) => m.type === t).length;
    for (const t of MAIL_TYPES) expect(count(t), t).toBeGreaterThan(20);
    expect(count('riddle')).toBeGreaterThan(count('lore'));
    expect(msgs.filter((m, i) => i && m.subject === msgs[i - 1].subject).length).toBeLessThan(15);
    expect(new Set(msgs.map((m) => m.subject)).size).toBeGreaterThan(50);
  });
  it('names a hunt file after its day, so no two files share a place, in either stream', () => {
    const where = (m: Mail) => [...m.file!.dir, m.file!.name].join('\\');
    const all = [...STORY_DAYS.map(S), ...Array.from({ length: 800 }, (_, i) => D(i + 1))].filter((m) => m.type === 'hunt');
    expect(new Set(all.map(where)).size).toBe(all.length);
  });
  it('has every pool at its minimum size and every entry carrying a saver line', () => {
    expect(POOLS.riddles.length).toBeGreaterThanOrEqual(MINIMUMS.riddles);
    expect(POOLS.hunts.length).toBeGreaterThanOrEqual(MINIMUMS.hunts);
    expect(POOLS.lore.length).toBeGreaterThanOrEqual(MINIMUMS.lore);
    expect(new Set(POOLS.challenges.map((c: RawMail) => c.chapter))).toEqual(new Set([1, 2]));
    for (const k of ['riddles', 'challenges', 'hunts', 'lore']) for (const e of POOLS[k]) expect(e.saver, `${k}: ${e.subject}`).toBeTruthy();
    expect(validateMail(POOLS, 'mail/pools.yaml', CTX)).toEqual([]);
  });
});

describe('delivery: what is in the inbox on a given day', () => {
  it('delivers story day k on the k-th calendar day since the first log-on', () => {
    const p = playerFrom(183); // first log-on 2027-06-01
    for (let k = 1; k <= LAST; k++) {
      const today = 183 + k - 1;
      expect(refKeys(p, today), `day ${k}`).toContain(`s${k}`);
      if (k > 1) expect(refKeys(p, today - 1), `day ${k} is not early`).not.toContain(`s${k}`);
      expect(arrivalDay(p.mail, { stream: 'story', n: k }, today)).toBe(today);
    }
  });
  it('a late starter (first log-on 2027-06-01) gets the BBS mail on 2027-06-05', () => {
    const first = dayNumber(at(2027, 6, 1));
    const p = playerFrom(first);
    const on = (m: number, d: number) => dayNumber(at(2027, m, d));
    expect(refKeys(p, on(6, 4))).not.toContain('s5');
    expect(refKeys(p, on(6, 5))).toContain('s5');
    expect(refKeys(p, on(6, 5))[0]).toBe('s5'); // newest first, story ahead of the daily of the same day
    expect(S(5).body.join('\n')).toContain(`ATDT ${BBS_NUMBER}`);
    expect(dosDate(arrivalDay(p.mail, { stream: 'story', n: 5 }, on(6, 5)))).toBe('06-05-27');
  });
  it('and LEAVES.COM only after opening story day 20, 19 days later', () => {
    const first = dayNumber(at(2027, 6, 1));
    const p = playerFrom(first);
    const day20 = dayNumber(at(2027, 6, 20));
    expect(day20 - first).toBe(19);
    const root = () => dosStep([], 'dir', new Date(), dosExtras(p)).lines.map((l) => l.text).join('\n');
    const run = () => dosStep(['TEMP'], 'leaves', new Date(), dosExtras(p));
    expect(refKeys(p, day20 - 1)).not.toContain('s20');
    expect(refKeys(p, day20)).toContain('s20');
    // It has arrived, but is not on the drive until it is opened.
    expect(root()).not.toMatch(/TEMP/);
    expect(run().launch).toBeUndefined();
    openMessage(p.mail, S(20), day20, 5_000);
    expect(root()).toMatch(/TEMP\s+<DIR>/);
    const r = run();
    expect(r.launch).toBe('fall');
    expect(r.fallMessage).toContain('AUTUMN');
    expect(dosStep(['TEMP'], 'dir', new Date(), dosExtras(p)).lines.map((l) => l.text).join('\n')).toContain('06-20-27'); // dated its arrival
  });
  it('a player who skips days still finds every earlier story mail waiting', () => {
    const p = playerFrom(10);
    openMessage(p.mail, S(1), 10, 1);
    // Away for 14 days. On day 24 the story has reached day 15; nothing was lost.
    const keys = refKeys(p, 24);
    for (let k = 1; k <= 15; k++) expect(keys, `story ${k}`).toContain(`s${k}`);
    expect(keys).not.toContain('s16');
    // Everything between is unread except the one opened.
    expect(unreadCount(p.mail, BOOK, 24)).toBe(keys.length - 1);
    // Opening them late works, and never counts as a log-on for that old day.
    openMessage(p.mail, S(5), 24, 99);
    expect(rec(p.mail, 's5').opened).toBe(99);
    expect(p.mail.streak.lastDay).toBe(10);
    expect(unreadCount(p.mail, BOOK, 24)).toBe(keys.length - 2);
  });
  it('stops after the last story day; the daily carries on', () => {
    const p = playerFrom(1);
    const keys = refKeys(p, 100);
    expect(keys.filter((k) => k[0] === 's')).toHaveLength(LAST);
    expect(keys.filter((k) => k[0] === 'd')).toHaveLength(100);
    expect(keys).not.toContain(`s${LAST + 1}`);
  });
  it('starts the daily stream on the first day: no backlog before it', () => {
    const p = playerFrom(90);
    const d = refKeys(p, 93).filter((k) => k[0] === 'd');
    expect(d).toEqual(['d93', 'd92', 'd91', 'd90']);
    expect(refKeys(p, 93)).not.toContain('d89');
  });
  it('lists newest first, taking nothing away as days pass', () => {
    const p = playerFrom(5);
    expect(refKeys(p, 5)).toEqual(['s1', 'd5']);
    expect(refKeys(p, 6)).toEqual(['s2', 'd6', 's1', 'd5']);
    expect(refKeys(p, 7)).toEqual(['s3', 'd7', 's2', 'd6', 's1', 'd5']);
  });
  it('a clock that goes back never breaks the inbox', () => {
    const m = newMail();
    m.firstDay = 50;
    expect(refKeys({ mail: m } as Profile, 20)).toEqual(['s1', 'd20']);
    ensureFirstDay(m, 20);
    expect(m.firstDay).toBe(20);
  });
  it('counts new mail from both streams, calmly: 9+ at most', () => {
    expect(unreadCount(newMail(), BOOK, 8)).toBe(2); // story 1 and today's daily
    const p = playerFrom(8);
    expect(unreadCount(p.mail, BOOK, 8)).toBe(2);
    openMessage(p.mail, S(1), 8, 1);
    expect(unreadCount(p.mail, BOOK, 8)).toBe(1);
    openMessage(p.mail, D(8), 8, 2);
    expect(unreadCount(p.mail, BOOK, 8)).toBe(0);
    expect(unreadCount(p.mail, BOOK, 9)).toBe(2);
    expect([0, 1, 9, 10, 37].map(newLabel)).toEqual(['0', '1', '9', '9+', '9+']);
    expect(newMailText(0)).toBe('No new mail.');
    expect(newMailText(1)).toBe('1 new message.');
    expect(newMailText(25)).toBe('9+ new messages.');
    expect(newMailText(unreadCount(p.mail, BOOK, 40))).toBe('9+ new messages.');
  });
  it('marks a story message solved by reading it, and does not set the time twice', () => {
    const m = newMail();
    expect(openMessage(m, S(1), 1, 100)).toBe(true);
    expect(openMessage(m, S(1), 1, 200)).toBe(false);
    expect(rec(m, 's1')).toMatchObject({ opened: 100, solved: true, solvedAt: 100 });
  });
});

describe('the checker rejects bad mail with a clear message', () => {
  const bad = (mutate: (story: Data, pools: Data) => void, kind: 'story' | 'pools' = 'story') => {
    const story = clone(STORY), pools = clone(POOLS);
    mutate(story, pools);
    return validateMail(kind === 'story' ? story : pools, 'x.yaml', CTX).map((i) => `${i.path}: ${i.message}`).join('\n');
  };
  const challengeDay = STORY_DAYS.find((k) => S(k).type === 'challenge')! - 1;
  const riddleDay = STORY_DAYS.find((k) => S(k).type === 'riddle')! - 1;
  const huntDay = STORY_DAYS.find((k) => S(k).type === 'hunt' && !S(k).file!.run)! - 1;

  it('refuses a chapter that does not exist', () => {
    expect(bad((c) => { c.days[challengeDay].chapter = 9; })).toMatch(/chapter 9 does not exist/);
  });
  it('refuses a goal that cannot be met', () => {
    const min = CTX.chapters[1].minMoves!;
    expect(bad((c) => { Object.assign(c.days[challengeDay], { chapter: 1, goal: { moves: min - 1 } }); })).toMatch(/impossible/);
    expect(bad((c) => { Object.assign(c.days[challengeDay], { chapter: 1, goal: { moves: 0 } }); })).toMatch(/1 or more/);
    expect(bad((c) => { Object.assign(c.days[challengeDay], { chapter: 1, goal: { rank: 'GHOST', moves: min - 1 } }); })).toMatch(/impossible/);
    expect(bad((c) => { Object.assign(c.days[challengeDay], { chapter: 1, goal: {} }); })).toMatch(/at least one/);
    expect(bad((c) => { Object.assign(c.days[challengeDay], { chapter: 1, goal: { rank: 'LUCKY' } }); })).toMatch(/lowest rank/);
    expect(bad((c) => { Object.assign(c.days[challengeDay], { chapter: 1, goal: { seconds: 5 } }); })).toMatch(/30 to 7200/);
  });
  it('refuses a gap, a repeat and a short story', () => {
    expect(bad((c) => { c.days.splice(3, 1); })).toMatch(/day 4 is missing/);
    expect(bad((c) => { c.days[4].day = 2; })).toMatch(/written twice/);
    expect(bad((c) => { c.days.length = 10; })).toMatch(/at least 30/);
  });
  it('refuses a riddle with no answer, or one that gives its answer away', () => {
    expect(bad((c) => { c.days[riddleDay].answers = []; })).toMatch(/at least one accepted answer/);
    expect(bad((c) => { c.days[riddleDay].text.push(`The answer is ${c.days[riddleDay].answers[0]}`); })).toMatch(/gives away/);
  });
  it('refuses a hunt whose file does not hold the answer, or has a bad name', () => {
    expect(bad((c) => { c.days[huntDay].answers = ['nowhereinthefile']; })).toMatch(/could never be solved/);
    expect(bad((c) => { c.days[huntDay].file.name = 'not a dos name.txt'; })).toMatch(/DOS file name/);
  });
  it('refuses two hunts at the same place', () => {
    expect(bad((c) => {
      const other = c.days.findIndex((d: Data, i: number) => d.type === 'hunt' && i !== huntDay && !d.file.run);
      c.days[other].file = clone(c.days[huntDay].file);
    })).toMatch(/already used/);
  });
  it('refuses lines too long for the screen, and unknown tags', () => {
    expect(bad((c) => { c.days[0].text.push('x'.repeat(MAX_PROSE + 1)); })).toMatch(/limit is 76/);
    // A preformatted line (indented, a list item, a table) cannot be reflowed: it must fit the menu's 58 columns.
    expect(MAX_LINE).toBe(58);
    expect(bad((c) => { c.days[0].text.push('  ' + 'x'.repeat(MAX_LINE)); })).toMatch(/limit is 58/);
    expect(bad((c) => { c.days[0].text.push('- ' + 'word '.repeat(12)); })).toMatch(/limit is 58/);
    expect(bad((c) => { c.days[0].text.push('word '.repeat(14).trim()); })).toBe(''); // prose of 69 characters is fine
    expect(bad((c) => { c.days[0].text.push('Welcome to <NOWHERE>'); })).toMatch(/not a tag/);
    expect(bad((c) => { c.days[0].colour = 'red'; })).toMatch(/unknown key/);
  });
  it('refuses a saver line that is too long or holds an answer', () => {
    expect(bad((c) => { c.days[riddleDay].saver = 'x'.repeat(SAVER_MAX + 1); })).toMatch(/limit is 60/);
    expect(bad((c) => { c.days[riddleDay].saver = `Think about ${c.days[riddleDay].answers[0].toUpperCase()} for a while`; })).toMatch(/contains the answer/);
    expect(bad((c) => { c.days[riddleDay].saver = `Many ${c.days[riddleDay].answers[0]}s.`; })).toMatch(/contains the answer/);
    expect(bad((c) => { c.days[huntDay].saver = `Say ${c.days[huntDay].answers[0]}`; })).toMatch(/contains the answer/);
    expect(bad((c) => { c.days[riddleDay].saver = 'A quiet nudge.'; })).toBe('');
  });
  it('checks the falling-letters program: .COM name, a short message, holding the answer', () => {
    const fallDay = STORY_DAYS.find((k) => S(k).file?.run)! - 1;
    expect(bad((c) => { c.days[fallDay].file.fall = ['NOTHING HERE']; })).toMatch(/could never be solved/);
    expect(bad((c) => { c.days[fallDay].file.fall = ['A', 'B', 'C', 'D']; })).toMatch(/1 to 3 short lines/);
    expect(bad((c) => { c.days[fallDay].file.fall = ['THE SEASON IS: AUTUMN AND ' + 'X'.repeat(40)]; })).toMatch(/limit is 40/);
    expect(bad((c) => { c.days[fallDay].file.name = 'LEAVES.TXT'; })).toMatch(/\.COM or \.EXE/);
    expect(bad((c) => { c.days[fallDay].file.text = ['hello']; })).toMatch(/no text/);
  });
  it('checks the pools: minimum sizes, <FILE> in a hunt, and the senders', () => {
    expect(bad((_c, p) => { p.riddles.length = 5; }, 'pools')).toMatch(/at least 40/);
    expect(bad((_c, p) => { p.hunts[0].text = ['No file named here.']; }, 'pools')).toMatch(/<FILE>/);
    expect(bad((_c, p) => { p.senders.lore = []; }, 'pools')).toMatch(/at least one sender/);
    expect(bad((_c, p) => { p.challenges[0].chapter = 7; }, 'pools')).toMatch(/does not exist/);
  });
  it('says what the file is when it is not mail at all', () => {
    expect(validateMail({ kind: 'diary' }, 'x.yaml', CTX)[0].message).toMatch(/story/);
    expect(validateMail({ kind: 'calendar' }, 'x.yaml', CTX)).toHaveLength(1); // the old name is gone
    expect(validateMail('hello', 'x.yaml', CTX)).toHaveLength(1);
  });
  it('uses the same rank names as the game', () => {
    expect([...RANK_NAMES]).toEqual([...RANKS]);
  });
});

describe('replies', () => {
  it('ignores case, spaces, punctuation and a lead-in', () => {
    const m = { answers: ['clock'] };
    for (const t of ['clock', 'CLOCK', '  Clock! ', 'a clock', 'The Clock', "it's a clock", 'It is the clock.', 'c l o c k']) expect(isAnswer(m, t), t).toBe(true);
    for (const t of ['', '  ', 'clocks', 'watch', '!!!']) expect(isAnswer(m, t), t).toBe(false);
    expect(normaliseAnswer('The Rubber-Band!')).toBe('rubberband');
    expect(isAnswer({ answers: ['rubber band'] }, 'rubberband')).toBe(true);
  });
  it('counts wrong replies without limit, then solves', () => {
    const p = opened(S(2), 2);
    expect(sendReply(p.mail, S(2), 'banana', 10)).toBe('wrong');
    expect(sendReply(p.mail, S(2), 'mouse', 11)).toBe('wrong');
    for (let i = 0; i < 20; i++) sendReply(p.mail, S(2), `try ${i}`, 12);
    expect(rec(p.mail, 's2')).toMatchObject({ tries: 22, solved: false });
    expect(sendReply(p.mail, S(2), 'A Keyboard!', 99)).toBe('solved');
    expect(rec(p.mail, 's2')).toMatchObject({ tries: 22, solved: true, solvedAt: 99 });
    expect(sendReply(p.mail, S(2), 'keyboard', 100)).toBe('already');
    expect(rec(p.mail, 's2').tries).toBe(22);
  });
  it('cannot reply to a message that is unopened, or one with no question', () => {
    const p = newProfile(0);
    expect(sendReply(p.mail, S(2), 'keyboard', 1)).toBe('closed');
    openMessage(p.mail, S(1), 1, 5);
    expect(sendReply(p.mail, S(1), 'anything', 6)).toBe('closed');
  });
  it('solves every riddle and hunt, in both streams, with its own answer', () => {
    for (const m of [...STORY_DAYS.map(S), ...YEAR.map(D)]) {
      if (m.type !== 'riddle' && m.type !== 'hunt') continue;
      const p = opened(m, m.n);
      expect(sendReply(p.mail, m, m.answers[0], 50), m.key).toBe('solved');
    }
  });
  it('keeps story and daily replies apart: s5 and d5 are different messages', () => {
    const p = playerFrom(5);
    const riddle = YEAR.map(D).find((m) => m.type === 'riddle')!;
    openMessage(p.mail, riddle, riddle.n, 1);
    sendReply(p.mail, riddle, 'nope', 2);
    expect(rec(p.mail, riddle.key).tries).toBe(1);
    expect(rec(p.mail, `s${riddle.n}`)).toBeUndefined();
  });
});

describe('the log-on streak', () => {
  const run = (days: number[]) => {
    const m = newMail();
    for (const d of days) bumpStreak(m.streak, d);
    return m.streak;
  };
  it('counts consecutive days, and the same day twice counts once', () => {
    expect(run([1, 2, 3]).current).toBe(3);
    expect(run([1, 1, 1]).current).toBe(1);
    expect(run([5, 6, 6, 7]).current).toBe(3);
  });
  it('bridges one missed day for free', () => {
    const s = run([1, 2, 4]);
    expect(s.current).toBe(3);
    expect(s.lastBridge).toBe(3);
  });
  it('a second miss resets the run to 1 (and the best is kept)', () => {
    expect(run([1, 2, 3, 6])).toMatchObject({ current: 1, best: 3 });
    expect(run([1, 2, 4, 6])).toMatchObject({ current: 1, best: 3 });
    expect(run([1, 2, 4, 5, 7])).toMatchObject({ current: 1 });
  });
  it('gives a new free catch-up once 7 days have gone by', () => {
    expect(run([1, 2, 4, 5, 6, 7, 8, 9, 11]).current).toBe(9);
    expect(run([1, 2, 4, 5, 6, 7, 8, 10]).current).toBe(1);
  });
  it('shows the run as alive only while it can still be kept', () => {
    const m = newMail();
    for (const d of [1, 2, 3]) bumpStreak(m.streak, d);
    expect(streakNow(m.streak, 3)).toBe(3);
    expect(streakNow(m.streak, 4)).toBe(3);
    expect(streakNow(m.streak, 5)).toBe(3);
    expect(streakNow(m.streak, 6)).toBe(0);
    expect(streakNow(newMail().streak, 6)).toBe(0);
  });
  it('a day counts as logged on when ANY of that day\'s new messages is opened', () => {
    const m = newMail();
    openMessage(m, D(8), 8, 1); // only the daily message of day 8
    expect(m.streak).toMatchObject({ current: 1, lastDay: 8 });
    // Day 9: only the story message that arrived that day.
    ensureFirstDay(m, 8);
    openMessage(m, S(2), 9, 2); // first log-on day 8, so story 2 arrives on day 9
    expect(m.streak).toMatchObject({ current: 2, lastDay: 9 });
    // Opening the other message of the same day changes nothing.
    openMessage(m, D(9), 9, 3);
    expect(m.streak.current).toBe(2);
  });
  it('catching up on an old message does not count as logging on', () => {
    const m = newMail();
    ensureFirstDay(m, 3);
    openMessage(m, S(1), 8, 1); // story 1 arrived on day 3
    openMessage(m, D(4), 8, 2); // daily 4 arrived on day 4
    expect(m.streak.current).toBe(0);
    openMessage(m, D(8), 8, 3);
    expect(m.streak).toMatchObject({ current: 1, lastDay: 8 });
  });
  it('a clock that goes back leaves the run alone', () => {
    expect(run([10, 11, 5])).toMatchObject({ current: 2, lastDay: 11 });
  });
});

describe('challenges', () => {
  /** Play a chapter's own solution, optionally with hints, and return the finished run. */
  function win(n: number, startAt: number, opts: { hints?: number } = {}) {
    const s = startChapter(n, startAt);
    const ch = getChapter(n)!;
    let t = startAt;
    for (let i = 0; i < (opts.hints ?? 0); i++) step(s, 'hint', (t += 1000));
    for (const c of ch.solution) {
      if (typeof c === 'string') step(s, c, (t += 1000));
      else solvePuzzle(s, c.solve, (t += 1000));
    }
    expect(s.mode).toBe('won');
    return s;
  }

  it('is met by winning the chapter after opening the message, through noteWin', () => {
    const p = newProfile(0);
    const msg = S(9); // chapter 1 in 90 moves or fewer
    expect(msg.type).toBe('challenge');
    openMessage(p.mail, msg, 9, 1_000);
    const run = win(1, 2_000);
    const met: string[] = [];
    expect(noteWin(p, run, 'play', 99_999, met)).toBe(true);
    expect(met).toEqual(['s9']);
    expect(rec(p.mail, 's9').solved).toBe(true);
    expect(p.chapters[1].done).toBe(true);
    expect(solvedCount(p.mail, BOOK)).toBe(1);
  });
  it('works for a daily challenge too, and one win can meet several', () => {
    const daily = YEAR.map(D).find((m) => m.type === 'challenge' && m.chapter === 1)!;
    const p = newProfile(0);
    openMessage(p.mail, daily, daily.n, 1_000);
    openMessage(p.mail, S(9), daily.n, 1_001);
    const met = checkChallenges(p.mail, BOOK, { chapter: 1, moves: CTX.chapters[1].minMoves!, hints: 0, ms: 60_000, rank: 'GHOST', at: 5_000 });
    expect(met.sort()).toEqual([daily.key, 's9'].sort());
    expect(rec(p.mail, daily.key).solved).toBe(true);
  });
  it('is not decided by the clock: a clock that stepped back between opening and winning still counts', () => {
    const p = newProfile(0);
    openMessage(p.mail, S(9), 9, 9_000_000_000); // opened at a later clock reading than the win's
    const met: string[] = [];
    noteWin(p, win(1, 2_000), 'play', Date.now(), met);
    expect(met).toEqual(['s9']);
    expect(rec(p.mail, 's9').solved).toBe(true);
    // ...and an unopened message is still never met.
    const q = newProfile(0);
    const none: string[] = [];
    noteWin(q, win(1, 2_000), 'play', Date.now(), none);
    expect(none).toEqual([]);
  });
  it('is not met when the goal is missed, by an unopened message, or in the wrong chapter', () => {
    const p = newProfile(0);
    openMessage(p.mail, S(9), 9, 1_000);
    expect(checkChallenges(p.mail, BOOK, { chapter: 1, moves: 200, hints: 0, ms: 5000, rank: 'LOCKSMITH', at: 5_000 })).toEqual([]);
    expect(checkChallenges(p.mail, BOOK, { chapter: 2, moves: 30, hints: 0, ms: 5000, rank: 'GHOST', at: 5_000 })).toEqual([]);
    const q = newProfile(0);
    expect(checkChallenges(q.mail, BOOK, { chapter: 1, moves: 30, hints: 0, ms: 5000, rank: 'GHOST', at: 5_000 })).toEqual([]);
  });
  it('is checked for every goal part: hints, time, rank', () => {
    expect(goalMet({ no_hints: true }, { chapter: 1, moves: 5, hints: 1, ms: 1, rank: 'LOCKSMITH', at: 1 })).toBe(false);
    expect(goalMet({ seconds: 60 }, { chapter: 1, moves: 5, hints: 0, ms: 61_000, rank: 'GHOST', at: 1 })).toBe(false);
    expect(goalMet({ seconds: 60 }, { chapter: 1, moves: 5, hints: 0, ms: 60_000, rank: 'GHOST', at: 1 })).toBe(true);
    expect(goalMet({ rank: 'LOCKSMITH' }, { chapter: 1, moves: 5, hints: 3, ms: 1, rank: 'SURVIVOR', at: 1 })).toBe(false);
    expect(goalMet({ rank: 'LOCKSMITH' }, { chapter: 1, moves: 5, hints: 0, ms: 1, rank: 'GHOST', at: 1 })).toBe(true);
  });
  it('a ghost run of the yard meets story day 28, and a run with a hint does not', () => {
    expect(S(28).goal).toEqual({ rank: 'GHOST' });
    const p = newProfile(0);
    openMessage(p.mail, S(28), 28, 1_000);
    let met: string[] = [];
    noteWin(p, win(2, 2_000, { hints: 1 }), 'play', 1e9, met);
    expect(met).toEqual([]);
    noteWin(p, win(2, 3_000), 'play', 1e9, met = []);
    expect(met).toEqual(['s28']);
  });
  it('an old challenge still counts: nothing expires', () => {
    const p = newProfile(0);
    openMessage(p.mail, S(9), 40, 1_000); // opened thirty days late
    const met: string[] = [];
    noteWin(p, win(1, 2_000), 'play', 1e9, met);
    expect(met).toEqual(['s9']);
  });
  it('does nothing if the chapter was already won, or is not won', () => {
    const p = newProfile(0);
    expect(noteWin(p, startChapter(1, 0), 'play')).toBe(false);
    const won = win(1, 0);
    expect(noteWin(p, won, 'won')).toBe(false);
    recordWin(p, won);
  });
  it('writes the goal in plain words', () => {
    expect(goalText({ moves: 90 }, 'THE CELL')).toBe('Escape THE CELL in 90 moves or fewer.');
    expect(goalText({ moves: 60, no_hints: true, seconds: 900 }, 'THE CELL')).toBe('Escape THE CELL in 60 moves or fewer, in 15 minutes or less, with no hints.');
    expect(goalText({ rank: 'GHOST' }, 'THE YARD')).toBe('Escape THE YARD with the rank GHOST or better.');
  });
});

describe('hunts: files that appear on drive C:, from either stream', () => {
  const dir = (p: Profile, cwd: string[], cmd: string) => dosStep(cwd, cmd, new Date(), dosExtras(p)).lines.map((l) => l.text).join('\n');

  it('a story file is not on the drive until its message is opened', () => {
    const p = playerFrom(1);
    expect(dir(p, ['GAMES'], 'dir')).not.toContain('GUESTBK');
    expect(dir(p, ['GAMES'], 'type guestbk.txt')).toBe('File not found');
    openMessage(p.mail, S(6), 6, 1);
    expect(dir(p, ['GAMES'], 'dir')).toMatch(/GUESTBK\s+TXT/);
    expect(dir(p, ['GAMES'], 'dir')).toContain('12-06-26'); // dated the day it arrived
    expect(dir(p, [], 'type games\\guestbk.txt')).toContain('Codeword for the next caller: LANTERN');
  });
  it('a daily hunt file appears the same way', () => {
    const m = YEAR.map(D).find((x) => x.type === 'hunt' && !x.file!.run)!;
    const p = playerFrom(m.n);
    expect(dir(p, m.file!.dir, `type ${m.file!.name}`)).toBe(m.file!.dir.length ? 'File not found' : 'File not found');
    openMessage(p.mail, m, m.n, 1);
    const text = dir(p, m.file!.dir, `type ${m.file!.name}`);
    expect(m.answers.some((a) => ` ${wordsOf(text)} `.includes(` ${wordsOf(a)} `))).toBe(true);
    expect(dir(p, m.file!.dir, 'dir')).toContain(dosDate(m.n));
  });
  it('the fixed drive is unchanged without extras, and its own files cannot be replaced', () => {
    expect(dosStep([], 'type readme.txt').lines.length).toBeGreaterThan(0);
    const clash = dosStep([], 'type command.com', new Date(), [{ dir: [], name: 'COMMAND.COM', text: ['HACKED'] }]);
    expect(clash.lines.map((l) => l.text).join('')).not.toContain('HACKED');
  });
  it('a hunt can make a new folder, which then shows in the root listing', () => {
    const p = playerFrom(1);
    const m = S(26);
    expect(dir(p, [], 'dir')).not.toMatch(new RegExp(`\\b${m.file!.dir[0]}\\b`));
    openMessage(p.mail, m, 26, 1);
    expect(dir(p, [], 'dir')).toMatch(new RegExp(`${m.file!.dir[0]}\\s+<DIR>`));
    expect(dir(p, [m.file!.dir[0]], `type ${m.file!.name}`)).toContain('TRAPDOOR');
  });
  it('every hunt in either stream is findable with DIR and TYPE, and its text solves it', () => {
    for (const m of [...STORY_DAYS.map(S), ...YEAR.map(D)]) {
      if (m.type !== 'hunt' || m.file!.run) continue;
      const p = opened(m, m.n);
      const f = m.file!;
      expect(dir(p, f.dir, 'dir'), m.key).toContain(f.name.split('.')[0]);
      const text = dir(p, f.dir, `type ${f.name}`);
      expect(m.answers.some((a) => ` ${wordsOf(text)} `.includes(` ${wordsOf(a)} `)), m.key).toBe(true);
      expect(sendReply(p.mail, m, m.answers[0], 5)).toBe('solved');
    }
  });
  it('keeps the files of earlier days, so nothing expires', () => {
    const p = playerFrom(1);
    openMessage(p.mail, S(6), 40, 1);
    openMessage(p.mail, S(16), 40, 2);
    expect(huntFiles(BOOK, p.mail).map((f) => f.name)).toEqual(['GUESTBK.TXT', 'NOTES.BAK']);
    expect(dir(p, [BRAND.gui], 'dir')).toContain('NOTES');
  });
  it('story day 20 puts LEAVES.COM in TEMP only once opened; running it gives the fall launch', () => {
    const m = S(20);
    const p = playerFrom(1);
    const here = (cmd: string, cwd = ['TEMP']) => dosStep(cwd, cmd, new Date(), dosExtras(p));
    expect(here('leaves').launch).toBeUndefined();
    expect(here('dir', []).lines.map((l) => l.text).join('')).not.toContain('TEMP');
    openMessage(p.mail, m, 20, 1);
    expect(here('dir', []).lines.map((l) => l.text).join('')).toContain('TEMP');
    for (const cmd of ['leaves', 'LEAVES.COM', 'leaves.com']) {
      const r = here(cmd);
      expect(r.launch, cmd).toBe('fall');
      expect(r.fallMessage, cmd).toContain('AUTUMN');
    }
    expect(here('c:\\temp\\leaves', []).launch).toBe('fall');
    expect(here('temp\\leaves.com', []).launch).toBe('fall');
    const junk = here('type leaves.com').lines.map((l) => l.text).join('');
    expect(junk).not.toMatch(/AUTUMN/);
    expect(junk.length).toBeGreaterThan(5);
    expect(m.answers).toContain('autumn');
    expect(sendReply(p.mail, m, 'Autumn', 5)).toBe('solved');
    const lines = m.file!.fall!;
    expect(lines.length).toBeLessThanOrEqual(3);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(40);
    expect(m.body.join(' ')).not.toMatch(/autumn/i);
  });
});

describe('the share line', () => {
  const solved = (tries: number) => ({ opened: 1, solved: true, tries, solvedAt: 2 });
  const daily = { stream: 'daily' as const, n: 42, type: 'riddle' as const };
  it('is one line, with tries as blocks and the run, and never the answer', () => {
    expect(shareLine(daily, solved(0), 12)).toBe('DOSCAPE MAIL #42 \u2593 solved in 1 try \u00b7 12 days running');
    expect(shareLine(daily, solved(2), 12)).toBe('DOSCAPE MAIL #42 \u2591\u2591\u2593 solved in 3 tries \u00b7 12 days running');
    expect(shareLine(daily, solved(2), 1)).toContain('1 day running');
    expect(shareLine(daily, solved(2), 0)).not.toContain('running');
    expect(shareLine(daily, solved(20), 3)).toContain('\u2591\u2591\u2591\u2591\u2591\u2591\u2593+');
    expect(shareLine(daily, { opened: 1, solved: false, tries: 1, solvedAt: 0 }, 3)).toContain('not solved yet');
    expect(shareLine({ ...daily, n: 9, type: 'challenge' }, solved(0), 2)).toBe('DOSCAPE MAIL #9 \u2593 goal met \u00b7 2 days running');
    expect(shareLine(daily, undefined, 0)).not.toContain('\n');
  });
  it('the number of a daily message is the global day', () => {
    for (const d of [1, 42, 183, 365]) {
      const m = D(d);
      expect(shareLine(m, solved(0), 1, LAST)).toContain(`DOSCAPE MAIL #${d} `);
    }
    // Two players, different first days, the same date: the same number.
    const today = dayNumber(at(2027, 6, 20));
    expect(shareLine(D(today), solved(1), 3, LAST)).toBe(shareLine(D(today), solved(1), 3, LAST));
    expect(shareLine(D(today), solved(1), 3, LAST)).toContain(`#${today} `);
  });
  it('a story message offers a share with no global number: STORY k/N', () => {
    expect(shareLine(S(5), solved(0), 4, LAST)).toBe(`DOSCAPE STORY 5/${LAST} \u2593 read \u00b7 4 days running`.replace('read', 'goal met').replace('goal met', 'read'));
    expect(shareLine(S(2), solved(1), 1, LAST)).toBe(`DOSCAPE STORY 2/${LAST} \u2591\u2593 solved in 2 tries \u00b7 1 day running`);
    expect(shareLine(S(9), solved(0), 0, LAST)).toBe(`DOSCAPE STORY 9/${LAST} \u2593 goal met`);
    expect(shareLine(S(5), solved(0), 4, LAST)).not.toMatch(/#/);
  });
  it('never holds an answer, for any message in either stream', () => {
    for (const m of [...STORY_DAYS.map(S), ...YEAR.map(D)]) {
      const line = ` ${wordsOf(shareLine(m, solved(5), 7, LAST))} `;
      for (const a of m.answers) expect(line, `${m.key} "${a}"`).not.toContain(` ${wordsOf(a)} `);
    }
  });
});

describe('the profile and saves', () => {
  it('an old profile with no mail loads, with an empty mail section', () => {
    const old = { v: 1, name: 'OLD', created: 5, settings: { sound: false }, chapters: { 1: { plays: 1, done: true, bestTimeMs: 1, bestMoves: 1, fewestHints: 0, bestRank: 'GHOST' } }, secrets: ['panes'], notes: 'hi', owned: [] };
    const p = fixProfile(old as never);
    expect(p.mail).toEqual(newMail());
    expect(p.chapters[1].done).toBe(true);
    expect(fixProfile({ v: 1, name: 'X' } as never).mail.streak.current).toBe(0);
  });
  it('drops the first mail format (one list of days) but keeps the streak and the first day', () => {
    const first = { firstDay: 12, days: { 3: { opened: 5, solved: true, tries: 1, solvedAt: 6 } }, streak: { current: 4, best: 6, lastDay: 15, lastBridge: 9 } };
    expect(fixMail(first)).toEqual({ firstDay: 12, seenDay: 0, pendingDay: 0, msgs: {}, streak: { current: 4, best: 6, lastDay: 15, lastBridge: 9 } });
  });
  it('repairs a damaged mail section instead of crashing', () => {
    expect(fixMail('junk')).toEqual(newMail());
    expect(fixMail({ firstDay: -4, msgs: { x: 1, s3: { opened: 'no', tries: -2 }, s0: {}, d5: null, d7: { opened: 4, solved: true } }, streak: { current: 'a', best: 9, lastDay: 3.7 } }))
      .toEqual({ firstDay: 0, seenDay: 0, pendingDay: 0, msgs: { s3: { opened: 0, solved: false, tries: 0, solvedAt: 0 }, d7: { opened: 4, solved: true, tries: 0, solvedAt: 0 } }, streak: { current: 0, best: 9, lastDay: 3, lastBridge: 0 } });
  });
  it('carries both streams through an export and import', () => {
    const p = newProfile(0);
    openMessage(p.mail, S(2), 2, 123);
    sendReply(p.mail, S(2), 'no', 124);
    sendReply(p.mail, S(2), 'keyboard', 125);
    openMessage(p.mail, D(2), 2, 130);
    bumpStreak(p.mail.streak, 3);
    const back = importCode(exportCode(p, null));
    expect(back?.p.mail).toEqual(p.mail);
    expect(back?.p.mail.msgs.s2).toEqual({ opened: 123, solved: true, tries: 1, solvedAt: 125 });
    expect(back?.p.mail.msgs.d2.opened).toBe(130);
    expect(back?.p.mail.firstDay).toBe(2);
    expect(back?.p.mail.streak.best).toBeGreaterThanOrEqual(1);
  });
  it('imports a code made before the mail existed', () => {
    const oldProfile = { v: 1, name: 'OLD', created: 1, settings: {}, chapters: {}, secrets: [], notes: '', owned: [] };
    const code = 'LKD1-' + btoa(unescape(encodeURIComponent(JSON.stringify({ p: oldProfile, r: null }))));
    expect(importCode(code)?.p.mail).toEqual(newMail());
  });
});

describe('achievements and ACHIEVE.LOG', () => {
  it('starts with nothing, and hides only the optional secrets', () => {
    const list = achievements(newProfile(0));
    expect(unlockedCount(list)).toBe(0);
    expect(list.filter((a) => a.hidden).map((a) => a.id).sort()).toEqual(['bbs-connect', 'found_panes', 'found_setup', 'leaves-run', 'patience-register', 'patience-win']);
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
    for (const a of list.filter((x) => x.id.startsWith('chapter_'))) expect(a.hidden).toBe(false);
  });
  it('has the ids the stores will use', () => {
    const ids = achievements(newProfile(0)).map((a) => a.id);
    for (const id of ['first_escape', 'chapter_01', 'chapter_02', 'ghost_any', 'found_panes', 'found_setup', 'mail_first', 'mail_solved_10', 'streak_7', 'streak_30', 'challenge_first', 'hunt_first']) {
      expect(ids, id).toContain(id);
    }
  });
  it('unlocks from the profile, from either stream', () => {
    const p = playerFrom(1);
    const on = () => new Set(achievements(p).filter((a) => a.unlocked).map((a) => a.id));
    recordWin(p, Object.assign(startChapter(1, 0), { mode: 'won', moves: 40, hints: 0, finishedAt: 60_000 }));
    expect(on()).toEqual(new Set(['first_escape', 'chapter_01', 'ghost_any']));
    p.secrets.push('panes', 'setup');
    expect(on().has('found_panes') && on().has('found_setup')).toBe(true);
    openMessage(p.mail, S(6), 6, 1);
    sendReply(p.mail, S(6), 'lantern', 2);
    expect(on().has('mail_first') && on().has('hunt_first')).toBe(true);
    expect(on().has('challenge_first')).toBe(false);
    openMessage(p.mail, S(9), 9, 3);
    checkChallenges(p.mail, BOOK, { chapter: 1, moves: 30, hints: 0, ms: 9000, rank: 'GHOST', at: 10 });
    expect(on().has('challenge_first')).toBe(true);
    // Only puzzles count: read ten lore messages and "SOLVED 10 MAIL" is still locked.
    for (const k of STORY_DAYS.filter((d) => S(d).type === 'lore').slice(0, 10)) openMessage(p.mail, S(k), k, k);
    expect(STORY_DAYS.filter((d) => S(d).type === 'lore').length).toBeGreaterThanOrEqual(10);
    expect(solvedCount(p.mail, BOOK)).toBe(2); // the hunt and the challenge above
    expect(on().has('mail_solved_10')).toBe(false);
    for (const k of STORY_DAYS) {
      if (S(k).type !== 'riddle' && S(k).type !== 'hunt') continue;
      openMessage(p.mail, S(k), k, k);
      sendReply(p.mail, S(k), S(k).answers[0], k);
    }
    expect(solvedCount(p.mail, BOOK)).toBeGreaterThanOrEqual(10);
    expect(on().has('mail_solved_10')).toBe(true);
    p.mail.streak.best = 7;
    expect(on().has('streak_7')).toBe(true);
    expect(on().has('streak_30')).toBe(false);
    p.mail.streak.best = 30;
    expect(on().has('streak_30')).toBe(true);
  });
  it('a daily hunt counts for the first hunt solved', () => {
    const m = YEAR.map(D).find((x) => x.type === 'hunt')!;
    const p = opened(m, m.n);
    sendReply(p.mail, m, m.answers[0], 5);
    expect(achievements(p).find((a) => a.id === 'hunt_first')!.unlocked).toBe(true);
  });
  it('shows as C:\\ACHIEVE.LOG, with locked secrets as ??????', () => {
    const p = newProfile(0);
    p.name = 'ADA';
    const log = dosStep([], 'type achieve.log', new Date(), dosExtras(p)).lines.map((l) => l.text).join('\n');
    expect(log).toContain(`${BRAND.net} ACHIEVEMENT LOG`);
    expect(log).toContain('USER: ADA');
    expect(log).toContain('[ ] FIRST ESCAPE');
    expect(log).toContain('[ ] ??????');
    expect(log).not.toContain(`FOUND ${BRAND.gui}`);
    expect(log).toMatch(/0 OF \d+ UNLOCKED/);
    p.secrets.push('panes');
    const after = achieveLogText(p).join('\n');
    expect(after).toContain(`[X] FOUND ${BRAND.gui}`);
    expect(after).toMatch(/1 OF \d+ UNLOCKED/);
    expect(dosStep([], 'dir', new Date(), dosExtras(p)).lines.map((l) => l.text).join('\n')).toMatch(/ACHIEVE\s+LOG/);
  });
});

describe('the DOS prompt and mail', () => {
  it('MAIL launches the mail, from anywhere, and so does C:\\MAIL\\MAIL.EXE', () => {
    expect(dosStep([], 'mail').launch).toBe('mail');
    expect(dosStep(['DOS'], 'MAIL').launch).toBe('mail');
    expect(dosStep([], 'mail.exe').launch).toBe('mail');
    expect(dosStep(['MAIL'], 'mail.exe').launch).toBe('mail');
    expect(dosStep([], 'c:\\mail\\mail.exe').launch).toBe('mail');
  });
  it('lists the MAIL folder and mentions MAIL in HELP', () => {
    expect(dosStep([], 'dir').lines.map((l) => l.text).join('\n')).toMatch(/MAIL\s+<DIR>/);
    expect(dosStep(['MAIL'], 'dir').lines.map((l) => l.text).join('\n')).toMatch(/MAIL\s+EXE/);
    expect(HELP.join('\n')).toMatch(/MAIL\s+Read your mail/);
    expect(dosStep([], 'help').lines.map((l) => l.text).join('\n')).toContain('MAIL');
  });
  it('the game and PANES still launch as before', () => {
    expect(dosStep([], BRAND.exe).launch).toBe('menu');
    expect(dosStep([BRAND.gui], BRAND.gui).launch).toBe('panes');
  });
});

describe('the screensaver line, over both streams', () => {
  const now = at(2026, 12, 8); // day 8
  it('is nothing when nothing has been opened, so unread mail is never spoiled', () => {
    expect(saverLine(newProfile(0), now)).toBeUndefined();
    expect(saverLine(playerFrom(8), now)).toBeUndefined();
  });
  it('is the newest opened but unsolved message, either stream, newest arrival first', () => {
    const p = playerFrom(1);
    for (const m of [S(2), S(4), D(7)]) expect(m.type).toBe('riddle');
    openMessage(p.mail, S(2), 8, 1); // story riddle, arrived day 2
    openMessage(p.mail, S(4), 8, 2); // story riddle, arrived day 4
    expect(saverLine(p, now)).toBe(S(4).saver);
    openMessage(p.mail, D(7), 8, 3); // daily riddle, arrived day 7
    expect(saverLine(p, now)).toBe(D(7).saver);
    sendReply(p.mail, D(7), D(7).answers[0], 4);
    expect(saverLine(p, now)).toBe(S(4).saver);
    sendReply(p.mail, S(4), S(4).answers[0], 5);
    expect(saverLine(p, now)).toBe(S(2).saver);
  });
  it('goes by the day a message arrived, not the day it was opened', () => {
    const p = playerFrom(1);
    expect(D(7).type).toBe('riddle');
    expect(S(8).type).toBe('riddle');
    openMessage(p.mail, S(8), 8, 1); // arrived day 8
    openMessage(p.mail, D(7), 8, 2); // arrived day 7, but opened later
    expect(saverLine(p, now)).toBe(S(8).saver);
  });
  it('else the line of a message that arrived today, but only if it was opened', () => {
    const p = playerFrom(8);
    openMessage(p.mail, S(1), 8, 1); // story 1 arrived today; lore, solved by reading
    expect(saverLine(p, now)).toBe(S(1).saver);
    // A daily lore message: shown on its own day, gone the day after.
    expect(D(4).type).toBe('lore');
    const q = playerFrom(4);
    openMessage(q.mail, D(4), 4, 1);
    expect(saverLine(q, at(2026, 12, 4))).toBe(D(4).saver);
    expect(saverLine(q, at(2026, 12, 5))).toBeUndefined();
    // Not opened: nothing, so unread mail is never spoiled.
    expect(saverLine(playerFrom(4), at(2026, 12, 4))).toBeUndefined();
    // A message from an earlier day that is solved gives nothing.
    const r = playerFrom(1);
    openMessage(r.mail, S(1), 8, 1);
    expect(saverLine(r, now)).toBeUndefined();
  });
  it('skips an unsolved message that has no saver line', () => {
    const book: Book = clone(BOOK);
    delete book.story.find((m) => m.day === 4)!.saver;
    const p = playerFrom(1);
    openMessage(p.mail, storyMail(book, 2)!, 8, 1);
    openMessage(p.mail, storyMail(book, 4)!, 8, 2);
    expect(saverLine(p, now, book)).toBe(storyMail(book, 2)!.saver);
  });
});
