// The bulletin board: a dial-up BBS you reach from the DOS prompt with
// ATDT <number>. Pure: no screen, no clock, no sound. Two parts:
//   1. the modem (atStep): AT commands, dialling, BUSY / NO CARRIER. It also reaches the shop.
//   2. the board (bbsStart / bbsStep): a text-mode menu, run one line at a time
// so both can sit inside the DOS prompt loop. See docs/EASTER-EGGS.md.

import { BRAND as B } from '../brand';
import type { Line } from '../engine/types';
import { BBS_NUMBER, SHOP_NUMBER } from '../engine/mail';
import { DOOR_NAME, TURNS_PER_NIGHT, doorEnter, doorPrompt, doorStep, newDoor, type DoorState } from './door';

// The board's number lives in src/engine/mail.ts (day 5's mail gives it), so the mail and the
// board can never disagree. Re-exported here for the modem and its tests.
export { BBS_NUMBER };
/** The number with only digits, which is what the modem compares. */
export const BBS_DIGITS = BBS_NUMBER.replace(/\D/g, '');
const SHOP_DIGITS = SHOP_NUMBER.replace(/\D/g, '');
export const BBS_NAME = 'THE KEYHOLE';
export const BBS_SYSOP = 'TUMBLER';
export const BAUD = 2400;

const out = (text: string, kind: Line['kind'] = 'text'): Line => ({ text, kind });
const blank = out('');

// ── The modem ────────────────────────────────────────────────────────────

/** A line with the pause before it, in ms, for a paced connect sequence. */
export interface TimedLine { text: string; ms: number; kind?: Line['kind'] }

export interface AtResult {
  /** Everything printed at once (modem replies). Empty when `seq` is used. */
  lines: Line[];
  /** Who answered: print `seq` line by line, then call bbsStart() for the board, or open Mail order for the shop. */
  connect?: 'bbs' | 'shop';
  /** A paced sequence (dialling, rings, CONNECT). Always set when `connect` is. */
  seq?: TimedLine[];
  /** Which sound the caller may play: dial tones, handshake, busy tone. */
  sound?: 'dial-connect' | 'dial-busy' | 'dial-fail';
}

/** Digits only: the player may type spaces, dashes or dots. */
export function cleanNumber(raw: string): string {
  return raw.replace(/[^0-9]/g, '');
}

/** Decoy numbers: they answer, but it is not the board. Pure flavour. */
const DECOYS: Record<string, string[]> = {
  '5550100': ['A tired voice answers: "Wrong number. Again."'],
  '5550123': ['A fax tone, very far away.'],
};

/** BUSY or NO CARRIER, always the same for the same number. */
export function wrongNumberReply(digits: string): 'BUSY' | 'NO CARRIER' {
  let h = 0;
  for (const c of digits) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 3 === 0 ? 'BUSY' : 'NO CARRIER';
}

const dashed = (d: string) => (d.length === 7 ? `${d.slice(0, 3)}-${d.slice(3)}` : d);

/**
 * Is this an AT command, and what does the modem answer? Returns null when the
 * input is not for the modem (so the DOS shell handles it). Accepts ATDT,
 * ATDP and ATD, any case, with or without spaces and dashes in the number.
 */
