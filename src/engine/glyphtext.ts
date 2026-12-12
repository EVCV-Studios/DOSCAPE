// The few words the glyph feature shows, in one place (see docs/CHAPTER-FORMAT.md, "Glyphs and seals").
// Kept tiny and import-free so the interpreter, the DOS drive and the screen can all use it.

/** The DOS folder on drive C: that holds the sealed files and the glyph log. */
export const SEALED_DIR = 'SEALED';

/** The line printed the first time a run finds its chapter's glyph. */
export const glyphAwardLine = (mark: string, letter: string): string => `GLYPH FOUND: ${mark} = ${letter}   (see C:\\${SEALED_DIR})`;

/** The dim line under a win screen when the chapter has a glyph the player has never found. */
export const GLYPH_MISSED_LINE = 'Something in this chapter was marked. You did not find it.';
