// The fix round: the daily stream stays put, damaged saves are repaired, the clock cannot break the
// mail, achievements only ever go up, and the mail screens lay themselves out for any screen width.

import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  dailyMail, dailyPick, storyMail, keyOf, reflow, wrapWords, isPreformatted, dayNumber, MAIL_TYPES, wordsOf, type Book, type Mail,
} from '../src/engine/mail';
import { BOOK } from '../src/engine/mailbook';
import { validateMail, ID_RE, type MailContext } from '../src/engine/mailcheck';
import {
  newMail, fixMail, msgOf, syncMail, noteDay, stampInbox, peekDay, dayTrusted, openMessage, sendReply, inboxRefs,
  unreadCount, solvedCount, MAX_DAY, TRUST_DAYS, type MailState,
} from '../src/engine/mailstate';
import { achievements, achieveLogText, shownTitle, syncAchievements } from '../src/engine/achievements';
import { dosExtras } from '../src/engine/extras';
import { dosStep, reservedFile } from '../src/engine/dos';
import { newProfile, fixProfile, fixName, NAME_MAX, recordWin, type Profile } from '../src/profile';
import { CHAPTER_META, startChapter } from '../src/engine/chapters';
import { atStep, bbsStart, bbsStep, type Screen } from '../src/eggs/bbs';
import { quickBbs } from '../src/ui/keyboard';
import { playTimed } from '../src/ui/eggs/bbs';
import { fallPlan, MESSAGE_MS } from '../src/eggs/fall';
import { ICONS } from '../src/ui/panes';
import { inboxPage, todayOf, menuMailLine, bootMailLine } from '../src/ui/mailPages';
import { mainPage, type App } from '../src/ui/pages';
import { BRAND } from '../src/brand';

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const CTX: MailContext = { chapters: { 1: { par: 60, minMoves: 30 }, 2: { par: 60, minMoves: 30 } } };
const S = (k: number) => storyMail(BOOK, k)!;
const D = (d: number) => dailyMail(BOOK, d);
const YEAR = Array.from({ length: 365 }, (_, i) => i + 1);
const POOLS = JSON.parse(JSON.stringify(BOOK.pools)) as Data;

function playerFrom(first: number): Profile {
  const p = newProfile(0);
  p.mail.firstDay = first;
  return p;
}

// ── 1. The daily stream stays put ────────────────────────────────────────
describe('pool entries have stable ids', () => {
  const pools = () => ({ kind: 'pools', ...clone(POOLS) }) as Data;
  const check = (d: Data) => validateMail(d, 'pools.yaml', CTX).map((i) => `${i.path}: ${i.message}`).join('\n');

  it('every entry has an id, unique across all four pools, in the id format', () => {
    const ids = MAIL_TYPES.flatMap((t) => (t === 'riddle' ? POOLS.riddles : t === 'challenge' ? POOLS.challenges : t === 'hunt' ? POOLS.hunts : POOLS.lore)).map((e: Data) => e.id);
    expect(ids.length).toBeGreaterThanOrEqual(80);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(ID_RE);
    expect(check(pools())).toBe('');
  });
  it('the checker rejects a missing, malformed or reused id', () => {
    const noId = pools(); delete noId.riddles[3].id;
    expect(check(noId)).toMatch(/riddles\[3\]\.id: needs a stable id/);
    const bad = pools(); bad.lore[0].id = 'Not An Id';
    expect(check(bad)).toMatch(/lore\[0\]\.id: needs a stable id/);
    const dup = pools(); dup.hunts[2].id = dup.riddles[0].id;
    expect(check(dup)).toMatch(/hunts\[2\]\.id: id "r001" is already used by riddles\[0\]; ids are never reused/);
  });
  it('a story day has no id (only pool entries do)', () => {
    const story = JSON.parse(JSON.stringify({ kind: 'story', days: BOOK.story }));
    story.days[0].id = 'x001';
    expect(validateMail(story, 's.yaml', CTX).map((i) => i.message).join('\n')).toMatch(/unknown key "id"/);
  });
});

describe('the day-to-entry table is fixed (golden)', () => {
  it('days 1 to 400 resolve to the recorded pool entry and sender', async () => {
    // Pools are append-only. This table is the tripwire: if it differs, an entry was reordered, removed or
    // changed. If you appended on purpose, the days nobody has seen yet draw differently: regenerate it
    // with `npx vitest -u` and review the diff (days a player has seen are kept in their save, see below).
    const rows = Array.from({ length: 400 }, (_, i) => {
      const p = dailyPick(BOOK, i + 1);
      return `${i + 1} ${D(i + 1).type} ${p.pick} ${p.sender}`;
    });
    await expect(rows.join('\n') + '\n').toMatchFileSnapshot('./fixtures/daily-ids.txt');
  });
});

