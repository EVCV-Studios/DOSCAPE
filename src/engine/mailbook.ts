// The mail that ships with the game: every file in mail/, merged into one Book.
// Like chapters, the files are checked by the build (vite.config.ts), so a bad
// one stops the build instead of reaching a player.

import { loadBook } from './mail';

const files = import.meta.glob('/mail/*.yaml', { eager: true, import: 'default' }) as Record<string, unknown>;

export const BOOK = loadBook(Object.values(files));
