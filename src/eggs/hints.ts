// Generic in-world lines for the screensaver, used when the daily mail has no line to offer.
// Each is 60 characters or fewer, and none gives a puzzle away (one is a helper cheat's code).

export const GENERIC_HINTS: readonly string[] = [
  'HAVE YOU TRIED ATDT?',
  'THE LINE IS QUIET AFTER MIDNIGHT.',
  'ONE MESSAGE A DAY. TYPE MAIL.',
  'READ EVERYTHING. LOOK EVERYWHERE.',
  'SOME DOORS ARE ON THIS MACHINE, TOO.',
  'THE DRIVE HAS MORE FOLDERS THAN IT SHOWS AT FIRST.',
  'NOBODY READS THE SMALL PRINT. READ THE SMALL PRINT.',
  'THE GAMES FOLDER IS NOT AS EMPTY AS IT WAS.',
  'BOSS COMING? PRESS F9. ON A PHONE, TAP THE BADGE.',
  'TRAINER STATUE: WHAT MOVES, STOPS.',
];

let next = 0;

/** The next line in the rotation, wrapping round. Each call moves on by one. */
export function nextGenericHint(): string {
  const line = GENERIC_HINTS[next % GENERIC_HINTS.length];
  next++;
  return line;
}