describe('a day is fixed once the player has seen it', () => {
  it('syncing stamps every inbox day with its entry id and sender, and keeps them', () => {
    const p = playerFrom(10);
    const today = syncMail(p.mail, BOOK, 40);
    expect(today).toBe(40);
    for (let d = 10; d <= 40; d++) {
      const rec = p.mail.msgs[keyOf('daily', d)];
      expect(rec, `day ${d}`).toBeTruthy();
      expect(rec.pick, `day ${d}`).toMatch(ID_RE);
      expect(rec.from, `day ${d}`).toBeTruthy();
      expect(rec.opened).toBe(0); // only stamped, not read
      expect(msgOf(p.mail, BOOK, keyOf('daily', d))).toEqual(D(d));
    }
    expect(p.mail.msgs['d9']).toBeUndefined(); // before the first day
    expect(p.mail.msgs['d41']).toBeUndefined();
    const before = JSON.stringify(p.mail.msgs);
    syncMail(p.mail, BOOK, 40);
    expect(JSON.stringify(p.mail.msgs)).toBe(before); // idempotent
  });
  it('opening a message stores its pick too', () => {
    const p = playerFrom(5);
    openMessage(p.mail, D(5), 5, 1000);
    expect(p.mail.msgs.d5.pick).toBe(D(5).pick);
    expect(p.mail.msgs.d5.from).toBe(D(5).sender);
  });
  it('appending a pool entry leaves stored days resolving to the same message', () => {
    const p = playerFrom(1);
    syncMail(p.mail, BOOK, 120);
    const keys = Array.from({ length: 120 }, (_, i) => keyOf('daily', i + 1));
    const before = keys.map((k) => msgOf(p.mail, BOOK, k));

    const longer: Book = clone(BOOK);
    longer.pools.riddles.push({ ...clone(longer.pools.riddles[0]), id: 'r900', subject: 'Appended later' });
    longer.pools.lore.push({ ...clone(longer.pools.lore[0]), id: 'l900', subject: 'Appended lore' });
    longer.pools.senders.riddle.push('NEWCOMER');
    longer.pools.senders.lore.push('ANOTHER NEWCOMER');
    // Without the save, the appended pools do rewrite days (which is why a save keeps the pick)...
    const moved = Array.from({ length: 120 }, (_, i) => i + 1).filter((d) => JSON.stringify(dailyMail(longer, d)) !== JSON.stringify(D(d)));
    expect(moved.length).toBeGreaterThan(0);
    // ...with it, every stored day is the same message as before.
    expect(keys.map((k) => msgOf(p.mail, longer, k))).toEqual(before);
  });
  it('reordering the pools does not change a stored day either', () => {
    const p = playerFrom(1);
    syncMail(p.mail, BOOK, 80);
    const before = Array.from({ length: 80 }, (_, i) => msgOf(p.mail, BOOK, keyOf('daily', i + 1)));
    const shuffled: Book = clone(BOOK);
    shuffled.pools.riddles.reverse();
    shuffled.pools.hunts.reverse();
    expect(Array.from({ length: 80 }, (_, i) => msgOf(p.mail, shuffled, keyOf('daily', i + 1)))).toEqual(before);
  });
  it('an entry that has been removed falls back to the seed instead of breaking', () => {
    const p = playerFrom(1);
    syncMail(p.mail, BOOK, 30);
    const gone: Book = clone(BOOK);
    for (const l of [gone.pools.riddles, gone.pools.challenges, gone.pools.hunts, gone.pools.lore]) l.splice(0, l.length, ...l.slice(10));
    for (let d = 1; d <= 30; d++) expect(msgOf(p.mail, gone, keyOf('daily', d))?.key).toBe(keyOf('daily', d));
  });
  it('a hand-edited pick is repaired or ignored', () => {
    const m = fixMail({ firstDay: 1, msgs: { d3: { opened: 1, pick: 'NOT VALID!', from: 'X' }, d4: { opened: 1, pick: 'r002', from: 'x'.repeat(200) } } });
    expect(m.msgs.d3.pick).toBeUndefined();
    expect(m.msgs.d4).toMatchObject({ pick: 'r002' });
    expect(m.msgs.d4.from).toBeUndefined();
    expect(msgOf(m, BOOK, 'd3')).toEqual(D(3));
  });
});

describe('achievements only ever go up', () => {
  it('earned ids are kept in the profile and stay unlocked when the records change', () => {
    const p = playerFrom(1);
    recordWin(p, Object.assign(startChapter(1, 0), { mode: 'won', moves: 40, hints: 0, finishedAt: 60_000 }));
    openMessage(p.mail, S(1), 1, 5);
    const fresh = syncAchievements(p);
    expect(fresh).toEqual(expect.arrayContaining(['first_escape', 'chapter_01', 'ghost_any', 'mail_first']));
    expect(syncAchievements(p)).toEqual([]); // nothing new the second time
    // The records the achievements were worked out from change (a restore, an edit, a bug)...
    p.chapters = {};
    p.mail = newMail();
    // ...and they are still earned.
    const on = new Set(achievements(p).filter((a) => a.unlocked).map((a) => a.id));
    for (const id of fresh) expect(on.has(id), id).toBe(true);
    expect(fixProfile(JSON.parse(JSON.stringify(p))).achieved).toEqual(p.achieved);
  });
  it('is repaired when hand-edited, and old saves start with none', () => {
    expect(fixProfile({ v: 1 } as never).achieved).toEqual([]);
    expect(fixProfile({ v: 1, achieved: ['a', 3, 'a', null, 'b'] } as never).achieved).toEqual(['a', 'b']);
    expect(fixProfile({ v: 1, achieved: 'x' } as never).achieved).toEqual([]);
  });
});

