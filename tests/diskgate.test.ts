// Chapters 11 and later are on paid disks: a chapter can be started only if progress unlocks it AND
// the disk it is on is owned (bought, in the box set, or a LOCKNET membership). Pure functions of the
// profile, so no chapters are registered here.

import { describe, it, expect } from 'vitest';
import { newProfile, keepPurchases, type Profile } from '../src/profile';
import { grantProduct } from '../src/entitlements';
import { BOX, DISKS, MEMBERSHIPS } from '../src/store';
import { canPlay, diskNumberOf, diskOf, gateOf, ownsChapterDisk } from '../src/diskgate';
import { insertDiskPage } from '../src/ui/storePages';
import type { App } from '../src/ui/pages';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);

/** A player who has finished chapters 1 to `n`. */
function finished(n: number): Profile {
  const p = newProfile(NOW);
  for (let i = 1; i <= n; i++) p.chapters[i] = { plays: 1, done: true, bestTimeMs: 1000, bestMoves: 10, fewestHints: 0, bestRank: 'GHOST' };
  return p;
}
const product = (id: string) => DISKS.find((d) => d.id === id)!;
const monthly = MEMBERSHIPS.find((m) => m.id === 'locknet_monthly')!;

describe('diskOf: ten chapters to a disk', () => {
  it('chapters 1-10 are disk01, 11-20 disk02, 21-30 disk03', () => {
    expect(diskOf(1)).toBe('disk01');
    expect(diskOf(10)).toBe('disk01');
    expect(diskOf(11)).toBe('disk02');
    expect(diskOf(20)).toBe('disk02');
    expect(diskOf(21)).toBe('disk03');
    expect(diskOf(50)).toBe('disk05');
    expect(diskNumberOf(10)).toBe(1);
    expect(diskNumberOf(11)).toBe(2);
    expect(diskNumberOf(20)).toBe(2);
    expect(diskNumberOf(21)).toBe(3);
  });
  it('matches the ids in the store, and carries on past the last disk listed', () => {
    DISKS.forEach((d, i) => expect(diskOf(i * 10 + 1)).toBe(d.id));
    expect(diskOf(DISKS.length * 10 + 1)).toBe(`disk${String(DISKS.length + 1).padStart(2, '0')}`);
  });
});

describe('canPlay: progress and the disk', () => {
  it('the free disk needs only progress', () => {
    const p = newProfile(NOW);
    expect(canPlay(p, 1, NOW)).toBe(true);
    expect(canPlay(p, 2, NOW)).toBe(false);
    expect(canPlay(finished(9), 10, NOW)).toBe(true);
  });

  it('chapter 11 is refused without disk02, even though chapter 10 is finished', () => {
    const p = finished(10);
    expect(canPlay(p, 10, NOW)).toBe(true);
    expect(canPlay(p, 11, NOW)).toBe(false);
    expect(gateOf(p, 11, NOW)).toMatchObject({ unlocked: true, owned: false, disk: 2, ok: false });
    expect(ownsChapterDisk(p, 11, NOW)).toBe(false);
  });

  it('owning disk02 by purchase opens 11 (and 20), but not disk03, and progress still counts', () => {
    const p = finished(10);
    grantProduct(p, product('disk02'), NOW);
    expect(canPlay(p, 11, NOW)).toBe(true);
    expect(canPlay(p, 12, NOW)).toBe(false); // 11 is not finished
    const q = finished(19);
    grantProduct(q, product('disk02'), NOW);
    expect(canPlay(q, 20, NOW)).toBe(true);
    const r = finished(20);
    grantProduct(r, product('disk02'), NOW);
    expect(canPlay(r, 21, NOW)).toBe(false); // disk03 not owned
    expect(gateOf(r, 21, NOW)).toMatchObject({ unlocked: true, owned: false, disk: 3 });
  });

  it('owning disk02 does not help a player who has not finished chapter 10', () => {
    const p = finished(5);
    grantProduct(p, product('disk02'), NOW);
    expect(canPlay(p, 11, NOW)).toBe(false);
    expect(gateOf(p, 11, NOW)).toMatchObject({ unlocked: false, owned: true });
  });

  it('the box set opens the disks that are out, not one that is only "soon"', () => {
    const p = finished(20);
    grantProduct(p, BOX, NOW);
    expect(canPlay(p, 11, NOW)).toBe(true);
    expect(canPlay(p, 21, NOW)).toBe(false); // Disk 3 is not out yet
  });

  it('a LOCKNET member plays every disk that is out, and loses them when it runs out', () => {
    const p = finished(10);
    grantProduct(p, monthly, NOW);
    expect(canPlay(p, 11, NOW + DAY)).toBe(true);
    expect(canPlay(p, 11, NOW + 31 * DAY)).toBe(false);
    expect(ownsChapterDisk(p, 11, NOW + 31 * DAY)).toBe(false);
  });

  it('a membership does not open a disk that is only "soon"', () => {
    const p = finished(30);
    grantProduct(p, monthly, NOW);
    expect(canPlay(p, 20, NOW)).toBe(true);
    expect(canPlay(p, 21, NOW)).toBe(false); // Disk 3 is not out yet
    expect(canPlay(p, 31, NOW)).toBe(false);
  });
});

