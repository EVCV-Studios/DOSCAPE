// The seals that ship with the game: every file in seals/, loaded like the mail (see mailbook.ts).
// The build checks each file (vite.config.ts), so a broken one stops the build instead of reaching a player.

import { loadSeals } from './sealcheck';

const files = import.meta.glob('/seals/*.yaml', { eager: true, import: 'default' }) as Record<string, unknown>;

export const SEALS = loadSeals(Object.values(files));