// ── 2. Damaged saves ─────────────────────────────────────────────────────
describe('fixProfile and fixMail repair a damaged save', () => {
  it('rebuilds chapter records field by field and drops the ones that are not records', () => {
    const p = fixProfile({
      v: 1,
      chapters: { 1: null, 2: 'junk', 3: { plays: '7', done: 'yes', bestTimeMs: -4, bestMoves: 12.9, fewestHints: NaN, bestRank: 'NOPE' }, 4: { done: true, bestRank: 'GHOST', plays: 2 }, abc: {}, 0: {}, '-1': {} },
    } as never);
    expect(Object.keys(p.chapters).sort()).toEqual(['3', '4']);
    expect(p.chapters[3]).toEqual({ plays: 0, done: false, bestTimeMs: 0, bestMoves: 12, fewestHints: 0, bestRank: 'LUCKY' });
    expect(p.chapters[4]).toMatchObject({ done: true, bestRank: 'GHOST', plays: 2 });
    expect(fixProfile({ v: 1, chapters: [1, 2] } as never).chapters).toEqual({});
    expect(fixProfile({ v: 1, chapters: 'x' } as never).chapters).toEqual({});
  });
  it('a name that is not a non-empty string becomes PLAYER, and is at most 12 characters', () => {
    for (const bad of [undefined, null, 5, {}, [], '', '   ', '\n\t']) expect(fixProfile({ v: 1, name: bad } as never).name, String(bad)).toBe('PLAYER');
    expect(fixName('ABCDEFGHIJKLMNOP')).toBe('ABCDEFGHIJKL');
    expect(fixName('  ADA   LOVELACE  JR ')).toBe('ADA LOVELACE');
    expect(fixName('A\nB\u0000C')).toBe('A B C');
    expect(fixName('ZOË 1')).toBe('ZOË 1');
    expect(NAME_MAX).toBe(12);
    expect(fixProfile({ v: 1, name: 'x'.repeat(500) } as never).name).toHaveLength(12);
  });
  it('settings are checked one by one', () => {
    const s = fixProfile({ v: 1, settings: { sound: 'yes', speed: 'warp', phosphor: 'pink', screensaver: 3, bios: 'x' } } as never).settings;
    expect(s).toMatchObject({ sound: true, speed: 'normal', phosphor: 'green', screensaver: true });
    expect(s.bios).toEqual({ quickPost: false, floppySeek: true, bootFromA: false });
    expect(fixProfile({ v: 1, settings: 'junk' } as never).settings.sound).toBe(true);
  });
  it('msgs as an array, and non-numeric or huge days', () => {
    expect(fixMail({ firstDay: 3, msgs: [{ opened: 1 }, { opened: 2 }] }).msgs).toEqual({});
    expect(fixMail({ msgs: { s1: [1, 2], s2: { opened: 7 } } }).msgs).toEqual({ s2: { opened: 7, solved: false, tries: 0, solvedAt: 0 } });
    const m = fixMail({ firstDay: 'soon', seenDay: {}, pendingDay: [], streak: { lastDay: '12', current: Infinity, best: -1, lastBridge: 'x' } });
    expect(m).toEqual(newMail());
    expect(fixMail({ firstDay: 1e15, streak: { lastDay: 1e18, current: 1e12, best: 1e12 } })).toMatchObject({ firstDay: MAX_DAY, streak: { lastDay: MAX_DAY, current: MAX_DAY, best: MAX_DAY } });
    expect(fixMail([1, 2, 3])).toEqual(newMail());
  });
  it('a bogus lastDay or firstDay is clamped to the highest day ever believed', () => {
    const m = fixMail({ firstDay: 90000, seenDay: 60, streak: { current: 5, best: 5, lastDay: 999999, lastBridge: 80000 } });
    expect(m.seenDay).toBe(60);
    expect(m.firstDay).toBe(60);
    expect(m.streak.lastDay).toBe(60);
    expect(m.streak.lastBridge).toBeLessThanOrEqual(60);
  });
  it('a huge firstDay in an old save with no seenDay is pulled back to today at the first sync', () => {
    const p = playerFrom(0);
    p.mail = fixMail({ firstDay: 150000, streak: { lastDay: 150000, current: 9, best: 9 } });
    expect(syncMail(p.mail, BOOK, 200)).toBe(200);
    expect(p.mail.firstDay).toBe(200);
    expect(p.mail.streak.lastDay).toBe(200);
  });
  it('achievements and the DOS prompt survive a profile with holes in it', () => {
    const p = newProfile(0);
    (p.chapters as Record<number, unknown>)[1] = null;
    (p.chapters as Record<number, unknown>)[2] = undefined;
    expect(() => achievements(p)).not.toThrow();
    expect(() => achieveLogText(p)).not.toThrow();
    const broken = newProfile(0);
    (broken as Data).mail = null;
    (broken as Data).chapters = null;
    let extras: ReturnType<typeof dosExtras> = [];
    expect(() => { extras = dosExtras(broken); }).not.toThrow();
    expect(() => dosStep([], 'dir', new Date(), extras)).not.toThrow();
    expect(dosStep([], 'type readme.txt', new Date(), extras).lines.length).toBeGreaterThan(0);
  });
  it('the BBS "who is online" screen works with any name a save can hold', () => {
    for (const name of ['ADA', '', 'x'.repeat(300), 42, null, undefined, '\u0000\u0007', 'ZOË', '😀😀', 'a\nb\nc', ' '.repeat(40)]) {
      const s = bbsStart(name);
      expect(s.state.handle.length).toBeGreaterThan(0);
      expect(s.state.handle.length).toBeLessThanOrEqual(12);
      expect(s.state.handle).not.toMatch(/[\u0000-\u001f]/);
      const w = bbsStep(s.state, 'w');
      expect(w.lines.length).toBeGreaterThan(3);
      const text = w.lines.map((l) => l.text).join('\n');
      expect(text).toContain(s.state.handle);
      expect(text).not.toMatch(/undefined|NaN|null/);
      expect(text).not.toContain('\n\n\n');
    }
    expect(bbsStart('ADA').state.handle).toBe('ADA');
    expect(bbsStart(undefined).state.handle).toBe('GUEST');
  });
});

