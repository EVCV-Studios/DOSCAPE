// TRAINER.COM: cheat codes, typed at the DOS prompt. See docs/CHEATS-PLAN.md.
// Plain functions on the profile: what a cheat looks like on screen is up to src/main.ts.
//
// The rules: a released code is never removed or changed (tests/eggs/cheats.test.ts holds them all),
// a cheat never unlocks anything that is sold, and every code can be found inside the game, except
// one toy whose code is in the website's mainframe vault (site/src/mainframe.ts).

import type { Line, State } from '../engine/types';
import type { CheatState, Profile } from '../profile';

/** A toy only changes how things look or sound. A run played with a helper on does not count (see src/session.ts). */
export type CheatKind = 'toy' | 'helper';

export interface Cheat {
  /** Kept in saves: never rename one. */
  id: string;
  code: string;
  name: string;
  kind: CheatKind;
  /** Printed when it is switched on. */
  says: string;
}

export const CHEATS: readonly Cheat[] = [
  // Found in C:\GAMES\TRAINER.TXT
  { id: 'flip', code: 'PANCAKE', name: 'UPSIDE DOWN', kind: 'toy', says: 'Mind your head. Menus and puzzles stay the right way up.' },
  // Found on the KEYHOLE board, AFTER HOURS
  { id: 'melt', code: 'GORGONZOLA', name: 'MELTING TEXT', kind: 'toy', says: 'Old words go soft. It is warm in this case.' },
  // Found in the PANES About box
  { id: 'rude', code: 'MOODSWING', name: 'RUDE NARRATOR', kind: 'toy', says: 'The narrator has opinions now. They are all about you.' },
  // Found in BIOS SETUP, behind the supervisor password
  { id: 'kazoo', code: 'KAZOO', name: 'SILLY BOOT', kind: 'toy', says: 'Listen next time you switch this PC on.' },
  // Found in C:\MAGS\FLOPPY37.TXT, the one tip in the magazine that works
  { id: 'cga', code: 'CANDYFLOSS', name: 'FOUR COLOURS', kind: 'toy', says: 'Cyan, magenta, white and black. Your eyes will adjust.' },
  // Found in BADGER'S CASTLE (C:\BADGER), on the slip that falls out once the code wheel question is answered
  { id: 'inv', code: 'BRAMBLE', name: 'REVERSE VIDEO', kind: 'toy', says: 'Dark on light, like the manual. Same game, other way round.' },
  // Found in C:\SOUND\VEGPATCH.BLP: the lead's note names in BLIPTRAK (src/eggs/tracker.ts)
  // Found on the website: the vault of the LOCKNET mainframe at /mainframe (site/src/mainframe.ts)
  { id: 'bar', code: 'WALRUS', name: 'GREENBAR PAPER', kind: 'toy', says: 'Every screen comes out on striped computer paper.' },
  { id: 'keys', code: 'CABBAGE', name: 'PIANO KEYS', kind: 'toy', says: 'Every key plays a note. A to G play their own.' },
  // Helpers: the run they are on for does not count (src/session.ts), and none of them opens anything sold.
  // Found in THE MERIDIAN's Room 4 ending, on the line above yours in the register (src/eggs/door.ts)
  { id: 'skip', code: 'SERVICELIFT', name: 'CHAPTER SKIP', kind: 'helper', says: 'Any chapter on a disk you own, from the CHAPTERS menu. Nothing unlocks for good.' },
  // Found on the Patience of the Ghost win screen: the ghost whispers it (src/ui/eggs/patience.ts)
  { id: 'see', code: 'CARROTS', name: 'NIGHT VISION', kind: 'helper', says: 'Dark places are lit. No match needed.' },
  // Found among the screensaver's lines (src/eggs/hints.ts)
  { id: 'freeze', code: 'STATUE', name: 'FROZEN PATROL', kind: 'helper', says: 'Searchlights and guards stay where they point.' },
];

/**
 * Playground rumours: codes printed in the magazine (C:\MAGS\FLOPPY37.TXT) that were never real.
 * Each gets its own answer, but nothing is found or switched. `now` is for the one that only "works" on a Tuesday.
 */
