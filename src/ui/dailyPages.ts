// Menu pages for the DAILY DISK and for choosing how to start a chapter (a random layout, or
// CLASSIC). Kept apart from pages.ts so that file only needs a few lines to link to them.

import type { Page, Item } from './menu';
import type { App } from './pages';
import { CHAPTER_META, layoutsOf } from '../engine/chapters';
import { layoutsCleared } from '../profile';
import { barOf, clock, dailyKind, dateOfDay, KIND_NAMES, streakLine, todayNumber } from '../daily';
import { MAX_FREEZES } from '../streak';
import { hasDailyArchive } from '../entitlements';
import { membershipPage } from './storePages';

/** How many past days the archive lists, newest first. */
export const ARCHIVE_DAYS = 30;

const back = (app: App): Item => ({ label: 'Back', act: () => app.menu.back(), info: () => 'Return to the previous menu.' });

/** "LAYOUTS SEEN 2/3" for a chapter, or '' if it has only one layout. */
export function layoutsSeen(app: App, n: number): string {
  const count = layoutsOf(n).length;
  if (count < 2) return '';
  return `LAYOUTS SEEN ${layoutsCleared(app.profile.chapters[n]).length}/${count}`;
}

/**
 * Start chapter `n`. A chapter with more than one layout first asks how: a random one (the
 * default, so the first item) or CLASSIC, layout A, for speedrunners. Others just start.
 */
export function chooseRun(app: App, n: number): void {
  if (layoutsOf(n).length < 2) { app.startChapter(n); return; }
  app.menu.open(runModePage(app, n));
}

export function runModePage(app: App, n: number): Page {
  const title = CHAPTER_META.find((c) => c.n === n)?.title ?? '';
  return {
    title: `CHAPTER ${n}`,
    body: () => [
      title,
      '',
      'RANDOM LAYOUT: where things are hidden, the codes and the puzzles are shuffled, so a replay is a new game.',
      'CLASSIC: layout A, the chapter as it was first written. Best for speedruns.',
      '',
      layoutsSeen(app, n),
    ],
    items: () => [
      { label: 'Random layout', act: () => app.startChapter(n), info: () => 'A layout picked at random.' },
      { label: 'CLASSIC (layout A)', act: () => app.startChapter(n, true), info: () => 'The original layout, the same every time.' },
      back(app),
    ],
  };
}

export function dailyPage(app: App): Page {
  const today = () => todayNumber(Date.now());
  const solved = () => app.profile.daily?.day === today();
  return {
    title: 'DAILY DISK',
    body: () => {
      const p = app.profile, d = today(), r = p.daily;
      return [
        `DAILY DISK #${d}  ${KIND_NAMES[dailyKind(d)]}`,
        `${dateOfDay(d)} (UTC)`,
        '',
        'One short puzzle a day, the same for every player in the world. Free.',
        '',
        r && r.day === d ? `TODAY: SOLVED  ${barOf(r.blocks)}  hints:${r.hints}  ${clock(r.timeMs)}` : 'TODAY: NOT SOLVED YET',
        streakLine(p, Date.now()),
        `BEST STREAK: ${p.streak.best}   STREAK FREEZES: ${p.streak.freezes} of ${MAX_FREEZES}`,
        '',
        'Your first finish each day counts. Opening the day\'s new mail keeps your streak going too. Keep it 7 days in a row to earn a streak freeze: it covers one missed day for you. A new puzzle arrives at midnight UTC.',
      ];
    },
    items: () => [
      {
        label: solved() ? 'Replay (not counted)' : "Play today's puzzle",
        act: () => app.startDaily(),
        info: () => (solved() ? 'You can play it again, but only your first finish counts.' : 'Start today\'s puzzle.'),
      },
      {
        label: 'Daily archive',
        value: () => (hasDailyArchive(app.profile) ? '' : 'LOCKNET'),
        info: () => (hasDailyArchive(app.profile)
          ? `Play any of the last ${ARCHIVE_DAYS} days. Practice only: they don't change your streak.`
          : 'Every past Daily disk, for LOCKNET members.'),
        act: () => app.menu.open(hasDailyArchive(app.profile) ? archivePage(app) : membershipPage(app)),
      },
      back(app),
    ],
  };
}

/** Past daily disks, newest first (LOCKNET members). They are practice: the streak is not touched. */
export function archivePage(app: App): Page {
  return {
    title: 'DAILY ARCHIVE',
    body: () => ['Past puzzles, newest first. Practice only: no score, no streak.'],
    items: () => {
      const today = todayNumber(Date.now());
      const days: Item[] = [];
      for (let d = today - 1; d >= Math.max(1, today - ARCHIVE_DAYS); d--) {
        days.push({ label: `#${d}  ${dateOfDay(d)}`, value: () => KIND_NAMES[dailyKind(d)], info: () => `Play Daily disk #${d}.`, act: () => app.startDaily(d) });
      }
      if (!days.length) days.push({ label: 'No past days yet', disabled: () => true, act: () => {} });
      return [...days, back(app)];
    },
  };
}