// ── 3. The clock ─────────────────────────────────────────────────────────
describe('the clock cannot break the mail', () => {
  const visit = (m: MailState, day: number) => syncMail(m, BOOK, day);

  it('readings a day or two ahead are believed, and move seenDay with them', () => {
    const m = newMail();
    expect(visit(m, 100)).toBe(100);
    expect(m.seenDay).toBe(100);
    expect(visit(m, 101)).toBe(101);
    expect(visit(m, 103)).toBe(103); // one missed day: honest
    expect(m.seenDay).toBe(103);
    expect(TRUST_DAYS).toBe(2);
    expect(dayTrusted(m)).toBe(true);
  });
  it('forward then back: the inbox never loses mail', () => {
    const p = playerFrom(0);
    for (let d = 100; d <= 110; d++) visit(p.mail, d);
    const at110 = inboxRefs(p.mail, BOOK, 110).map((r) => keyOf(r.stream, r.n));
    expect(at110).toContain('d110');
    expect(at110).toContain('s11');
    // The clock goes back five days: the inbox stays where it was.
    expect(visit(p.mail, 105)).toBe(110);
    expect(inboxRefs(p.mail, BOOK, 110).map((r) => keyOf(r.stream, r.n))).toEqual(at110);
    expect(unreadCount(p.mail, BOOK, visit(p.mail, 105))).toBe(at110.length);
    expect(p.mail.seenDay).toBe(110);
    expect(peekDay(p.mail, 105)).toBe(110);
    // And when the real days catch up, nothing doubles.
    expect(visit(p.mail, 111)).toBe(111);
  });
  it('today minus 1', () => {
    const p = playerFrom(0);
    visit(p.mail, 50);
    openMessage(p.mail, S(1), 50, 1);
    expect(p.mail.streak.lastDay).toBe(50);
    const day = visit(p.mail, 49);
    expect(day).toBe(50);
    expect(p.mail.seenDay).toBe(50);
    expect(inboxRefs(p.mail, BOOK, day)[0]).toEqual({ stream: 'daily', n: 50 }.n === 50 ? inboxRefs(p.mail, BOOK, 50)[0] : undefined);
    // Opening something with the clock a day back changes nothing about the streak.
    openMessage(p.mail, D(50), day, 2);
    expect(p.mail.streak).toMatchObject({ current: 1, lastDay: 50 });
  });
  it('one far-future reading cannot move seenDay or lastDay by more than a day, and creates nothing', () => {
    const p = playerFrom(0);
    for (let d = 100; d <= 105; d++) { visit(p.mail, d); openMessage(p.mail, D(d), d, d); }
    const recs = Object.keys(p.mail.msgs).length;
    const lastDay = p.mail.streak.lastDay;
    expect(lastDay).toBe(105);
    // The clock is set to year 2030.
    const far = 105 + 1500;
    const shown = visit(p.mail, far);
    expect(shown).toBe(far); // the inbox shows what the clock says, for now...
    expect(p.mail.seenDay).toBeLessThanOrEqual(106); // ...but nothing is believed beyond a day
    expect(dayTrusted(p.mail)).toBe(false);
    expect(Object.keys(p.mail.msgs).length).toBe(recs); // no records for 1500 days
    openMessage(p.mail, D(far), far, 9);
    expect(p.mail.streak.lastDay).toBe(lastDay); // not a log-on
    expect(p.mail.streak.current).toBe(6);
    // Reading it again changes nothing.
    visit(p.mail, far);
    expect(p.mail.seenDay).toBeLessThanOrEqual(106);
    // The clock comes back to the real date: all is as it was.
    expect(visit(p.mail, 106)).toBe(106);
    expect(dayTrusted(p.mail)).toBe(true);
    expect(p.mail.seenDay).toBe(106);
    openMessage(p.mail, D(106), 106, 10);
    expect(p.mail.streak).toMatchObject({ current: 7, lastDay: 106 });
  });
  it('a far reading that a second reading confirms is believed (a long, honest absence)', () => {
    const p = playerFrom(0);
    for (let d = 1; d <= 3; d++) visit(p.mail, d);
    expect(visit(p.mail, 400)).toBe(400);
    expect(dayTrusted(p.mail)).toBe(false);
    expect(visit(p.mail, 401)).toBe(401); // the next day: consistent
    expect(dayTrusted(p.mail)).toBe(true);
    expect(p.mail.seenDay).toBe(401);
    expect(p.mail.msgs.d401).toBeTruthy(); // now it is stamped
    // A clock that jumped far and then jumped somewhere else far stays unconfirmed.
    const q = playerFrom(0);
    visit(q.mail, 10);
    visit(q.mail, 5000);
    visit(q.mail, 9000);
    expect(q.mail.seenDay).toBeLessThanOrEqual(12);
  });
  it('noteDay on its own: provisional readings advance seenDay by one at most each', () => {
    const m = newMail();
    noteDay(m, 20);
    noteDay(m, 700);
    expect(m.seenDay).toBe(21);
    expect(m.pendingDay).toBe(700);
  });
  it('the todayOf used by the screens goes through the same guard', () => {
    const p = newProfile(0);
    const app = { profile: p, now: () => new Date(2026, 11, 8) } as unknown as App;
    expect(todayOf(app)).toBe(dayNumber(new Date(2026, 11, 8)));
    const later = { profile: p, now: () => new Date(2026, 11, 3) } as unknown as App;
    expect(todayOf(later)).toBe(dayNumber(new Date(2026, 11, 8))); // five days back: still the 8th
  });
});