export function atStep(input: string): AtResult | null {
  const raw = input.trim();
  const up = raw.toUpperCase();
  if (!/^AT([DZHIE]|$)/.test(up)) return null; // ATTRIB and friends go to DOS
  if (up === 'AT' || up === 'ATZ' || up === 'ATE1' || up === 'ATE0' || /^ATH0?$/.test(up)) {
    return { lines: [out('OK')] };
  }
  if (up === 'ATI' || up === 'ATI0') {
    return { lines: [out(`${B.maker.toUpperCase()}-MODEM ${BAUD}`), out('OK')] };
  }
  // Only a number may follow ATD, ATDT or ATDP: digits, spaces, dots, dashes, brackets.
  // "ATDT 555-0193 anything" is an ERROR, not a call.
  const m = up.match(/^ATD[TP]?\s*([0-9 .\-()]*)$/);
  if (!m) return up.startsWith('ATD') ? { lines: [out('ERROR')] } : null; // "ATTRIB" and friends: let DOS say "Bad command or file name"
  const digits = cleanNumber(m[1]);
  if (!digits) return { lines: [out('ERROR')] };
  const shown = dashed(digits);
  const dialling: TimedLine[] = [
    { text: `DIALING ${shown}...`, ms: 400 },
  ];
  const connect = digits === BBS_DIGITS ? 'bbs' : digits === SHOP_DIGITS ? 'shop' : undefined;
  if (connect) {
    return {
      lines: [],
      connect,
      sound: 'dial-connect',
      seq: [
        ...dialling,
        { text: 'RING', ms: 1400 },
        { text: 'RING', ms: 1600 },
        { text: '', ms: 1200 },
        { text: `CONNECT ${BAUD}`, ms: 1800, kind: 'sys' },
        { text: '', ms: 300 },
        ...(connect === 'shop' ? [
          { text: `${B.company.toUpperCase()} MAIL ORDER`, ms: 300, kind: 'title' as const },
          { text: 'An operator is fetching the catalog...', ms: 400 },
          { text: '', ms: 900 },
        ] : []),
      ],
    };
  }
  const decoy = DECOYS[digits];
  if (decoy) {
    return {
      lines: [out(`DIALING ${shown}...`), ...decoy.map((t) => out(t, 'dim')), out('NO CARRIER')],
      sound: 'dial-fail',
    };
  }
  const reply = wrongNumberReply(digits);
  return { lines: [out(`DIALING ${shown}...`), out(reply)], sound: reply === 'BUSY' ? 'dial-busy' : 'dial-fail' };
}

// ── The board's content ──────────────────────────────────────────────────

export interface Post { from: string; to: string; date: string; subject: string; body: string[] }
export interface Board { id: string; name: string; blurb: string; posts: Post[] }
export interface Bulletin { title: string; body: string[] }
export interface Caller { handle: string; node: number; where: string; idle: string }

