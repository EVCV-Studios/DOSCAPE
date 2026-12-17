// The website's hidden layer: a slightly broken DOS system with ten "lost
// clusters" to find. Some are found at the prompt (DIR /A, CHKDSK, MEM /C,
// FORMAT...), some by poking the home page (the padlock, the monitor's power
// button, an old cheat code). Found ones are remembered for the site only.
//
// Rules: nothing here may give away a puzzle in the game (no answers, no codes,
// no route to anything the game hides). Lore and jokes only, all made up. The one
// exception is the mainframe (mainframe.ts), whose vault holds a toy's code, and whose
// number GEMS.LOG prints once all ten are recovered.

import { MAINFRAME_NUMBER } from './mainframe';

export type GemId = 'secret' | 'chk0' | 'chk1' | 'chk2' | 'ghost' | 'xyzzy' | 'format' | 'padlock' | 'fuse' | 'konami';

export interface Gem {
  id: GemId;
  /** As a DOS file name, for GEMS.LOG. */
  file: string;
  title: string;
  /** What it says once found. */
  text: string[];
  /** A nudge shown in GEMS.LOG for ones not found yet. Never the answer. */
  clue: string;
}

export const GEMS: Gem[] = [
  {
    id: 'secret',
    file: 'SECRET.TXT',
    title: 'A note for snoopers',
    text: [
      'If you are reading this, you looked for hidden files.',
      'Good. That is the whole game, really: the thing you need',
      'is never the first thing you see. Keep looking.',
      '                                  - the night shift',
    ],
    clue: 'Some files on this disk are hidden from a plain DIR.',
  },
  {
    id: 'chk0',
    file: 'FILE0000.CHK',
    title: 'Lost chain 1 of 3',
    text: [
      'MEMO  LOCK SYSTEMS  QUALITY CONTROL  14 JUN 1993',
      'RE: UNIT 7 (LOCK-PC 386SX)',
      'Unit 7 passed every test and then refused to shut down.',
      'The power switch works. The screen just comes back on.',
      '...[sector unreadable]...',
    ],
    clue: 'The BIOS warned about lost clusters. DOS had a tool for that.',
  },
  {
    id: 'chk1',
    file: 'FILE0001.CHK',
    title: 'Lost chain 2 of 3',
    text: [
      '...[sector unreadable]...',
      'Engineering say the BIOS is fine. Engineering also say',
      'the clock on Unit 7 was showing a time that had not',
      'happened yet. It was right, about ten minutes later.',
    ],
    clue: 'Recovered chains turn into files. Read them all.',
  },
  {
    id: 'chk2',
    file: 'FILE0002.CHK',
    title: 'Lost chain 3 of 3',
    text: [
      'Recommendation: box Unit 7 up and send it to storage.',
      'Do not label the box. Do not plug it in to check.',
      'Whoever finds this: if it asks you a question, answer it.',
      '...[end of chain]',
    ],
    clue: 'Recovered chains turn into files. Read them all.',
  },
  {
    id: 'ghost',
    file: 'GHOST.COM',
    title: 'Something resident',
    text: [
      'GHOST.COM is a memory-resident program. Nobody loaded it.',
      'It does one thing: when the last person leaves the',
      'building, it types HELLO? at the prompt and waits.',
      'It has been waiting since 1993. You can say hello back.',
    ],
    clue: 'Ask DOS what is sitting in memory, in detail.',
  },
  {
    id: 'xyzzy',
    file: 'XYZZY.BAT',
    title: 'A hollow voice',
    text: [
      'A hollow voice says "Wrong game."',
      'The old magic words are a nod to the text adventures',
      'that came before this one. They do nothing here. Twice.',
    ],
    clue: 'An old magic word. Say it more than once.',
  },
  {
    id: 'format',
    file: 'FORMAT.LOG',
    title: 'Abort, Retry, Escape?',
    text: [
      'You tried to format your way out. Bold.',
      'The real DOS asked "Abort, Retry, Fail?" when a disk',
      'went wrong, and this game is named after the answer',
      'it should have offered.',
    ],
    clue: 'Do the one thing nobody should ever type. Then say yes.',
  },
  {
    id: 'padlock',
    file: 'PADLOCK.SYS',
    title: 'It is locked',
    text: [
      'You rattled the padlock. It is locked. Obviously.',
      'The logo was drawn on a 12-pixel grid, one pixel at a',
      'time, to look right at 16 colours and 640 by 480.',
    ],
    clue: 'The logo on the home page has a lock on it. Locks rattle.',
  },
  {
    id: 'fuse',
    file: 'FUSE.ERR',
    title: 'You blew the fuse',
    text: [
      'Switching a 1993 monitor on and off like that is how',
      'you blow a fuse. Please do not do this to real ones:',
      'they hold their charge for days after unplugging.',
    ],
    clue: 'The monitor on the home page does not like being toyed with.',
  },
  {
    id: 'konami',
    file: 'UPUPDOWN.DAT',
    title: 'Cheat code detected',
    text: [
      'An old cheat code, on a computer that was never a games',
      'console. The screen did not know what to do with it.',
      'The game has cheats now. None of them is this one.',
    ],
    clue: 'A famous cheat code, typed on the home page.',
  },
];

export const gemById = (id: GemId) => GEMS.find((g) => g.id === id)!;

const KEY = 'doscape.site.gems';

export function foundGems(): GemId[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is GemId => GEMS.some((g) => g.id === x)) : [];
  } catch {
    return [];
  }
}

export interface GemEvent {
  id: GemId | null;
  /** Found at the prompt, which prints the text itself (so no notice). */
  atPrompt?: boolean;
}

/** Mark a gem found. Returns true the first time. Announced to the counter and the notice. */
export function findGem(id: GemId, atPrompt = false): boolean {
  const have = foundGems();
  if (have.includes(id)) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify([...have, id]));
  } catch {
    /* storage blocked: it counts for this visit */
  }
  window.dispatchEvent(new CustomEvent<GemEvent>('gem', { detail: { id, atPrompt } }));
  return true;
}

/** Forget them all, for a fresh hunt (DEL GEMS.LOG at the prompt). */
export function resetGems(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to do */
  }
  window.dispatchEvent(new CustomEvent<GemEvent>('gem', { detail: { id: null } }));
}

/** The text of GEMS.LOG. */
export function gemsLog(found: GemId[]): string[] {
  return [
    `LOST CLUSTERS RECOVERED: ${found.length} OF ${GEMS.length}`,
    '',
    ...GEMS.map((g) => (found.includes(g.id) ? `[■] ${g.file.padEnd(13)}${g.title}` : `[ ] ${'?'.repeat(8).padEnd(13)}${g.clue}`)),
    ...(found.length === GEMS.length ? ['', 'All recovered. Unit 7 thanks you. Now go and play the game.', `Unit 7 prints one more line: LOCKNET NIGHT LINE ${MAINFRAME_NUMBER}`] : []),
  ];
}