export const RUMOURS: Readonly<Record<string, (now: Date) => string>> = {
  BIGHEADS: () => 'Every head stays the size it was. Sorry, Wayne.',
  JETPACK: () => 'You rise an inch, then the batteries run out.',
  GOLDFISH: (now) => (now.getDay() === 2 ? 'It is Tuesday. Still no fish.' : 'Try again on a Tuesday.'),
  TAKEMEHOME: () => 'Nice try. The only way out is through.',
};

export const byId = (id: string) => CHEATS.find((c) => c.id === id);
const clean = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The cheats found that this version of the game knows, in the order they were found. */
export const foundCheats = (p: Profile): Cheat[] => p.cheats.found.map(byId).filter((c): c is Cheat => !!c);
export const isOn = (p: Profile, id: string) => p.cheats.on.includes(id);
export const helperOn = (p: Profile) => p.cheats.on.some((id) => byId(id)?.kind === 'helper');

/**
 * Call before every turn of a story run. With a helper on, the run is marked for good: switching the
 * helper off again does not clear it.
 */
export function markHelped(p: Profile, run: State) {
  if (helperOn(p)) run.helped = true;
}

const line = (text: string, kind: Line['kind'] = 'text'): Line => ({ text, kind });

function flip(c: CheatState, id: string): boolean {
  const on = !c.on.includes(id);
  c.on = on ? [...c.on, id] : c.on.filter((x) => x !== id);
  return on;
}

function list(p: Profile): Line[] {
  const found = foundCheats(p);
  return [
    line('TRAINER 1.0', 'sys'),
    line('cracked by THE BISCUIT CARTEL', 'sys'),
    line(''),
    ...(found.length
      ? found.map((c, i) => line(`${String(i + 1).padStart(3)}  ${c.name.padEnd(16)}${isOn(p, c.id) ? 'ON' : 'off'}`))
      : [line('No cheats found yet. Read TRAINER.TXT.')]),
    line(''),
    line(`Cheats found: ${found.length} of ${CHEATS.length}`),
    line('TRAINER <code>    Try a code', 'dim'),
    ...(found.length ? [line('TRAINER <number>  Switch one on or off', 'dim'), line('TRAINER OFF       Switch them all off', 'dim')] : []),
  ];
}

export interface TrainerResult {
  lines: Line[];
  /** The profile changed: save it, and show the cheats as they are now. */
  changed?: boolean;
  /** The cheat that was just switched on. */
  on?: string;
}

/** Is this line for TRAINER.COM? Null if not. It runs from any folder. A switched cheat is changed in the profile. */
export function trainerStep(p: Profile, input: string, now = new Date()): TrainerResult | null {
  const m = input.trim().match(/^(?:C:)?\\?(?:GAMES\\)?TRAINER(?:\.COM)?(?:\s+(.*))?$/i);
  if (!m) return null;
  const typed = clean(m[1] ?? '');
  if (!typed) return { lines: list(p) };
  const found = foundCheats(p);
  if (typed === 'OFF') {
    const any = p.cheats.on.length > 0;
    p.cheats.on = [];
    return { lines: [line(any ? 'All cheats off. Back to normal, whatever that is.' : 'Nothing was on.')], changed: any };
  }
  const number = /^\d+$/.test(typed);
  const cheat = number ? found[Number(typed) - 1] : CHEATS.find((c) => c.code === typed);
  if (!cheat && RUMOURS[typed]) return { lines: [line(RUMOURS[typed](now))] };
  if (!cheat) return { lines: [line(number ? 'No cheat has that number.' : 'That code does nothing. Who told you that?')] };
  const fresh = !p.cheats.found.includes(cheat.id);
  if (fresh) p.cheats.found = [...p.cheats.found, cheat.id];
  const on = flip(p.cheats, cheat.id);
  return {
    changed: true,
    ...(on ? { on: cheat.id } : {}),
    lines: [
      ...(fresh ? [line(`*** CHEAT FOUND: ${foundCheats(p).length} of ${CHEATS.length} ***`, 'title')] : []),
      line(`${cheat.name}: ${on ? 'ON' : 'off'}`, 'sys'),
      ...(on ? [line(cheat.says)] : []),
      ...(on && cheat.kind === 'helper' ? [line('Games played with this on do not count.', 'dim')] : []),
      ...(fresh ? [line(`Switch it with TRAINER ${foundCheats(p).length}`, 'dim')] : []),
    ],
  };
}
