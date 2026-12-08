// The DAILY DISK: the same puzzle for the same UTC date, a different one on other dates, every one
// solvable, the result card, and how a finish feeds the profile and the streak.

import { describe, it, expect } from 'vitest';
import {
  DAILY_EPOCH, resolveEpoch, DAILY_KINDS, dayNumber, dateOfDay, todayNumber, dailyKind, dailyData, dailySeed, dayOfRun, startDaily, loadDaily,
  dailyCard, dailyBlocks, barOf, clock, recordDaily, streakLine,
} from '../src/daily';
import { finishTurn } from '../src/session';
import { noteLogon } from '../src/daily';
import { newProfile } from '../src/profile';
import { assertChapter } from '../src/engine/validate';
import { CHAPTER_META, LAST_CHAPTER, DAILY_CHAPTER, getChapter, chapterOf } from '../src/engine/chapters';
import { step, solvePuzzle, intro, stage, statusFor, isFallbackReply, type State, type Line } from '../src/engine/game';
import { rngFor } from '../src/engine/rng';
import { shuffled } from '../src/ui/slide';
import { scrambled } from '../src/ui/wires';
import { wireGrid, wireLive } from '../src/engine/kinds/wires';
import { addDays, utcDate } from '../src/streak';

type Cmd = string | { solve: string };
const play = (s: State, cmds: Cmd[], now = 1000) => {
  const lines: Line[] = [];
  for (const c of cmds) lines.push(...(typeof c === 'string' ? step(s, c, now) : solvePuzzle(s, c.solve, now)));
  return lines;
};
const solutionOf = (day: number) => dailyData(day).solution as Cmd[];

describe('the daily epoch launch setting', () => {
  it('takes a valid YYYY-MM-DD from the build, and falls back otherwise', () => {
    expect(resolveEpoch('2027-01-15', 'X')).toBe('2027-01-15');
    for (const bad of [undefined, '', 'tomorrow', '2027-1-5', '2027-02-30', '2027-13-01', '20270115', 5]) expect(resolveEpoch(bad, 'X')).toBe('X');
    expect(resolveEpoch(undefined)).toBe('2026-07-01');
  });
});

describe('day numbers', () => {
  it('count from the fixed epoch, which is day 1', () => {
    expect(dayNumber(DAILY_EPOCH)).toBe(1);
    expect(dayNumber(addDays(DAILY_EPOCH, 1))).toBe(2);
    expect(dayNumber(addDays(DAILY_EPOCH, 141))).toBe(142);
    expect(dayNumber('2026-11-29')).toBe(152);
    expect(dateOfDay(1)).toBe(DAILY_EPOCH);
    expect(dateOfDay(142)).toBe(addDays(DAILY_EPOCH, 141));
    for (const d of [1, 2, 31, 365, 1000]) expect(dayNumber(dateOfDay(d))).toBe(d);
  });

  it('never go below 1, even for a device clock set before the epoch', () => {
    expect(dayNumber('2020-01-01')).toBe(1);
  });

  it('turn over at midnight UTC, wherever the player is', () => {
    const just = Date.UTC(2026, 10, 29, 23, 59, 59, 999);
    expect(todayNumber(just)).toBe(152);
    expect(todayNumber(just + 1)).toBe(153);
  });

  it('rotate the kind of puzzle, one a day', () => {
    const kinds = Array.from({ length: 5 }, (_, i) => dailyKind(i + 1));
    expect(new Set(kinds).size).toBe(DAILY_KINDS.length);
    expect(dailyKind(1)).toBe(dailyKind(6));
    expect(dailyKind(2)).toBe(dailyKind(12));
    expect(dailyKind(3)).not.toBe(dailyKind(4));
  });
});

