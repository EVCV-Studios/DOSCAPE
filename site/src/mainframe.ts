// /mainframe: LOCKNET, the night-shift mainframe at LOCK SYSTEMS, 1993. A terminal session
// someone left open. Found by dialling its night line at the site's prompt (commands.ts);
// the number is in robots.txt, in the page source, and in GEMS.LOG once all ten lost
// clusters are recovered (secrets.ts).
//
// The puzzle: the vault's seal word is spelled by the night shift (MEMO.TXT): the first
// letter of each one's favourite thing (their staff files), in the order they clock on
// (ROSTER.DAT). Inside is the one trainer code that lives only on the website: a toy, so
// nothing needed to play the game is here.
//
// Rules: made up, all of it. It never asks for a name or a password, sends nothing and
// keeps nothing but whether the vault is open in this browser. It must never look like
// a real login.

export const MAINFRAME_PATH = '/mainframe';
/** The night line, dialled at the site prompt. Not one of the game's numbers (tests check). */
export const MAINFRAME_NUMBER = '555-0110';
/** The toy's code (tests check it matches src/eggs/cheats.ts). */
export const VAULT_CODE = 'WALRUS';
export const SEAL_WORD = 'SPOOL';

export interface Staff {
  /** Also the file name: NAME.TXT. */
  name: string;
  job: string;
  clockOn: string;
  favourite: string;
  note: string;
}

/** In the order they clock on (ROSTER.DAT). The files list alphabetically, so the order is part of the puzzle. */
export const STAFF: Staff[] = [
  { name: 'MOTHBALL', job: 'Stores and keys', clockOn: '22:00', favourite: 'Sardines, on toast, at midnight', note: 'Keeps every key on one ring. Cannot find the ring.' },
  { name: 'LANTERN', job: 'Corridor checks', clockOn: '22:30', favourite: 'Pickled onions', note: 'Counts doors. Says there is one more than last week.' },
  { name: 'NIGHTJAR', job: 'Terminal operator', clockOn: '23:00', favourite: 'Owls', note: 'Left this session logged on. Again.' },
  { name: 'DOT', job: 'Switchboard', clockOn: '23:15', favourite: 'Origami frogs', note: 'Plays patience between calls. Never loses. Never says how.' },
  { name: 'TUMBLER', job: 'Systems, nights', clockOn: '23:45', favourite: 'Liquorice', note: 'Runs a bulletin board from home. Says it is "for work".' },
];

const byFile = [...STAFF].sort((a, b) => a.name.localeCompare(b.name));

const README = [
  'LOCKNET OPERATIONS SYSTEM. NIGHT SHIFT ONLY.',
  'This session was left open by NIGHTJAR at 03:12.',
  'Be tidy. Type BYE when you are done.',
];

const MEMO = [
  'FROM: OPERATIONS        TO: NIGHT SHIFT',
  'RE:   THE VAULT',
  '',
  'The vault seal changes every night. Tonight it is spelled by',
  'the night shift: the first letter of each person\'s favourite',
  'thing, in the order you clock on.',
  '',
  'Do NOT write it down. (Somebody always writes it down.)',
];

const ROSTER = [
  'NIGHT ROSTER                 CLOCK ON',
  ...STAFF.map((s) => `${s.name.padEnd(29)}${s.clockOn}`),
  '',
  'Late is late. The clock in reception is right, whatever DOT says.',
];

const WHO = [
  'USER       TERMINAL   IDLE',
  'NIGHTJAR   T07        0:00   (that is you, apparently)',
  'MOTHBALL   T02        1:40',
  'LANTERN    T04        0:12',
  'UNIT7      ???        since 14-JUN-93',
];

export const VAULT_OPEN = [
  'THE SEAL GIVES. THE VAULT IS OPEN.',
  '',
  'Inside: a spare key to every door in the building, a 1993',
  'calendar with nothing written on it, and a card in TUMBLER\'s hand:',
  '',
  '  "If you got in, you read everything. That is the whole trick.',
  '   A present for the old PC in the storage room. At its DOS',
  `   prompt, type: TRAINER ${VAULT_CODE}"`,
];

const FILES: { file: string; size: number }[] = [
  { file: 'README.1ST', size: 112 },
  { file: 'MEMO.TXT', size: 391 },
  { file: 'ROSTER.DAT', size: 264 },
  ...byFile.map((s) => ({ file: `${s.name}.TXT`, size: 96 + s.note.length })),
  { file: 'VAULT.DAT', size: 0 },
];

