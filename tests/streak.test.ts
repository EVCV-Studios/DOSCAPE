// The daily streak (src/streak.ts) and how the profile keeps it, including old profiles and save codes.

import { describe, it, expect } from 'vitest';
import {
  newStreak, fixStreak, recordDay, streakOn, utcDate, addDays, daysBetween, isDate, fixDailyResult, MAX_FREEZES, type Streak,
} from '../src/streak';
import { newProfile, fixProfile, exportCode, importCode, recordWin, layoutsCleared, type Profile } from '../src/profile';
import { startChapter } from '../src/engine/chapters';

/** Finish the daily on each of these dates, in order, and return the streak after the last. */
function play(dates: string[], from: Streak = newStreak()): Streak {
  return dates.reduce((st, d) => recordDay(st, d).streak, from);
}
const run = (start: string, days: number, from: Streak = newStreak()) => play(Array.from({ length: days }, (_, i) => addDays(start, i)), from);

describe('UTC dates', () => {
  it('change at midnight UTC, whatever the time zone', () => {
    expect(utcDate(Date.UTC(2026, 0, 1, 23, 59, 59, 999))).toBe('2026-01-01');
    expect(utcDate(Date.UTC(2026, 0, 2, 0, 0, 0, 0))).toBe('2026-01-02');
    expect(utcDate(Date.UTC(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
    expect(utcDate(Date.UTC(2027, 0, 1))).toBe('2027-01-01');
  });

  it('count days across months, years and leap days', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2026-05-05', '2026-05-05')).toBe(0);
    expect(daysBetween('2026-05-06', '2026-05-05')).toBe(-1);
  });

  it('refuse things that are not dates', () => {
    for (const bad of ['', 'today', '2026-02-30', '2026-13-01', '2026-1-1', '26-01-01', null, 5, undefined]) expect(isDate(bad)).toBe(false);
    expect(isDate('2028-02-29')).toBe(true);
    expect(isDate('2027-02-29')).toBe(false);
  });
});

describe('streak: counting days in a row', () => {
  it('starts at 1 on the first daily ever', () => {
    const c = recordDay(newStreak(), '2026-08-01');
    expect(c).toMatchObject({ counted: true, usedFreeze: false, earnedFreeze: false });
    expect(c.streak).toEqual({ current: 1, best: 1, last: '2026-08-01', freezes: 0 });
  });

  it('counts a second daily on the same day for nothing', () => {
    const once = recordDay(newStreak(), '2026-08-01').streak;
    const again = recordDay(once, '2026-08-01');
    expect(again.counted).toBe(false);
    expect(again.streak).toEqual(once);
  });

  it('adds one for each consecutive day, over a month and year end', () => {
    expect(run('2026-08-01', 5).current).toBe(5);
    const st = run('2026-12-29', 5);
    expect(st).toMatchObject({ current: 5, last: '2027-01-02' });
  });

  it('counts midnight UTC as the new day: 23:59:59Z then 00:00:00Z is consecutive', () => {
    const a = recordDay(newStreak(), utcDate(Date.UTC(2026, 8, 1, 23, 59, 59))).streak;
    const b = recordDay(a, utcDate(Date.UTC(2026, 8, 2, 0, 0, 0))).streak;
    expect(b.current).toBe(2);
    // ...and two plays inside the same UTC day are one day.
    const c = recordDay(b, utcDate(Date.UTC(2026, 8, 2, 23, 59, 59))).streak;
    expect(c.current).toBe(2);
  });

  it('ignores a clock that went backwards', () => {
    const st = run('2026-08-10', 3);
    const c = recordDay(st, '2026-08-05');
    expect(c.counted).toBe(false);
    expect(c.streak).toEqual(st);
    expect(recordDay(st, 'junk').counted).toBe(false);
  });
});

describe('streak: a missed day', () => {
  it('starts again at 1 if one day is missed and no freeze is held (the best is kept)', () => {
    const st = run('2026-08-01', 4); // 1st-4th
    const after = recordDay(st, '2026-08-06'); // missed the 5th
    expect(after.counted).toBe(true);
    expect(after.usedFreeze).toBe(false);
    expect(after.streak).toMatchObject({ current: 1, best: 4, last: '2026-08-06' });
  });

  it('covers one missed day with a freeze, which is used up', () => {
    const st = { ...run('2026-08-01', 7), freezes: 1 }; // 7 days; one freeze (earned on day 7)
    expect(st.freezes).toBe(1);
    const after = recordDay(st, '2026-08-09'); // missed the 8th
    expect(after.usedFreeze).toBe(true);
    expect(after.streak).toMatchObject({ current: 8, best: 8, freezes: 0, last: '2026-08-09' });
    // The missed day did not add a day: 7 -> 8, not 7 -> 9.
  });

  it('cannot cover two missed days, and keeps the freeze', () => {
    const st = run('2026-08-01', 7);
    const after = recordDay(st, '2026-08-10'); // missed the 8th and 9th
    expect(after.usedFreeze).toBe(false);
    expect(after.streak).toMatchObject({ current: 1, best: 7, freezes: 1 });
  });

  it('uses a freeze and earns one in the same move when that lands on a multiple of 7', () => {
    const st = { ...run('2026-08-01', 6), freezes: 1 };
    const after = recordDay(st, '2026-08-08'); // missed the 7th; today is streak day 7
    expect(after.usedFreeze).toBe(true);
    expect(after.earnedFreeze).toBe(true);
    expect(after.streak).toMatchObject({ current: 7, freezes: 1 });
  });

  it('works across a month end', () => {
    const st = { ...run('2026-01-28', 3), freezes: 1 }; // 28, 29, 30 Jan
    const after = recordDay(st, '2026-02-01'); // missed the 31st
    expect(after.usedFreeze).toBe(true);
    expect(after.streak.current).toBe(4);
  });
});

describe('streak: freezes are earned every 7 days, two at most', () => {
  it('earns one at day 7, another at day 14, and no more than 2', () => {
    expect(run('2026-08-01', 6).freezes).toBe(0);
    expect(run('2026-08-01', 7).freezes).toBe(1);
    expect(run('2026-08-01', 13).freezes).toBe(1);
    expect(run('2026-08-01', 14).freezes).toBe(2);
    expect(run('2026-08-01', 21).freezes).toBe(MAX_FREEZES);
    expect(run('2026-08-01', 28).freezes).toBe(MAX_FREEZES);
  });

  it('says so when a freeze is earned', () => {
    const six = run('2026-08-01', 6);
    expect(recordDay(six, '2026-08-07')).toMatchObject({ earnedFreeze: true });
    const twoHeld = { ...run('2026-08-01', 20), freezes: 2 };
    expect(recordDay(twoHeld, '2026-08-21').earnedFreeze).toBe(false);
  });

  it('spends them one missed day at a time', () => {
    let st = run('2026-08-01', 14); // 2 freezes held, last = Aug 14
    st = recordDay(st, '2026-08-16').streak; // missed 15th
    expect(st).toMatchObject({ current: 15, freezes: 1 });
    st = recordDay(st, '2026-08-18').streak; // missed 17th
    expect(st).toMatchObject({ current: 16, freezes: 0 });
    st = recordDay(st, '2026-08-20').streak; // missed 19th, nothing left to cover it
    expect(st).toMatchObject({ current: 1, best: 16 });
  });
});

describe('streak: what the menu shows', () => {
  it('is alive today, the day after, and with a freeze the day after that', () => {
    const st = run('2026-08-01', 3); // last = Aug 3
    expect(streakOn(st, '2026-08-03')).toBe(3);
    expect(streakOn(st, '2026-08-04')).toBe(3);
    expect(streakOn(st, '2026-08-05')).toBe(0);
    const held = { ...st, freezes: 1 };
    expect(streakOn(held, '2026-08-05')).toBe(3);
    expect(streakOn(held, '2026-08-06')).toBe(0);
    expect(streakOn(newStreak(), '2026-08-06')).toBe(0);
  });
});

describe('a profile with no streak (an old one), a damaged one, and save codes', () => {
  const old = (): Record<string, unknown> => {
    const p = newProfile() as unknown as Record<string, unknown>;
    delete p.streak;
    delete p.daily;
    return { ...p, name: 'OLDTIMER', chapters: { 1: { plays: 2, done: true, bestTimeMs: 5000, bestMoves: 40, fewestHints: 0, bestRank: 'GHOST' } } };
  };

  it('is given a zero streak and no daily, and keeps everything else', () => {
    const p = fixProfile(old() as Partial<Profile>);
    expect(p.streak).toEqual({ current: 0, best: 0, last: '', freezes: 0 });
    expect(p.daily).toBeNull();
    expect(p.name).toBe('OLDTIMER');
    expect(p.chapters[1].done).toBe(true);
    expect(newProfile().streak).toEqual(p.streak);
  });

  it('has damaged streak fields put right', () => {
    const p = fixProfile({ ...old(), streak: { current: -3, best: 'x', last: 'yesterday', freezes: 99 }, daily: { day: 'a' } } as unknown as Partial<Profile>);
    expect(p.streak).toEqual({ current: 0, best: 0, last: '', freezes: MAX_FREEZES });
    expect(p.daily).toBeNull();
    expect(fixStreak({ current: 9, best: 2, last: '2026-08-01', freezes: 1 })).toEqual({ current: 9, best: 9, last: '2026-08-01', freezes: 1 });
    expect(fixStreak('nope')).toEqual(newStreak());
    expect(fixDailyResult({ day: 3, timeMs: 1000, moves: 4, hints: 0, blocks: 9 })).toBeNull();
    expect(fixDailyResult({ day: 3, timeMs: 1000, moves: 4, hints: 0, blocks: 3 })).toEqual({ day: 3, timeMs: 1000, moves: 4, hints: 0, blocks: 3 });
  });

  it('survives export and import (save codes)', () => {
    const p = newProfile();
    p.streak = { current: 9, best: 12, last: '2026-08-09', freezes: 2 };
    p.daily = { day: 40, timeMs: 252_000, moves: 11, hints: 1, blocks: 3 };
    const back = importCode(exportCode(p, null));
    expect(back?.p.streak).toEqual(p.streak);
    expect(back?.p.daily).toEqual(p.daily);
  });

  it('is migrated when an old save code is imported', () => {
    const o = old();
    const code = 'LKD1-' + btoa(unescape(encodeURIComponent(JSON.stringify({ p: o, r: null }))));
    const back = importCode(code);
    expect(back?.p.streak).toEqual(newStreak());
    expect(back?.p.daily).toBeNull();
    expect(back?.p.name).toBe('OLDTIMER');
  });
});

describe('the profile remembers which layouts were cleared', () => {
  it('counts an old record as having cleared layout A', () => {
    expect(layoutsCleared(undefined)).toEqual([]);
    expect(layoutsCleared({ plays: 1, done: true, bestTimeMs: 1, bestMoves: 1, fewestHints: 0, bestRank: 'GHOST' })).toEqual(['A']);
    expect(layoutsCleared({ plays: 1, done: false, bestTimeMs: 0, bestMoves: 0, fewestHints: 0, bestRank: 'LUCKY' })).toEqual([]);
  });

  it('adds the layout of each win, once', () => {
    const p = newProfile();
    // A run that has just been won (what recordWin is given), in the layout the seed picks.
    const finish = (seed: number | undefined) => {
      const s = startChapter(2, 0, seed);
      s.mode = 'won'; s.finishedAt = 5000;
      return s;
    };
    recordWin(p, finish(undefined)); // classic, no seed: layout A
    expect(p.chapters[2].layouts).toEqual(['A']);
    recordWin(p, finish(1)); // B
    recordWin(p, finish(2)); // C
    recordWin(p, finish(1)); // B again
    expect(p.chapters[2].layouts).toEqual(['A', 'B', 'C']);
    expect(p.chapters[2].plays).toBe(1);
  });

  it('gives an old finished record its A when the next layout is cleared', () => {
    const p = newProfile();
    p.chapters[2] = { plays: 3, done: true, bestTimeMs: 9000, bestMoves: 60, fewestHints: 1, bestRank: 'LOCKSMITH' };
    const s = startChapter(2, 0, 2);
    s.mode = 'won'; s.finishedAt = 4000;
    recordWin(p, s);
    expect(p.chapters[2].layouts).toEqual(['A', 'C']);
  });

  it('keeps them through a reload and a save code', () => {
    const p = newProfile();
    p.chapters[2] = { plays: 3, done: true, bestTimeMs: 9000, bestMoves: 60, fewestHints: 1, bestRank: 'LOCKSMITH', layouts: ['B', 'C'] };
    expect(layoutsCleared(fixProfile(JSON.parse(JSON.stringify(p))).chapters[2])).toEqual(['B', 'C']);
    expect(layoutsCleared(importCode(exportCode(p, null))?.p.chapters[2])).toEqual(['B', 'C']);
  });

  it('drops junk layouts from a damaged save', () => {
    const load = (layouts: unknown, done = true) =>
      layoutsCleared(fixProfile({ v: 1, chapters: { 2: { plays: 1, done, layouts } } } as never).chapters[2]);
    expect(load(['C', 'A', 'C', 'Z', 5, null])).toEqual(['A', 'C']);
    for (const bad of [undefined, null, 'B', {}, [], ['Z']]) expect(load(bad), String(bad)).toEqual(['A']);
    expect(load(['A', 'B'], false)).toEqual([]); // never cleared, so no layouts either
  });
});