describe('the same puzzle for the same date, another one for another', () => {
  it('builds identical data every time for one day', () => {
    for (const day of [1, 2, 3, 4, 5, 142, 999]) {
      expect(JSON.stringify(dailyData(day))).toBe(JSON.stringify(dailyData(day)));
    }
  });

  it('has the same details for a whole day, whenever the player starts', () => {
    const a = startDaily(142, 1000);
    const b = startDaily(142, 99_999_999);
    expect(a.seed).toBe(b.seed);
    expect(JSON.stringify(chapterOf(a)?.puzzles)).toBe(JSON.stringify(chapterOf(b)?.puzzles));
  });

  it('differs between days of the same kind (code, route, wiring and numbers)', () => {
    for (const kind of ['lamps', 'maze', 'wires', 'quiz'] as const) {
      const days = Array.from({ length: 40 }, (_, i) => i + 1).filter((d) => dailyKind(d) === kind);
      const seen = new Set(days.map((d) => JSON.stringify(dailyData(d).puzzles)));
      expect(seen.size, `${kind}: ${days.length} days gave ${seen.size} puzzles`).toBe(days.length);
    }
  });

  it('scrambles the picture and the wiring from the day, the same for everyone', () => {
    const slide = (day: number) => shuffled(80, rngFor(dailySeed(day), 'slide').next).join('');
    const slideDays = Array.from({ length: 60 }, (_, i) => i + 1).filter((d) => dailyKind(d) === 'slide');
    expect(slide(slideDays[0])).toBe(slide(slideDays[0]));
    expect(new Set(slideDays.map(slide)).size).toBeGreaterThan(slideDays.length - 2);
    const wires = (day: number) => {
      const grid = wireGrid({ tiles: dailyData(day).puzzles.wires.tiles });
      return scrambled(grid, rngFor(dailySeed(day), 'wires').next);
    };
    const wireDays = Array.from({ length: 60 }, (_, i) => i + 1).filter((d) => dailyKind(d) === 'wires');
    expect(wires(wireDays[0])).toEqual(wires(wireDays[0]));
    expect(new Set(wireDays.map((d) => wires(d).join(''))).size).toBeGreaterThan(wireDays.length - 2);
    // A scramble is never already solved.
    for (const d of wireDays) expect(wireLive(wireGrid({ tiles: dailyData(d).puzzles.wires.tiles }), wires(d)).solved).toBe(false);
  });
});

describe('every daily puzzle is a checked, solvable chapter', () => {
  it('passes the chapter checker and is won by its solution, for 500 days', () => {
    for (let day = 1; day <= 500; day++) {
      assertChapter(dailyData(day), `daily #${day}`);
      const s = startDaily(day, 0);
      expect(s.chapter).toBe(DAILY_CHAPTER);
      expect(dayOfRun(s)).toBe(day);
      const hintOk = (st: State) => chapterOf(st)!.hints.some((h) => h.id === stage(st) && h.lines.length > 0);
      for (const c of solutionOf(day)) {
        expect(hintOk(s), `day ${day}: no hints in ${s.room}`).toBe(true);
        const lines = play(s, [c]);
        const only = lines.length === 1 ? lines[0].text : '';
        expect(isFallbackReply(only), `day ${day}: the game did not understand ${JSON.stringify(c)}`).toBe(false);
      }
      expect(s.mode, `day ${day} (${dailyKind(day)}) was not won`).toBe('won');
    }
  });

  it('can be played through HINT too: its last hint gives the answer', () => {
    for (const day of [1, 2, 3, 4, 5]) {
      const s = startDaily(day, 0);
      for (let i = 0; i < 6; i++) step(s, 'hint', 1000);
      expect(s.hints).toBe(chapterOf(s)!.hints[0].lines.length);
    }
  });

  it('can be resumed after a reload: the saved run plays on once its day is loaded again', () => {
    const day = 3;
    const s = startDaily(day, 0);
    const sol = solutionOf(day);
    play(s, sol.slice(0, 3));
    const saved = JSON.parse(JSON.stringify(s)) as State;
    startDaily(day + 1, 0); // another day is now the loaded one, as after a reload
    loadDaily(day);
    play(saved, sol.slice(3));
    expect(saved.mode).toBe('won');
  });

  it('can be done from a saved game halfway', () => {
    const day = 3; // the maze: several steps
    const s = startDaily(day, 0);
    const sol = solutionOf(day);
    play(s, sol.slice(0, 3));
    const back = JSON.parse(JSON.stringify(s)) as State;
    expect(statusFor(back)[0]).toBe('DAILY DISK');
    play(back, sol.slice(3));
    expect(back.mode).toBe('won');
  });

  it('is not in the chapter menus, and starts as its own title', () => {
    startDaily(7, 0);
    expect(CHAPTER_META.map((c) => c.n)).toEqual(Array.from({ length: LAST_CHAPTER }, (_, i) => i + 1));
    expect(CHAPTER_META.some((c) => c.n === DAILY_CHAPTER)).toBe(false);
    expect(getChapter(DAILY_CHAPTER)?.title).toBe('DAILY DISK #7');
    expect(intro(startDaily(7, 0))[0].text).toBe('DAILY DISK #7');
    expect(loadDaily(8).title).toBe('DAILY DISK #8');
  });

  it('says "Today\'s puzzle" for today and names the number and date for an archive day', () => {
    const now = Date.parse('2026-11-29T12:00:00Z');
    const today = todayNumber(now);
    const textOf = (s: State) => intro(s).map((l) => l.text).join('\n');
    expect(textOf(startDaily(today, now))).toContain("Today's puzzle is ");
    const past = today - 1; // 2026-11-28
    const old = textOf(startDaily(past, now));
    expect(old).not.toContain("Today's puzzle");
    expect(old).toContain(`Daily disk #${past} (2026-11-28) is `);
    expect(old).toContain('Everyone in the world had the same one.');
    // the intro wording is the only difference
    const a = dailyData(past, true), b = dailyData(past, false);
    expect({ ...a, intro: 0 }).toEqual({ ...b, intro: 0 });
  });

  it('keeps a wrong guess from changing anything it should not', () => {
    const day = 1; // lamps
    expect(dailyKind(day)).toBe('lamps');
    const s = startDaily(day, 0);
    const code = dailyData(day).puzzles.lock.code as string;
    const wrong = code === '1234' ? '5678' : '1234';
    expect(play(s, [`enter ${wrong}`]).map((l) => l.text).join('|')).toContain('The lock stays shut.');
    expect(s.mode).toBe('play');
    expect(play(s, ['enter 12']).map((l) => l.text)).toContain('The lock has four digits.');
  });
});