const HELP = [
  'LIST           The files in this session',
  'READ <file>    Show one (READ MEMO.TXT)',
  'WHO            Who else is on',
  'UNSEAL <word>  Open the vault',
  'BYE            Log off (and leave it tidy)',
];

export interface Session {
  open: boolean;
  /** Wrong seal words so far: after three, the system points at the memo. */
  misses: number;
}

export const NEW_SESSION: Session = { open: false, misses: 0 };

export interface Reply {
  out: string[];
  session: Session;
  /** Log off: back to the site's home page. */
  bye?: boolean;
  /** The vault opened with this line. */
  opened?: boolean;
  cls?: boolean;
}

function staffFile(s: Staff): string[] {
  return [`NAME:      ${s.name}`, `JOB:       ${s.job}`, `FAVOURITE: ${s.favourite}`, `NOTES:     ${s.note}`];
}

function read(name: string, session: Session): string[] | null {
  const f = name.replace(/^[A-Z]:\\?/, '');
  const base = f.replace(/\.[A-Z0-9]{1,3}$/, '');
  if (base === 'README' || f === 'README.1ST') return README;
  if (base === 'MEMO') return MEMO;
  if (base === 'ROSTER') return ROSTER;
  if (base === 'VAULT') return session.open ? VAULT_OPEN : ['VAULT.DAT IS SEALED. TYPE UNSEAL AND THE WORD.'];
  const s = STAFF.find((x) => x.name === base);
  return s ? staffFile(s) : null;
}

/** One line typed at the mainframe. */
export function mainframeStep(line: string, session: Session = NEW_SESSION): Reply {
  const words = line.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { out: [], session };
  const [cmd, ...rest] = words;
  const arg = rest.join(' ');

  if (cmd === 'HELP' || cmd === '?') return { out: HELP, session };
  if (cmd === 'LIST' || cmd === 'DIR' || cmd === 'LS') {
    return { out: [...FILES.map((f) => `${f.file.padEnd(14)}${String(f.size).padStart(5)}  ${f.file === 'VAULT.DAT' ? (session.open ? 'OPEN' : 'SEALED') : ''}`.trimEnd()), `${FILES.length} FILES`], session };
  }
  if (cmd === 'READ' || cmd === 'TYPE' || cmd === 'CAT' || cmd === 'MORE') {
    if (!arg) return { out: ['READ WHAT? TRY LIST.'], session };
    return { out: read(arg, session) ?? [`NO FILE CALLED ${arg}. TRY LIST.`], session };
  }
  if (cmd === 'WHO' || cmd === 'USERS' || cmd === 'FINGER') return { out: WHO, session };
  if (cmd === 'UNSEAL' || cmd === 'OPEN') {
    if (session.open) return { out: ['THE VAULT IS ALREADY OPEN. READ VAULT.DAT.'], session };
    const word = arg.replace(/[^A-Z]/g, '');
    if (!word) return { out: ['UNSEAL WITH WHAT WORD?'], session };
    if (word === SEAL_WORD) return { out: VAULT_OPEN, session: { open: true, misses: 0 }, opened: true };
    const misses = session.misses + 1;
    return { out: ['THE SEAL HOLDS. ATTEMPT LOGGED. (IT IS NOT LOGGED.)', ...(misses >= 3 ? ['THE SYSTEM SUGGESTS: READ MEMO.TXT'] : [])], session: { ...session, misses } };
  }
  if (cmd === 'CLS' || cmd === 'CLEAR') return { out: [], session, cls: true };
  if (/^(BYE|LOGOFF|LOGOUT|EXIT|QUIT)$/.test(cmd)) return { out: ['SESSION CLOSED. NIGHTJAR WILL NEVER KNOW.'], session, bye: true };
  if (/^(LOGIN|LOGON|PASSWORD|PASSWD|SU|SUDO)$/.test(cmd)) return { out: ['NO NEED. SOMEBODY LEFT THIS ONE OPEN.'], session };
  if (cmd === 'RUN' || cmd === 'UNIT7') return { out: ['UNIT7 IS NOT ON THIS MACHINE. IT IS IN THE STORAGE ROOM.'], session };
  return { out: [`${cmd}? UNKNOWN COMMAND. TYPE HELP.`], session };
}

const KEY = 'doscape.site.vault';

export function vaultOpened(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberVault(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* storage off: open for this visit */
  }
}
