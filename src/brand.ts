// Every name the player sees, in one place. To rename the game or the
// made-up computer company, change it here and rebuild.
// See docs/RENAMING.md for the few things that live outside the code
// (app store IDs, app icons, native app names).

/** The game's name. It is also the DOS program you type to start it. */
const GAME = 'DOSCAPE';
/** The made-up computer company that built the PC, its BIOS and its DOS. */
const MAKER = 'Lock';
/** The hidden early-90s windowed desktop. */
const GUI = 'PANES';

export const BRAND = {
  game: GAME,
  version: '0.4',
  tagline: 'a text escape room',
  /** The strapline under the title: a twist on DOS's "Abort, Retry, Fail?". */
  slogan: 'Abort, Retry, Escape?',
  /** The DOS program name (8 letters or fewer, A-Z and 0-9). */
  exe: GAME,

  /** "Lock Systems": the company. */
  company: `${MAKER} Systems`,
  /** "Lock": the company's short name, for product names like "Lock Mouse Driver". */
  maker: MAKER,
  /** "LOCK": prefix for the company's product names (LOCK-DOS, LOCKBIOS...). */
  prefix: MAKER.toUpperCase(),
  pc: `${MAKER.toUpperCase()}-PC`,
  dos: `${MAKER.toUpperCase()}-DOS`,
  bios: `${MAKER.toUpperCase()}BIOS`,
  net: `${MAKER.toUpperCase()}NET`,

  /** The hidden desktop (8 letters or fewer: it is a DOS folder and program). */
  gui: GUI,

  // The real company (not part of the story): credits, copyright, store pages.
  /** Who publishes the game. */
  publisher: 'EVCV Studios',
  /** The legal owner, for copyright lines. */
  owner: 'EVCV Limited',
} as const;

/** Letter-spaced, for splash screens: "P A N E S". */
export const spaced = (s: string) => s.split('').join(' ');