export const BOARDS: Board[] = [
  {
    id: 'gen', name: 'GENERAL', blurb: 'Hello. Be dry.',
    posts: [
      {
        from: BBS_SYSOP, to: 'ALL', date: '10-02-93', subject: 'READ THIS FIRST',
        body: [
          `This is ${BBS_NAME}. One phone line. One rule.`,
          '',
          'Do not call in the daytime. The line is shared with',
          'something else, and it does not like to be interrupted.',
          '',
          'If you are reading this, you read your mail. Most',
          'people do not. I only give the number to people who',
          'do. Welcome. Sit anywhere.',
          '',
          `                                  -- ${BBS_SYSOP}, sysop`,
        ],
      },
      {
        from: 'MOTHBALL', to: 'ALL', date: '10-09-93', subject: 'clock runs slow after midnight',
        body: [
          'Does anyone else\'s clock run slow after midnight?',
          'Mine lost eleven minutes last night. I did not ask',
          'it to. Nobody has been in the room.',
          '',
          'Nobody that I could see.',
        ],
      },
      {
        from: 'ROOM4', to: 'ALL', date: '10-14-93', subject: 'matchbook',
        body: [
          'Found a matchbook somewhere I should not have been.',
          'Hotel Meridian, Room 4. Most of the matches gone.',
          '',
          'Anyone know who stays there?',
        ],
      },
      {
        from: BBS_SYSOP, to: 'ROOM4', date: '10-14-93', subject: 'Re: matchbook',
        body: [
          'Nobody stays at the Meridian.',
          'People check in. It is different.',
          '',
          'Keep the matchbook. Count what is left.',
        ],
      },
      {
        from: 'LANTERN', to: 'ALL', date: '10-21-93', subject: 'the light in the yard',
        body: [
          'To whoever keeps leaving the big light on out there:',
          'stop.',
          '',
          'Or do not. It sweeps the same path every time, and',
          'I have started counting how long it takes. I count',
          'better in the dark anyway.',
        ],
      },
    ],
  },
  {
    id: 'tech', name: 'TECH SUPPORT', blurb: 'Machines. Latches. Little things.',
    posts: [
      {
        from: 'MOTHBALL', to: 'ALL', date: '10-05-93', subject: 'fuse boxes',
        body: [
          'A wire that is cut is a wire that is wrong.',
          'Most of them are only turned.',
          '',
          'Before you blame the power, check which way it points.',
        ],
      },
      {
        from: 'LANTERN', to: 'ALL', date: '10-12-93', subject: 'wall safes',
        body: [
          'People try birthdays. Wardens are not sentimental.',
          '',
          'Nobody picks a number they cannot see from their own',
          'chair. Sit in it. Look around the room the way they do.',
        ],
      },
      {
        from: 'ROOM4', to: 'ALL', date: '10-19-93', subject: 'the computer asks questions',
        body: [
          'Ours asked me three things and wanted one answer back.',
          'It was polite about it. That is what worried me.',
          '',
          'It already knew the answers. It wanted to see if I did.',
        ],
      },
      {
        from: BBS_SYSOP, to: 'ALL', date: '10-26-93', subject: 'about the baud rate',
        body: [
          `${BAUD} is plenty. Anything faster is showing off.`,
          '',
          'Also: stop asking whether the board is on LOCKNET.',
          `It is not. It is on a telephone line, like ${B.company}`,
          'never intended.',
        ],
      },
    ],
  },
  {
    id: 'after', name: 'AFTER HOURS', blurb: 'Late. Quiet. Not for everyone.',
    posts: [
      {
        from: 'MOTHBALL', to: 'ALL', date: '10-30-93', subject: 'the 11 o\'clock call',
        body: [
          'Every night at eleven there is a click on the line,',
          'then nothing, then a click. Somebody picks up and puts',
          'down.',
          '',
          'It is not me. I checked. I was standing next to it.',
        ],
      },
      {
        from: 'LANTERN', to: 'TUMBLER', date: '11-01-93', subject: 'are you still on?',
        body: [
          'You have been logged in for nine days.',
          'Do you ever go home?',
        ],
      },
      {
        from: BBS_SYSOP, to: 'LANTERN', date: '11-01-93', subject: 'Re: are you still on?',
        body: [
          'I am home.',
          '',
          'Do not stay on too long yourself. Log off properly.',
          'Type G. It matters that you say goodbye.',
        ],
      },
      {
        from: BBS_SYSOP, to: 'ALL', date: '11-02-93', subject: 'new door: THE MERIDIAN',
        body: [
          'There is a door game now. D from the main menu.',
          'You are a porter. You climb. Ten turns a night.',
          '',
          'Manners, since NIGHTJAR keeps asking: if a guest has',
          'seen you, bow. If they have not, do not wake them.',
          'Slip past. Nobody likes a porter who bows at a back.',
        ],
      },
      {
        from: 'ROOM4', to: 'ALL', date: '11-03-93', subject: 'trainer codes',
        body: [
          'My cousin says there is a trainer code that gives you',
          'every key in the building. My cousin lies.',
          '',
          'This one is real, I tried it: TRAINER GORGONZOLA',
          'Do not read anything important until it wears off.',
        ],
      },
    ],
  },
];

export const BULLETINS: Bulletin[] = [
  {
    title: 'RULES OF THE BOARD',
    body: [
      '1. Dry wit is fine. Cruelty is not.',
      '2. No real names. Handles only.',
      '3. If you find something, say where, not how.',
      '4. If something finds you, say nothing and log off.',
    ],
  },
  {
    title: 'NODE 2 IS DOWN',
    body: [
      'Node 2 has been down since the storm. If you hear',
      'someone picking up the line on node 2, it is not',
      'node 2. Let it ring.',
    ],
  },
  {
    title: 'WANTED: DISK 2',
    body: [
      'Several callers keep asking about "Disk 2".',
      `${B.company} says it is not out yet. I believe them.`,
      'I also believe it exists. Both can be true.',
      '',
      'If you have a copy, do not upload it. Just tell me',
      'where you keep it.',
    ],
  },
];

export const CALLERS: Caller[] = [
  { handle: BBS_SYSOP, node: 1, where: 'SYSOP CONSOLE', idle: '0 min' },
  { handle: 'MOTHBALL', node: 2, where: 'READING (TECH SUPPORT)', idle: '3 min' },
  { handle: 'ROOM4', node: 4, where: 'READING (GENERAL)', idle: '41 min' },
];

// ── The board, one line at a time ────────────────────────────────────────

export type Screen = 'main' | 'boards' | 'board' | 'post' | 'bulletins' | 'bulletin' | 'who' | 'doors' | 'door';

export interface BbsState {
  screen: Screen;
  board: number;
  post: number;
  handle: string;
}

export interface BbsResult {
  lines: Line[];
  state: BbsState;
  /** The call is over: put the DOS prompt back. */
  hangup?: boolean;
  /** The door game's new state, to save. */
  door?: DoorState;
}

