// Which chapters a player may start: the chapter must be unlocked by progress (the one before it
// is finished) AND its disk must be owned (bought, in the box set, or a LOCKNET membership).
// Pure functions of the profile and the time, so every way into a chapter (the chapter menu, the
// win screen's ENTER, Continue, the weekly challenge) asks the same question. Not in the engine:
// the engine knows nothing of profiles or the store. Chapters are 10 to a disk, as in store.ts.

import { isUnlocked, type Profile } from './profile';
import { ownsDisk } from './entitlements';
import { DISKS } from './store';

/** Chapters on each disk (disk 1 is chapters 1-10, disk 2 is 11-20, ...). */
export const CHAPTERS_PER_DISK = 10;

/** Which disk a chapter is on, counting from 1. */
export const diskNumberOf = (chapter: number): number => Math.max(1, Math.ceil(chapter / CHAPTERS_PER_DISK));

/** The product id of the disk a chapter is on: 'disk01' for 1-10, 'disk02' for 11-20, ... */
export const diskOf = (chapter: number): string => {
  const n = diskNumberOf(chapter);
  return DISKS[n - 1]?.id ?? `disk${String(n).padStart(2, '0')}`;
};

export interface Gate {
  /** The previous chapter is finished (or this is chapter 1). */
  unlocked: boolean;
  /** The disk the chapter is on is owned. */
  owned: boolean;
  /** That disk's number (2 for chapters 11-20). */
  disk: number;
  /** Both: the chapter may be started. */
  ok: boolean;
}

export function gateOf(p: Profile, chapter: number, now = Date.now()): Gate {
  const unlocked = isUnlocked(p, chapter);
  const owned = ownsDisk(p, diskOf(chapter), now);
  return { unlocked, owned, disk: diskNumberOf(chapter), ok: unlocked && owned };
}

/** May this player start chapter `chapter`? */
export const canPlay = (p: Profile, chapter: number, now = Date.now()): boolean => gateOf(p, chapter, now).ok;

/** Is the disk this chapter is on in the player's collection? (A save sitting in a chapter whose disk has lapsed fails this.) */
export const ownsChapterDisk = (p: Profile, chapter: number, now = Date.now()): boolean => ownsDisk(p, diskOf(chapter), now);