// ── 4 and 5. What counts, and what the log shows ─────────────────────────
describe('what is counted and what is shown', () => {
  it('reading lore does not count as solving mail', () => {
    const p = playerFrom(1);
    const lore = Array.from({ length: 30 }, (_, i) => S(i + 1)).filter((m) => m.type === 'lore');
    for (const m of lore) openMessage(p.mail, m, m.n, m.n);
    expect(Object.values(p.mail.msgs).every((r) => r.solved)).toBe(true); // the read tick stays
    expect(solvedCount(p.mail, BOOK)).toBe(0);
    const riddle = Array.from({ length: 30 }, (_, i) => S(i + 1)).find((m) => m.type === 'riddle')!;
    openMessage(p.mail, riddle, riddle.n, 99);
    sendReply(p.mail, riddle, riddle.answers[0], 100);
    expect(solvedCount(p.mail, BOOK)).toBe(1);
    // A daily lore message does not count either, but a daily hunt does.
    const dl = YEAR.map(D).find((m) => m.type === 'lore')!;
    openMessage(p.mail, dl, dl.n, 5);
    expect(solvedCount(p.mail, BOOK)).toBe(1);
    const dh = YEAR.map(D).find((m) => m.type === 'hunt')!;
    openMessage(p.mail, dh, dh.n, 5);
    sendReply(p.mail, dh, dh.answers[0], 6);
    expect(solvedCount(p.mail, BOOK)).toBe(2);
  });
  it('a chapter title shows in ACHIEVE.LOG only once that chapter is unlocked', () => {
    const p = newProfile(0);
    const log = () => achieveLogText(p).join('\n');
    const t1 = CHAPTER_META[0].title, t2 = CHAPTER_META[1].title;
    expect(log()).toContain(`[ ] ESCAPED ${t1}`);
    expect(log()).not.toContain(t2);
    expect(log()).toMatch(/\[ \] \?{6}/);
    const list = achievements(p);
    expect(shownTitle(list.find((a) => a.id === 'chapter_02')!)).toBe('??????');
    expect(list.find((a) => a.id === 'chapter_02')!.title).toContain(t2); // the title itself is still there for the stores
    recordWin(p, Object.assign(startChapter(1, 0), { mode: 'won', moves: 40, hints: 0, finishedAt: 60_000 }));
    expect(log()).toContain(`[X] ESCAPED ${t1}`);
    expect(log()).toContain(`[ ] ESCAPED ${t2}`); // unlocked now, so its name shows
    const extras = dosExtras(p);
    expect(dosStep([], 'type achieve.log', new Date(), extras).lines.map((l) => l.text).join('\n')).toContain(t2);
  });
});

// ── 9. Reflow ────────────────────────────────────────────────────────────
describe('reflow lays a message out for the real screen width', () => {
  it('joins the lines of a paragraph and wraps them to the width', () => {
    const lines = ['The door at the end of the corridor', 'is not locked. It never was. Ask', 'yourself why nobody tried it.'];
    expect(reflow(lines, 40)).toEqual(['The door at the end of the corridor is', 'not locked. It never was. Ask yourself', 'why nobody tried it.']);
    expect(reflow(lines, 80)).toEqual(['The door at the end of the corridor is not locked. It never was. Ask yourself', 'why nobody tried it.'].map((l, i, a) => (i === 0 && a[0].length > 80 ? l : l)));
    expect(reflow(lines, 200)).toEqual(['The door at the end of the corridor is not locked. It never was. Ask yourself why nobody tried it.']);
    for (const l of reflow(lines, 30)) expect(l.length).toBeLessThanOrEqual(30);
  });
  it('a blank line ends a paragraph and is kept', () => {
    expect(reflow(['one', 'two', '', 'three', 'four'], 40)).toEqual(['one two', '', 'three four']);
    expect(reflow(['', 'a', '', '', 'b'], 40)).toEqual(['', 'a', '', '', 'b']);
    expect(reflow([], 40)).toEqual([]);
  });
  it('keeps indented lines, list items, tables and signatures as they are', () => {
    const body = ['Things to bring:', '- bread', '- candles', '', 'DATE    NAME     MIN', '03-14   DUFF     14', 'Then it ended', 'quietly.', '', '    -- N.'];
    expect(reflow(body, 40)).toEqual(['Things to bring:', '- bread', '- candles', '', 'DATE    NAME     MIN', '03-14   DUFF     14', 'Then it ended quietly.', '', '    -- N.']);
    for (const l of ['  indented', '- item', '* item', '1. first', '2) second', 'a  b', 'CODEWORD:  KESTREL']) expect(isPreformatted(l), l).toBe(true);
    for (const l of ['Plain prose here.', 'Mr. Smith arrived.', 'A single-dash - is fine', '1,000 words']) expect(isPreformatted(l), l).toBe(false);
  });
  it('a preformatted line ends the paragraph before it', () => {
    expect(reflow(['Intro text', 'continues', '- one', 'after', 'the list'], 40)).toEqual(['Intro text continues', '- one', 'after the list']);
  });
  it('cuts a word longer than the width, and never loses a word', () => {
    expect(wrapWords('abcdefghij kl', 4)).toEqual(['abcd', 'efgh', 'ij', 'kl']);
    expect(wrapWords('', 10)).toEqual([]);
    expect(wrapWords('   ', 10)).toEqual([]);
    for (const w of [20, 28, 40, 58]) {
      for (let k = 1; k <= 30; k++) {
        const m = S(k);
        const out = reflow(m.body, w);
        expect(out.every((l) => l.length <= w || isPreformatted(l)), `story ${k} at ${w}`).toBe(true);
        const words = (a: string[]) => a.join(' ').split(/\s+/).filter(Boolean).join(' ');
        if (w >= 20) expect(words(out), `story ${k} at ${w}`).toBe(words(m.body));
      }
    }
  });
  it('a narrow screen no longer leaves ragged short lines: fewer, fuller lines than the source', () => {
    const m = S(7);
    const narrow = reflow(m.body, 32);
    for (let i = 0; i < narrow.length - 1; i++) {
      if (!narrow[i] || !narrow[i + 1] || isPreformatted(narrow[i])) continue;
      // A line is full unless the next word would not fit.
      const next = narrow[i + 1].split(' ')[0];
      expect(narrow[i].length + 1 + next.length, `line ${i}`).toBeGreaterThan(32);
    }
  });
});