/** What the door game needs from outside: its saved state and the time. */
export interface DoorCtx { door: DoorState; now: number }

const RULE = out('-'.repeat(60), 'dim');

export function bbsPrompt(s: BbsState, door?: DoorState): string {
  switch (s.screen) {
    case 'main': return 'MAIN (M,B,D,W,G,?) > ';
    case 'doors': return 'DOORS (number, Q) > ';
    case 'door': return doorPrompt(door ?? newDoor());
    case 'boards': return 'BOARDS (number, Q) > ';
    case 'board': return `${BOARDS[s.board].id.toUpperCase()} (number, Q) > `;
    case 'post': return 'READ (N,P,Q) > ';
    case 'bulletins': return 'BULLETINS (number, Q) > ';
    case 'bulletin': return '[ENTER] > ';
    case 'who': return '[ENTER] > ';
  }
}

const mainMenu = (): Line[] => [
  blank,
  out(`  M  Message boards`, 'text'),
  out(`  B  Bulletins`, 'text'),
  out(`  D  Doors (games)`, 'text'),
  out(`  W  Who is online`, 'text'),
  out(`  G  Goodbye (log off)`, 'text'),
  out(`  ?  This menu`, 'dim'),
  blank,
];

export function bbsStart(name: unknown = 'GUEST'): BbsResult {
  // The handle comes from the save, which may be hand-edited: printable characters only, 12 at most.
  const handle = (typeof name === 'string' ? name.replace(/[^\x20-\x7E -ÿ]/g, '').trim().slice(0, 12).trim() : '') || 'GUEST';
  const state: BbsState = { screen: 'main', board: 0, post: 0, handle };
  return {
    state,
    lines: [
      blank,
      out(`${BBS_NAME} BBS`, 'title'),
      out(`Node 3 of 4   ${BAUD} baud   Sysop: ${BBS_SYSOP}`, 'sys'),
      out('Open 11pm to 6am. Mind the line.', 'dim'),
      blank,
      out(`Welcome, ${handle}. You have been logged as caller 1,193.`),
      ...mainMenu(),
    ],
  };
}

const boardList = (): Line[] => [
  blank, out('MESSAGE BOARDS', 'title'), RULE,
  ...BOARDS.map((b, i) => out(`${String(i + 1).padStart(2)}. ${b.name.padEnd(14)} ${String(b.posts.length).padStart(2)} posts  ${b.blurb}`)),
  RULE, out('Pick a number, or Q to go back.', 'dim'),
];

const postList = (bi: number): Line[] => {
  const b = BOARDS[bi];
  return [
    blank, out(`${b.name}`, 'title'), RULE,
    ...b.posts.map((p, i) => out(`${String(i + 1).padStart(2)}. ${p.date}  ${p.from.padEnd(9)} ${p.subject}`.slice(0, 78))),
    RULE, out('Pick a number, or Q to go back.', 'dim'),
  ];
};

const showPost = (bi: number, pi: number): Line[] => {
  const b = BOARDS[bi];
  const p = b.posts[pi];
  return [
    blank,
    out(`${b.name}  #${pi + 1} of ${b.posts.length}`, 'dim'),
    out(`From: ${p.from}   To: ${p.to}   ${p.date}`, 'sys'),
    out(`Subj: ${p.subject}`, 'sys'),
    RULE,
    ...p.body.map((t) => out(t)),
    RULE,
    out('N next   P previous   Q back to the list', 'dim'),
  ];
};

const doorList = (): Line[] => [
  blank, out('DOORS', 'title'), RULE,
  out(` 1. ${DOOR_NAME.padEnd(14)} Night porter wanted. ${TURNS_PER_NIGHT} turns a night.`),
  RULE, out('Pick a number, or Q to go back.', 'dim'),
];

const bulletinList = (): Line[] => [
  blank, out('BULLETINS', 'title'), RULE,
  ...BULLETINS.map((b, i) => out(`${String(i + 1).padStart(2)}. ${b.title}`)),
  RULE, out('Pick a number, or Q to go back.', 'dim'),
];