describe('continuing from a win or a save', () => {
  it('a player who finished chapter 10 and has no disk02 is sent to the insert-disk page, not to chapter 11', () => {
    const p = finished(10);
    const next = 11;
    const g = gateOf(p, next, NOW);
    expect(g.owned).toBe(false); // main.ts: beginChapter shows insertDiskPage instead of starting
    const page = insertDiskPage({} as App, g.disk, next);
    expect(page.body!(60)).toEqual(expect.arrayContaining(['Chapter 11 is on Disk 2.', 'Please insert DISK 2 in drive A:']));
    const labels = page.items().map((i) => i.label);
    expect(labels).toContain('Order DISK 2');
    expect(labels).toContain('Abort');
  });

  it('a save sitting in chapter 15 after a membership ran out gets the same page and nothing throws', () => {
    const p = finished(14);
    grantProduct(p, monthly, NOW);
    const later = NOW + 40 * DAY;
    expect(ownsChapterDisk(p, 15, NOW)).toBe(true);
    expect(ownsChapterDisk(p, 15, later)).toBe(false);
    const page = insertDiskPage({} as App, diskNumberOf(15), 15);
    expect(page.body!(60)[0]).toBe('Chapter 15 is on Disk 2.');
  });

  it('owning disk02 lets the win screen go on to chapter 11', () => {
    const p = finished(10);
    grantProduct(p, product('disk02'), NOW);
    expect(gateOf(p, 11, NOW).ok).toBe(true);
  });

  it('the end-of-disk page keeps its own wording', () => {
    expect(insertDiskPage({} as App, 2).body!(60)[0]).toBe('End of Disk 1.');
  });
});

describe('review fixes', () => {
  it('the end of Disk 2 does not sell Disk 3 while its chapters are not in the game', () => {
    const page = insertDiskPage({} as App, 3);
    expect(page.body!(60)).toEqual(['End of Disk 2.', '', 'DISK 3 is not out yet. More chapters are coming.']);
    expect(page.items().map((i) => i.label)).toEqual(['Abort']);
  });

  it('Retry starts the chapter once the disk has arrived, and only then', () => {
    const p = finished(10);
    const calls: string[] = [];
    const app = {
      profile: p, run: () => null,
      startChapter: (n: number) => calls.push(`start ${n}`), continueGame: () => calls.push('continue'),
      menu: { open: () => calls.push('message'), back: () => undefined },
    } as unknown as App;
    const retry = (again?: () => void) => insertDiskPage(app, 2, 11, again).items().find((i) => i.label === 'Retry')!.act!();
    const resume = () => calls.push('resume the refused run');
    retry(resume);
    expect(calls).toEqual(['message']);
    grantProduct(p, product('disk02'), Date.now());
    // It repeats exactly what was refused (resume a save, the weekly challenge...), never a fresh start over a saved run.
    retry(resume);
    expect(calls).toEqual(['message', 'resume the refused run']);
    // With nothing to repeat, it starts the chapter.
    retry();
    expect(calls).toEqual(['message', 'resume the refused run', 'start 11']);
  });

  it('a save code brings progress, never purchases', () => {
    const here = newProfile(NOW);
    grantProduct(here, product('disk02'), NOW);
    here.tokens.paid = 4;
    const imported = finished(12);
    imported.owned = ['disk02', 'disk03', 'boxset'];
    imported.member = { until: NOW + 999 * DAY } as Profile['member'];
    imported.tokens.paid = 500;
    const p = keepPurchases(imported, here);
    expect(p.chapters[12]?.done).toBe(true);
    expect(p.owned).toEqual(['disk02']);
    expect(p.member).toBeNull();
    expect(p.tokens.paid).toBe(4);
  });
});