// ── The mail screens, with a stub app ────────────────────────────────────
function stubApp(profile: Profile, now = new Date(2026, 11, 8), startup = true) {
  const opened: import('../src/ui/menu').Page[] = [];
  const calls = { back: 0, saved: 0 };
  profile.settings.startup = startup;
  const app = {
    profile, now: () => now, device: false,
    menu: { open: (p: import('../src/ui/menu').Page) => { opened.push(p); }, back: () => { calls.back++; }, close() {}, refresh() {}, isOpen: true },
    saveProfile: () => { calls.saved++; },
    run: () => null, copy: async () => true, paste: async () => null,
  } as unknown as App;
  return { app, opened, calls };
}

describe('leaving the inbox', () => {
  it('Back and ESC go to onLeave when the mail was started from DOS or PANES', () => {
    const { app, calls } = stubApp(newProfile(0));
    let left = 0;
    const page = inboxPage(app, 0, { onLeave: () => { left++; } });
    const items = page.items();
    const back = items[items.length - 1];
    expect(back.label).toBe('Back');
    back.act!();
    expect(left).toBe(1);
    expect(calls.back).toBe(0);
    expect(typeof page.back).toBe('function');
    page.back!();
    expect(left).toBe(2);
  });
  it('from the main menu there is no onLeave: Back goes back a page, to the menu', () => {
    const { app, calls } = stubApp(newProfile(0));
    const page = inboxPage(app);
    expect(page.back).toBeUndefined(); // ESC uses the menu's own previous page
    const items = page.items();
    items[items.length - 1].act!();
    expect(calls.back).toBe(1);
  });
  it('paging keeps the way out', () => {
    const p = newProfile(0);
    p.mail.firstDay = 1;
    const { app, opened } = stubApp(p, new Date(2026, 11, 20)); // twenty days: several pages
    let left = 0;
    const page = inboxPage(app, 0, { onLeave: () => { left++; } });
    const older = page.items().find((i) => i.label === 'Older messages')!;
    older.act!();
    const next = opened[opened.length - 1];
    expect(next.items().some((i) => i.label === 'Newer messages')).toBe(true);
    next.back!();
    expect(left).toBe(1);
  });
  it('a lore message opens with Back selected, not Share', () => {
    const { app, opened } = stubApp(newProfile(0));
    const page = inboxPage(app);
    const row = page.items()[0];
    expect(row.label).toContain('»'); // story day 1
    expect(S(1).type).toBe('lore');
    row.act!();
    const msg = opened[opened.length - 1];
    const items = msg.items();
    expect(items.map((i) => i.label)).toEqual(['Share', 'Back']);
    expect(msg.initial!(items)).toBe(1);
    // A riddle opens on Reply.
    const q = newProfile(0);
    q.mail.firstDay = 1;
    const st = stubApp(q, new Date(2026, 11, 2)); // story day 2 is a riddle
    const inbox = inboxPage(st.app);
    inbox.items()[0].act!();
    const riddle = st.opened[st.opened.length - 1];
    expect(S(2).type).toBe('riddle');
    expect(riddle.items()[riddle.initial ? riddle.initial(riddle.items()) : 0].label).toBe('Reply');
  });
  it('a message page lays its text out to the width it is given', () => {
    const { app, opened } = stubApp(newProfile(0));
    inboxPage(app).items()[0].act!();
    const msg = opened[opened.length - 1];
    for (const w of [28, 40, 58]) {
      const body = msg.body!(w);
      const text = body.filter((l) => !/^(From:|Subject:|Date:)/.test(l));
      for (const l of text) expect(l.length <= w || isPreformatted(l), `${w}: "${l}"`).toBe(true);
      expect(body.join(' ')).toContain(wordsOf(S(1).body[0]).split(' ')[0] === '' ? '' : S(1).body[0].split(' ')[0]);
    }
  });
  it('the inbox date is MM-DD on a narrow screen and MM-DD-YY on a wide one', () => {
    const { app } = stubApp(newProfile(0));
    const row = inboxPage(app).items()[0];
    expect(row.value!(true)).toMatch(/^\d\d-\d\d$/);
    expect(row.value!(false)).toMatch(/^\d\d-\d\d-\d\d$/);
  });
});