const whoScreen = (handle: string): Line[] => [
  blank, out('WHO IS ONLINE', 'title'), RULE,
  out('NODE  HANDLE     DOING                   IDLE', 'dim'),
  ...CALLERS.map((c) => out(`${String(c.node).padStart(4)}  ${c.handle.padEnd(10)} ${c.where.padEnd(23)} ${c.idle}`)),
  out(`${'3'.padStart(4)}  ${handle.padEnd(10)} ${'BROWSING (YOU)'.padEnd(23)} 0 min`, 'sys'),
  out('   -  (one line is not listed)', 'dim'),
  RULE, out('Press ENTER to go back.', 'dim'),
];

/** One line of input. Pure: the same state, input and door context always give the same result. */
export function bbsStep(state: BbsState, input: string, ctx: DoorCtx = { door: newDoor(), now: 0 }): BbsResult {
  const cmd = input.trim().toUpperCase();
  const num = /^\d+$/.test(cmd) ? parseInt(cmd, 10) : NaN;
  const go = (screen: Screen, lines: Line[], patch: Partial<BbsState> = {}): BbsResult =>
    ({ lines, state: { ...state, screen, ...patch } });
  const stay = (lines: Line[]): BbsResult => ({ lines, state });
  const huh = () => stay([out('?? Type ? for help.', 'alert')]);

  // Goodbye works from every screen.
  if (cmd === 'G' || cmd === 'BYE' || cmd === 'GOODBYE' || cmd === 'LOGOFF' || cmd === 'ATH') {
    return {
      state,
      hangup: true,
      lines: [
        blank,
        out(`Goodbye, ${state.handle}. Say hello to the dark.`, 'sys'),
        out('Logging off... (it matters)', 'dim'),
        blank,
        out('NO CARRIER'),
      ],
    };
  }

  switch (state.screen) {
    case 'main':
      if (cmd === '' || cmd === '?' || cmd === 'H' || cmd === 'HELP') return stay(mainMenu());
      if (cmd === 'M') return go('boards', boardList());
      if (cmd === 'B') return go('bulletins', bulletinList());
      if (cmd === 'D') return go('doors', doorList());
      if (cmd === 'W') return go('who', whoScreen(state.handle));
      return huh();
    case 'boards':
      if (cmd === 'Q' || cmd === '') return go('main', mainMenu());
      if (num >= 1 && num <= BOARDS.length) return go('board', postList(num - 1), { board: num - 1, post: 0 });
      return huh();
    case 'board': {
      const b = BOARDS[state.board];
      if (cmd === 'Q' || cmd === '') return go('boards', boardList());
      if (num >= 1 && num <= b.posts.length) return go('post', showPost(state.board, num - 1), { post: num - 1 });
      return huh();
    }
    case 'post': {
      const b = BOARDS[state.board];
      if (cmd === 'Q' || cmd === '') return go('board', postList(state.board));
      if (cmd === 'N') {
        const n = Math.min(state.post + 1, b.posts.length - 1);
        return n === state.post ? stay([out('That was the last one.', 'dim')]) : go('post', showPost(state.board, n), { post: n });
      }
      if (cmd === 'P') {
        const n = Math.max(state.post - 1, 0);
        return n === state.post ? stay([out('That was the first one.', 'dim')]) : go('post', showPost(state.board, n), { post: n });
      }
      if (num >= 1 && num <= b.posts.length) return go('post', showPost(state.board, num - 1), { post: num - 1 });
      return huh();
    }
    case 'bulletins':
      if (cmd === 'Q' || cmd === '') return go('main', mainMenu());
      if (num >= 1 && num <= BULLETINS.length) {
        const bu = BULLETINS[num - 1];
        return go('bulletin', [blank, out(bu.title, 'title'), RULE, ...bu.body.map((t) => out(t)), RULE, out('Press ENTER to go back.', 'dim')]);
      }
      return huh();
    case 'bulletin':
      return go('bulletins', bulletinList());
    case 'who':
      return go('main', mainMenu());
    case 'doors':
      if (cmd === 'Q' || cmd === '') return go('main', mainMenu());
      if (num === 1) {
        const r = doorEnter(ctx.door, ctx.now);
        return { ...go('door', r.lines), door: r.door };
      }
      return huh();
    case 'door': {
      const r = doorStep(ctx.door, input, ctx.now, state.handle);
      return r.leave ? { ...go('doors', [...r.lines, ...doorList()]), door: r.door } : { lines: r.lines, state, door: r.door };
    }
  }
}