describe('the result card', () => {
  it('looks like DOSCAPE DAILY #n, a bar, hints and the time, and never gives the answer away', () => {
    const day = 1;
    const s = startDaily(day, 0);
    step(s, 'hint', 1000);
    play(s, solutionOf(day), 252_000);
    expect(dailyCard(s)).toMatch(/^DOSCAPE DAILY #1 {2}[█░]{4} {2}hints:1 {2}04:12$/);
    expect(dailyCard(s)).toBe('DOSCAPE DAILY #1  ███░  hints:1  04:12');
    expect(dailyCard(s)).not.toContain(dailyData(day).puzzles.lock.code);
  });

  it('shows a full bar for no hints, and fewer blocks for more', () => {
    const blocks = (hints: number, moves = 5) => {
      const s = startDaily(2, 0);
      s.hints = hints; s.moves = moves;
      return dailyBlocks(s);
    };
    expect(blocks(0)).toBe(4);
    expect(blocks(1)).toBe(3);
    expect(blocks(3)).toBe(2);
    expect(blocks(9)).toBe(1);
    expect(blocks(0, 10_000)).toBe(3);
    expect(barOf(4)).toBe('████');
    expect(barOf(1)).toBe('█░░░');
  });

  it('formats the time as mm:ss', () => {
    expect(clock(0)).toBe('00:00');
    expect(clock(252_000)).toBe('04:12');
    expect(clock(59_499)).toBe('00:59');
    expect(clock(61 * 60_000)).toBe('61:00');
  });
});

describe('finishing a daily', () => {
  const finish = (profile = newProfile(), day = 152, start = Date.parse(`${dateOfDay(day)}T12:00:00Z`)) => {
    const s = startDaily(day, start);
    const lines = play(s, solutionOf(day), start + 90_000);
    const changed = finishTurn(profile, s, 'play', lines);
    return { s, lines, changed, profile };
  };

  it('scores the first finish of the day, starts the streak and adds the card to the win screen', () => {
    const { s, lines, changed, profile } = finish();
    expect(changed).toBe(true);
    expect(profile.daily).toMatchObject({ day: 152, timeMs: 90_000, hints: 0, blocks: 4 });
    expect(profile.streak).toMatchObject({ current: 1, best: 1, last: dateOfDay(152) });
    const text = lines.map((l) => l.text);
    expect(text).toContain(dailyCard(s));
    expect(text.some((t) => t.startsWith('STREAK: 1 DAY'))).toBe(true);
    expect(text.some((t) => t.includes('Type COPY'))).toBe(true);
    expect(text.some((t) => t.includes('CHAPTER'))).toBe(false); // no "next chapter"
    expect(profile.chapters[DAILY_CHAPTER]).toBeUndefined(); // it is not a chapter record
  });

  it('does not count an archive day, or a day finished after its midnight', () => {
    const profile = newProfile();
    const today = Date.parse(`${dateOfDay(160)}T12:00:00Z`);
    const past = finish(profile, 152, today); // day #152 played on day #160
    expect(past.changed).toBe(false);
    expect(profile.daily).toBeNull();
    expect(profile.streak.current).toBe(0);
    expect(past.lines.map((l) => l.text).join(' ')).toContain('A past day: practice only');
  });

  it('lets a replay happen but not count', () => {
    const profile = newProfile();
    finish(profile);
    const before = JSON.stringify(profile);
    const again = finish(profile);
    expect(again.changed).toBe(false);
    expect(JSON.stringify(profile)).toBe(before);
    expect(again.lines.map((l) => l.text).join('\n')).toContain('does not count');
    expect(again.lines.map((l) => l.text)).toContain(dailyCard(again.s));
  });

  it('adds a day to the streak when played the next day, and not when a day is skipped', () => {
    const profile = newProfile();
    finish(profile, 152);
    finish(profile, 153);
    expect(profile.streak.current).toBe(2);
    finish(profile, 155); // the 154th was missed, and no freeze is held
    expect(profile.streak).toMatchObject({ current: 1, best: 2 });
  });

  it('lets a freeze earned by 7 days cover one missed day, and says so', () => {
    const profile = newProfile();
    for (let d = 100; d < 107; d++) finish(profile, d);
    expect(profile.streak).toMatchObject({ current: 7, freezes: 1 });
    const covered = finish(profile, 108); // missed 107
    expect(profile.streak).toMatchObject({ current: 8, freezes: 0 });
    expect(covered.lines.map((l) => l.text).join('\n')).toContain('A STREAK FREEZE COVERED YOUR MISSED DAY.');
  });

  it('still scores the daily disk when opening the day\'s mail already counted the day', () => {
    const profile = newProfile();
    noteLogon(profile, Date.parse(`${dateOfDay(152)}T08:00:00Z`)); // the mail, that morning
    expect(profile.streak).toMatchObject({ current: 1, last: dateOfDay(152) });
    const { changed, lines } = finish(profile, 152);
    expect(changed).toBe(true);
    expect(profile.daily).toMatchObject({ day: 152 });
    expect(profile.streak.current).toBe(1); // one streak: the same day is not counted twice
    const text = lines.map((l) => l.text).join('\n');
    expect(text).toContain('STREAK: 1 DAY');
    expect(text).not.toContain('does not count');
  });

  it('keeps the streak going across days kept by mail and days kept by the daily disk', () => {
    const profile = newProfile();
    finish(profile, 152);
    noteLogon(profile, Date.parse(`${dateOfDay(153)}T09:00:00Z`));
    finish(profile, 154);
    expect(profile.streak).toMatchObject({ current: 3, best: 3 });
  });

  it('does nothing for a run that is not a daily', () => {
    const profile = newProfile();
    const s = startDaily(5, 0);
    s.chapter = 1; delete s.seed;
    expect(recordDaily(profile, s)).toBeNull();
    expect(profile.streak.current).toBe(0);
  });

  it('shows the streak as of now: STREAK: n DAYS', () => {
    const profile = newProfile();
    expect(streakLine(profile, Date.UTC(2026, 10, 29))).toBe('STREAK: 0 DAYS');
    finish(profile, 152); // 2026-11-29
    expect(streakLine(profile, Date.UTC(2026, 10, 29, 23, 59))).toBe('STREAK: 1 DAY');
    expect(streakLine(profile, Date.UTC(2026, 10, 30))).toBe('STREAK: 1 DAY'); // still alive tomorrow
    expect(streakLine(profile, Date.UTC(2026, 11, 2))).toBe('STREAK: 0 DAYS'); // gone after a missed day
    expect(utcDate(Date.UTC(2026, 10, 29))).toBe(dateOfDay(152));
  });
});