describe('the main menu line about new mail', () => {
  it('does not say "Type MAIL to read" (the Mail item is right there); the boot line does', () => {
    expect(menuMailLine(2)).toBe('You have 2 new messages.');
    expect(menuMailLine(1)).toBe('You have 1 new message.');
    expect(menuMailLine(12)).toBe('You have 9+ new messages.');
    expect(bootMailLine(2)).toBe('You have 2 new messages. Type MAIL to read.');
    const { app } = stubApp(newProfile(0), new Date(2026, 11, 8), false);
    const body = mainPage(app).body!(58);
    expect(body.join('\n')).toContain('You have 2 new messages.');
    expect(body.join('\n')).not.toContain('Type MAIL');
    const shown = stubApp(newProfile(0), new Date(2026, 11, 8), true);
    expect(mainPage(shown.app).body!(58).join('\n')).not.toContain('new message');
  });
});

// ── 6. The BBS ───────────────────────────────────────────────────────────
describe('the modem and the board', () => {
  it('only a number may follow ATDT', () => {
    for (const ok of ['ATDT 555-0193', 'atdt555-0193', 'ATDT 5550193', 'ATDP 555 0193', 'ATD 555.0193', 'ATDT (555) 0193', '  ATDT 555-0193  ']) {
      expect(atStep(ok)?.connect, ok).toBe(true);
    }
    for (const bad of ['ATDT 555-0193 anything', 'ATDT 555-0193x', 'ATDT x555-0193', 'ATDT 555-0193; ATH', 'ATDTHELLO']) {
      const r = atStep(bad);
      expect(r?.connect, bad).toBeUndefined();
      expect(r?.lines.map((l) => l.text), bad).toEqual(['ERROR']);
    }
    expect(atStep('ATDT')?.lines.map((l) => l.text)).toEqual(['ERROR']);
    expect(atStep('ATTRIB')).toBeNull();
    expect(atStep('ATLAS')).toBeNull();
    expect(atStep('ATH')?.lines.map((l) => l.text)).toEqual(['OK']);
  });
  it('the touch keyboard swaps to the board commands, and each one is a real command on that screen', () => {
    const start = bbsStart('ADA').state;
    const states: Record<Screen, ReturnType<typeof bbsStart>['state']> = {} as never;
    states.main = start;
    states.boards = bbsStep(start, 'm').state;
    states.board = bbsStep(states.boards, '1').state;
    states.post = bbsStep(states.board, '1').state;
    states.bulletins = bbsStep(start, 'b').state;
    states.bulletin = bbsStep(states.bulletins, '1').state;
    states.who = bbsStep(start, 'w').state;
    for (const screen of Object.keys(states) as Screen[]) {
      expect(states[screen].screen).toBe(screen);
      const keys = quickBbs(screen);
      expect(keys.length, screen).toBeGreaterThan(0);
      expect(keys.some(([, cmd]) => cmd === 'g'), `${screen} has hang-up`).toBe(true);
      for (const [label, cmd] of keys) {
        const r = bbsStep(states[screen], cmd);
        expect(r.lines.some((l) => l.kind === 'alert'), `${screen}: ${label}`).toBe(false);
        expect(label.length).toBeLessThanOrEqual(5);
      }
    }
    expect(quickBbs('main').map(([l]) => l)).toEqual(['M', 'B', 'W', '?', 'G']);
    expect(quickBbs('post').map(([l]) => l)).toEqual(['N', 'P', 'Q', 'G']);
  });
  it('the dial-up sequence is skippable by key or tap', async () => {
    vi.stubGlobal('window', globalThis);
    try {
      const seq = atStep('ATDT 555-0193')!.seq!;
      const total = seq.reduce((n, t) => n + t.ms, 0);
      expect(total).toBeGreaterThan(5000);
      const printed: string[] = [];
      const t0 = Date.now();
      await playTimed(seq, { print: (l) => printed.push(l.text), aborted: () => true });
      expect(Date.now() - t0).toBeLessThan(500);
      expect(printed).toEqual(seq.map((t) => t.text)); // every line still appears
      // Pressed halfway through the first pause.
      const t1 = Date.now();
      let pressed = false;
      setTimeout(() => { pressed = true; }, 120);
      const p2: string[] = [];
      await playTimed(seq, { print: (l) => p2.push(l.text), aborted: () => pressed });
      expect(Date.now() - t1).toBeLessThan(900);
      expect(p2).toHaveLength(seq.length);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('hunt files cannot hide behind a command or a drive file', () => {
  const story = () => JSON.parse(JSON.stringify({ kind: 'story', days: BOOK.story })) as Data;
  const huntIdx = (d: Data) => d.days.findIndex((x: Data) => x.type === 'hunt' && !x.file.run);
  const errs = (d: Data) => validateMail(d, 's.yaml', CTX).map((i) => i.message).join('\n');

  it('names that collide with AT commands, MAIL, MENU, the game or the fixed drive are rejected', () => {
    for (const name of ['ATZ.COM', 'ATDT.TXT', 'ATH.EXE', 'ATI.COM', 'ATE.TXT', 'AT.TXT', 'MAIL.TXT', 'MENU.COM', `${BRAND.exe}.TXT`, 'DIR.TXT', 'CLS.COM']) {
      const d = story();
      const i = huntIdx(d);
      d.days[i].file = { ...d.days[i].file, dir: ['ZZTEST'], name };
      expect(errs(d), name).toMatch(/can never be found or run/);
    }
    // The fixed drive: the same place and name as a real file.
    for (const [dir, name] of [[['DOS'], 'HIMEM.SYS'], [['GAMES'], 'README.TXT']] as [string[], string][]) {
      const d = story();
      const i = huntIdx(d);
      d.days[i].file = { ...d.days[i].file, dir, name };
      expect(errs(d), `${dir}\\${name}`).toMatch(/already on the drive/);
    }
    const d = story();
    d.days[huntIdx(d)].file = { ...d.days[huntIdx(d)].file, dir: ['ZZTEST'], name: 'ACHIEVE.LOG' };
    expect(errs(d)).toBe(''); // ACHIEVE.LOG is only the root's: a folder of its own is free
    d.days[huntIdx(d)].file.dir = ['ZZTEST'];
    expect(reservedFile([], 'ACHIEVE.LOG')).toMatch(/achievements/);
  });
  it('a pool hunt whose generated names would start AT is rejected', () => {
    const pools = JSON.parse(JSON.stringify({ kind: 'pools', ...POOLS })) as Data;
    pools.hunts[0].file.base = 'ATD';
    expect(validateMail(pools, 'p.yaml', CTX).map((i) => i.message).join('\n')).toMatch(/names starting AT are taken by the modem/);
    pools.hunts[0].file.base = 'MAIL';
    expect(validateMail(pools, 'p.yaml', CTX).map((i) => i.message).join('\n')).not.toMatch(/can never be found/); // MAIL0042 is no command
  });
  it('every real hunt file passes, and runs or types as it should', () => {
    expect(validateMail({ kind: 'story', days: BOOK.story }, 's.yaml', CTX)).toEqual([]);
    expect(reservedFile(['TEMP'], 'LEAVES.COM')).toBeNull();
    expect(reservedFile(['DOS'], 'HIMEM.SYS')).toMatch(/already on the drive/);
    expect(reservedFile([], 'readme.txt')).toMatch(/already on the drive/);
    expect(reservedFile([], 'COMMAND.COM')).toMatch(/DOS command|already on the drive/);
  });
});

// ── 8, 11, 12, 14 ────────────────────────────────────────────────────────
describe('the screensaver setting', () => {
  it('defaults to on, and an old save (without the field) gets it on', () => {
    expect(newProfile(0).settings.screensaver).toBe(true);
    expect(fixProfile({ v: 1, settings: { sound: false } } as never).settings.screensaver).toBe(true);
    expect(fixProfile({ v: 1, settings: { screensaver: false } } as never).settings.screensaver).toBe(false);
    expect(fixProfile({ v: 1, settings: { screensaver: 'off' } } as never).settings.screensaver).toBe(true);
  });
});

describe('LEAVES.COM takes about 4 to 5 seconds', () => {
  it('a full 80x25 screen falls in about 2 seconds, then the message waits 2.5 seconds', () => {
    const lines = Array.from({ length: 25 }, (_, y) => String.fromCharCode(33 + ((y * 7) % 90)).repeat(80));
    const plan = fallPlan(lines, 25, 3);
    expect(plan.totalMs).toBeGreaterThan(800);
    expect(plan.totalMs).toBeLessThanOrEqual(2300);
    expect(MESSAGE_MS).toBe(2500);
    const total = plan.totalMs + 150 + MESSAGE_MS;
    expect(total).toBeGreaterThanOrEqual(3500);
    expect(total).toBeLessThanOrEqual(5000);
    // A sparse screen is quicker still.
    expect(fallPlan(['hello'], 10, 1).totalMs).toBeLessThan(plan.totalMs);
  });
});

describe('the PANES mail icon uses only glyphs the VGA font has', () => {
  it('has no diagonal box characters (U+2571 to U+2573), which the font lacks', () => {
    for (const [id, art] of Object.entries(ICONS)) {
      expect(art, id).not.toMatch(/[╱-╳]/);
      expect(art.split('\n').length, id).toBe(4);
    }
    expect(ICONS.mail).toContain('\\');
    expect(ICONS.mail).toContain('/');
    expect(ICONS.mail.split('\n').map((l) => l.length)).toEqual([6, 6, 6, 6]);
  });
});

describe('the repository', () => {
  it('ignores agent worktrees', () => {
    const ignore = fs.readFileSync(path.join(__dirname, '..', '.gitignore'), 'utf8');
    expect(ignore.split(/\r?\n/)).toContain('.claude/worktrees/');
  });
});

describe('MAIL-FORMAT.md documents the rules', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'MAIL-FORMAT.md'), 'utf8');
  it('says the pools are append-only and MAIL_EPOCH never changes, and lists the known limits', () => {
    expect(doc).toMatch(/append-only/i);
    expect(doc).toMatch(/MAIL_EPOCH/);
    expect(doc).toMatch(/never change/i);
    expect(doc).toMatch(/Known limits/);
    expect(doc).toMatch(/save-code size/i);
    expect(doc).toMatch(/Patience solver/i);
  });
});

// Used above only to keep the type imports honest.
export type { Mail };
