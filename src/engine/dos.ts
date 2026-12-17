// A pretend DOS prompt, for when the player picks "Exit to DOS".
// A tiny read-only hard drive with a few things worth finding.
// Pure: takes the current folder and a command, returns lines and what to do.

import type { Line } from './game';
import { BRAND as B } from '../brand';
import { SEALED_DIR } from './glyphtext.ts';
import { SHOP_NUMBER } from './mail.ts';

type Node = { dir: true; kids: Record<string, Node> } | { dir: false; size: number; text?: string; run?: Launch; fall?: string; date?: string; time?: string };
/**
 * What running a program does. 'fall' = the falling-letters program (DosResult.fallMessage is what it leaves).
 * 'defrag' = the disk optimiser (src/ui/eggs/defrag.ts). 'scandisk' and 'shutdown': see src/eggs/power.ts.
 * 'sndsetup' = the sound card setup (src/eggs/sndsetup.ts).
 * 'badger' = BADGER'S CASTLE and its copy protection; 'codewheel' = the wheel from its box (src/eggs/codewheel.ts).
 * 'tracker' = BLIPTRAK, the music tracker (src/eggs/tracker.ts).
 */
export type Launch = 'menu' | 'panes' | 'mail' | 'fall' | 'defrag' | 'scandisk' | 'shutdown' | 'sndsetup' | 'badger' | 'codewheel' | 'tracker';

/** A file that is not part of the fixed drive: a hunt's file, or ACHIEVE.LOG. It is added for one command. */
export interface ExtraFile {
  /** Folders from the root; made if they are not there. */
  dir: string[];
  name: string;
  /** What TYPE shows. Leave it out for a program: TYPE then shows junk, like any EXE. */
  text?: string[];
  /** The file is a program that does this when run. */
  run?: 'fall';
  /** The message the 'fall' program leaves on the cleared screen. */
  fall?: string[];
  /** MM-DD-YY and a time like 2:17a, for the listing. */
  date?: string;
  time?: string;
}

const f = (text: string, run?: Launch): Node => ({ dir: false, size: text.length * 9 + 1024, text, run });
const exe = (size: number, run?: Launch, text?: string): Node => ({ dir: false, size, run, text });
const d = (kids: Record<string, Node>): Node => ({ dir: true, kids });

const DRIVE = d({
  'COMMAND.COM': exe(54645),
  'CONFIG.SYS': f('DEVICE=C:\\DOS\\HIMEM.SYS\nDOS=HIGH\nFILES=30\nBUFFERS=20'),
  'AUTOEXEC.BAT': f([
    '@ECHO OFF',
    'PROMPT $P$G',
    `PATH C:\\DOS;C:\\${B.gui};C:\\MAIL`,
    `REM C:\\${B.gui}\\${B.gui}      <- too slow on this old thing`,
    B.exe,
  ].join('\n')),
  [`${B.exe}.EXE`]: exe(181337, 'menu'),
  'README.TXT': f([
    `${B.game} - ${B.tagline}`,
    '',
    `Type ${B.exe} to play.`,
    '',
    'You will need nothing but your wits. Read everything.',
    'Look everywhere. On this machine, too.',
  ].join('\n')),
  DOS: d({
    'HIMEM.SYS': exe(29136),
    'EDIT.COM': exe(413),
    'MEM.EXE': exe(32150),
    'FORMAT.COM': exe(22916),
    'DEFRAG.EXE': exe(75033, 'defrag'),
    'SCANDISK.EXE': exe(124262, 'scandisk'),
    // TURBO and DEGAUSS are answered by retroStep in src/eggs/retro.ts, before this drive is asked.
    'MONITOR.TXT': f([
      `${B.pc} 5151 COLOUR MONITOR`,
      '',
      'Picture blotchy or tinted?',
      'Press DEGAUSS on the front.',
      '(No button? Type DEGAUSS.)',
      '',
      'Wait a few seconds before you',
      'press it again. The coil needs',
      'to cool down.',
      '',
      'Everything slow? Check the TURBO',
      'button on the case, or type TURBO.',
    ].join('\n')),
    'MODEM.TXT': f([
      `${B.maker.toUpperCase()}-MODEM 2400`,
      '',
      'AT        Attention',
      'ATDT      Dial by tone:  ATDT <number>',
      'ATH       Hang up',
      'ATZ       Reset the modem',
      '',
      'NUMBERS',
      `${SHOP_NUMBER}  ${B.company} Mail Order`,
      '(the rest of this page has been torn off)',
    ].join('\n')),
  }),
  SOUND: d({
    'SNDSETUP.EXE': exe(48911, 'sndsetup'),
    'BLIPTRAK.EXE': exe(61230, 'tracker'),
    'DISKSWAP.BLP': exe(8214),
    'RAINY.BLP': exe(6902),
    'VEGPATCH.BLP': exe(7350),
    'README.TXT': f([
      `${B.maker.toUpperCase()}-SOUND 16`,
      '',
      'No sound? Bleeps where the music',
      'should be? Run SNDSETUP and answer',
      'its questions.',
      '',
      'If in doubt, ask whoever installed',
      'it. They will not know either.',
      '',
      'The .BLP files are songs. Type',
      'BLIPTRAK to play them.',
    ].join('\n')),
  }),
  BADGER: d({
    'BADGER.EXE': exe(212480, 'badger'),
    'CODEWHL.EXE': exe(30516, 'codewheel'),
    'README.TXT': f([
      "BADGER'S CASTLE  Version 1.1",
      '(c) 1993 LANTERN SOFT',
      '',
      'Type BADGER to play.',
      '',
      'This game is protected. You will',
      'need the code wheel from the box.',
      'Lost the box? We scanned the wheel',
      'for you: type CODEWHL.',
      '',
      'Copying games is a crime. So is',
      'losing the code wheel, nearly.',
    ].join('\n')),
  }),
  MAGS: d({
    'FLOPPY37.TXT': f([
      'FLOPPY FORTNIGHTLY      ISSUE 37',
      '================================',
      'CHEAT CORNER',
      'Your tips, tested by the office',
      'cat. We print them all. Some of',
      'them even work.',
      '--------------------------------',
      `${B.game}: type TRAINER, then`,
      'the code.',
      '',
      'BIGHEADS    Everybody gets a big',
      '            head. "Def works" -',
      '            Wayne, aged 11',
      'CANDYFLOSS  Four colours, like an',
      '            old graphics card.',
      '            TESTED: IT WORKS!',
      'JETPACK     You can fly. My cousin',
      '            saw it at his mate\'s.',
      'GOLDFISH    The PC turns into a',
      '            fish tank. Tuesdays',
      '            only.',
      'TAKEMEHOME  Skips to the ending.',
      '            The cat tried it 40',
      '            times. Nothing.',
      '--------------------------------',
      "THIS ISSUE'S COVER DISK: DISK 0",
      'A level they left off the',
      'release, put back by THE NIGHT',
      'SHIFT. Lost your cover disk?',
      'Look in drive A:. Ours never',
      'came out.',
      '--------------------------------',
      'Next issue: the 13th floor. Is',
      'it real? We ask a lift engineer.',
    ].join('\n')),
  }),
  GAMES: d({
    'README.TXT': f('Nothing installed yet.\n\nPlease insert Disk 2.'),
    // Answered by trainerStep in src/eggs/cheats.ts, before this drive is asked.
    'TRAINER.COM': exe(7331),
    'TRAINER.TXT': f([
      'TRAINER 1.0',
      'left here by THE BISCUIT CARTEL',
      '',
      'Every machine has codes in it.',
      'Type TRAINER and then the code.',
      'Type TRAINER alone to see your list.',
      '',
      'To see if it works, try:',
      'TRAINER PANCAKE',
      '',
      'We hid the others where nobody looks:',
      'the box that says who made a thing,',
      'the password a machine asks for before',
      'it wakes up, and a board that stays up',
      'after hours.',
    ].join('\n')),
  }),
  MAIL: d({
    'MAIL.EXE': exe(61440, 'mail'),
    'README.TXT': f(`${B.net} MAIL\nOne message a day.\n\nType MAIL to read it.`),
  }),
  [B.gui]: d({
    [`${B.gui}.COM`]: exe(44170, 'panes'),
    [`${B.gui}.INI`]: f(`[${B.gui.toLowerCase()}]\nshell=progshelf.exe\nwallpaper=dither\n\n[${B.company.toLowerCase()}]\n; do not tell the warden about this`),
    'README.TXT': f(`${B.gui} Version 3.1\nA graphical shell for your PC.\n\nType ${B.gui} to start.`),
  }),
});

/** Commands the prompt answers itself, or hands to the modem or the game: a program can never be run under one of these names. */
export const RESERVED_COMMANDS: readonly string[] = [
  'CLS', 'VER', 'HELP', 'DIR', 'MEM', 'DATE', 'TIME', 'ECHO', 'CD', 'CHDIR', 'TYPE', 'DEL', 'ERASE', 'RD', 'RMDIR', 'MD', 'MKDIR',
  'COPY', 'REN', 'FORMAT', 'EDIT', 'EXIT', 'WIN', 'MAIL', 'MENU', 'UNSEAL', 'TRAINER', 'TURBO', 'DEGAUSS', 'DEFRAG', 'SCANDISK', 'SHUTDOWN', 'PRINT', B.exe,
];
/** The modem takes AT, ATZ, ATH, ATI, ATE and ATD... (see atStep in src/eggs/bbs.ts), whatever follows. */
export const MODEM_NAME = /^AT(?:[DZHIE]|$)/;

/**
 * Why a hunt cannot put a file at C:\<dir>\<name>, or null if it can: the name would be taken by a
 * command (or the modem), or the place already holds a file of the fixed drive (an extra can never
 * replace one) or ACHIEVE.LOG.
 */
export function reservedFile(dir: string[], name: string): string | null {
  const up = name.toUpperCase();
  const base = up.split('.')[0];
  if (RESERVED_COMMANDS.includes(base)) return `${base} is a DOS command, so the prompt would run that instead`;
  if (MODEM_NAME.test(base)) return `names starting AT are taken by the modem (${base})`;
  if (dir.length === 0 && up === 'ACHIEVE.LOG') return 'ACHIEVE.LOG is the achievements file';
  if (dir.length === 0 && up === SEALED_DIR) return `C:\\${SEALED_DIR} is the folder of the glyph files`;
  if (dir.length === 1 && dir[0].toUpperCase() === SEALED_DIR) return `C:\\${SEALED_DIR} holds the glyph files`;
  if (nodeAt(DRIVE, [...dir.map((x) => x.toUpperCase()), up])) return `C:\\${[...dir, up].join('\\')} is already on the drive`;
  return null;
}

export const HELP = [
  'CD        Change folder        DIR       List files',
  'TYPE      Show a text file     CLS       Clear the screen',
  'VER       DOS version          MEM       Memory',
  'DATE      Today\'s date         TIME      The time',
  'MAIL      Read your mail       DEFRAG    Tidy the drive',
  'SCANDISK  Check the drive      SHUTDOWN  Switch off',
  'PRINT     Print a report       PRINT <f> Print a file',
  `${B.exe.padEnd(10)}Back to the game`,
];

const out = (text: string, kind: Line['kind'] = 'text'): Line => ({ text, kind });

function resolve(cwd: string[], path: string): string[] | null {
  let parts = path.toUpperCase().replace(/\//g, '\\');
  if (/^C:/.test(parts)) parts = parts.slice(2);
  const start = parts.startsWith('\\') ? [] : [...cwd];
  for (const seg of parts.split('\\').filter(Boolean)) {
    if (seg === '.') continue;
    if (seg === '..') { start.pop(); continue; }
    start.push(seg);
  }
  return start;
}

/** The fixed drive, plus any extra files. With none it is the drive itself. */
function driveWith(extras: ExtraFile[]): Node {
  if (!extras.length) return DRIVE;
  const copy = (n: Node): Node => (n.dir
    ? { dir: true, kids: Object.fromEntries(Object.entries(n.kids).map(([k, v]) => [k, copy(v)])) }
    : { ...n });
  const root = copy(DRIVE) as Extract<Node, { dir: true }>;
  for (const x of extras) {
    let at = root;
    let ok = true;
    for (const seg of x.dir) {
      const next: Node = at.kids[seg] ?? (at.kids[seg] = d({}));
      if (!next.dir) { ok = false; break; }
      at = next;
    }
    // The fixed files win: an extra can never replace COMMAND.COM.
    if (!ok || at.kids[x.name]) continue;
    const text = x.text?.join('\n');
    at.kids[x.name] = {
      dir: false, size: x.run ? 21_504 : (text?.length ?? 0) * 9 + 1024, text, run: x.run, fall: x.fall?.join('\n'),
      date: x.date, time: x.time,
    };
  }
  return root;
}

function nodeAt(root: Node, path: string[]): Node | null {
  let n: Node = root;
  for (const seg of path) {
    if (!n.dir || !n.kids[seg]) return null;
    n = n.kids[seg];
  }
  return n;
}

export const promptOf = (cwd: string[]) => `C:\\${cwd.join('\\')}>`;

function fmtSize(n: number) { return n.toLocaleString('en-US').padStart(10); }

function dir(root: Node, cwd: string[], arg: string): Line[] {
  const path = arg ? resolve(cwd, arg) : cwd;
  const n = path && nodeAt(root, path);
  if (!n || !n.dir) return [out('File not found')];
  const lines: Line[] = [
    out(` Volume in drive C is ${B.pc}`),
    out(' Volume Serial Number is 1989-0315'),
    out(` Directory of C:\\${path.join('\\')}`),
    out(''),
  ];
  let files = 0, bytes = 0;
  if (path.length) { lines.push(out('.            <DIR>')); lines.push(out('..           <DIR>')); }
  for (const [name, k] of Object.entries(n.kids)) {
    const [base, ext = ''] = name.split('.');
    const shown = `${base.padEnd(8)} ${ext.padEnd(3)}`;
    const stamp = k.dir ? '03-15-89  11:04p' : `${k.date ?? '03-15-89'}  ${(k.time ?? '11:04p').padStart(6)}`;
    if (k.dir) lines.push(out(`${shown}    <DIR>        ${stamp}`));
    else { files++; bytes += k.size; lines.push(out(`${shown} ${fmtSize(k.size)} ${stamp}`)); }
  }
  lines.push(out(`${String(files).padStart(9)} file(s) ${fmtSize(bytes)} bytes`));
  lines.push(out(`${' '.repeat(18)}${fmtSize(1_441_792)} bytes free`));
  return lines;
}

/** What PRINT sends to the printer: a file's lines, or (with no lines) the progress report, which the caller writes. */
export interface PrintJob { title: string; lines?: string[] }

export interface DosResult { lines: Line[]; cwd: string[]; launch?: Launch; cls?: boolean; fallMessage?: string; print?: PrintJob }

/**
 * Run one command. `extras` are files that exist only for this player right now
 * (found through the mail, or ACHIEVE.LOG); the rest of the drive never changes.
 */
export function dosStep(cwd: string[], input: string, now = new Date(), extras: ExtraFile[] = []): DosResult {
  const root = driveWith(extras);
  const raw = input.trim();
  if (!raw) return { lines: [], cwd };
  // "CD.." and "CD\" are written without a space in real DOS too.
  const m = raw.match(/^(cd|chdir)(\.\.|\\)$/i);
  const [cmdRaw, ...rest] = m ? [m[1], m[2]] : raw.split(/\s+/);
  const cmd = cmdRaw.toUpperCase();
  const arg = rest.join(' ');
  const res = (lines: Line[], extra: Partial<DosResult> = {}): DosResult => ({ lines, cwd, ...extra });

  switch (cmd) {
    case 'CLS': return res([], { cls: true });
    case 'VER': return res([out(''), out(`${B.dos} Version 5.0`), out('')]);
    case 'HELP': return res(HELP.map((l) => out(l)));
    case 'DIR': return res(dir(root, cwd, arg.replace(/\/\w/g, '').trim()));
    case 'MEM': return res([
      out('    655360 bytes total conventional memory'),
      out(`    655360 bytes available to ${B.dos}`),
      out('    598016 largest executable program size'),
    ]);
    case 'DATE': return res([out(`Current date is ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][now.getDay()]} ${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}-${now.getFullYear()}`)]);
    case 'TIME': return res([out(`Current time is ${now.toLocaleTimeString('en-US')}`)]);
    case 'ECHO': return res([out(arg)]);
    case 'CD': case 'CHDIR': {
      if (!arg) return res([out(`C:\\${cwd.join('\\')}`)]);
      const p = resolve(cwd, arg);
      const n = p && nodeAt(root, p);
      if (!n || !n.dir) return res([out('Invalid directory')]);
      return { lines: [], cwd: p };
    }
    case 'TYPE': {
      const p = resolve(cwd, arg);
      const n = p && nodeAt(root, p);
      if (!arg) return res([out('Required parameter missing')]);
      if (!n) return res([out('File not found')]);
      if (n.dir) return res([out('Access denied')]);
      if (!n.text) return res([out('\u263a\u2665\u2666\u2663\u2660\u2022\u25d8\u25cb\u25d9\u2642\u2640\u266a\u266b\u263c\u25ba\u25c4\u2195\u203c')]);
      return res(n.text.split('\n').map((l) => out(l)));
    }
    case 'PRINT': {
      if (!arg) return res([out('Printing PROGRESS REPORT on LPT1:')], { print: { title: 'PROGRESS REPORT' } });
      const p = resolve(cwd, arg);
      const n = p && nodeAt(root, p);
      if (!p || !n) return res([out('File not found')]);
      if (n.dir) return res([out('Access denied')]);
      const name = p[p.length - 1];
      if (!n.text) return res([out(`${name} is a program. The printer`), out('refuses on principle.')]);
      return res([out(`Printing ${name} on LPT1:`)], { print: { title: `C:\\${p.join('\\')}`, lines: n.text.split('\n') } });
    }
    case 'DEL': case 'ERASE': case 'RD': case 'RMDIR': case 'MD': case 'MKDIR': case 'COPY': case 'REN':
      return res([out('Write protect error writing drive C'), out('Abort, Retry, Fail?')]);
    case 'FORMAT': return res([out('Nice try.')]);
    case 'EDIT': return res([out('Not enough memory to run EDIT.')]);
    case 'EXIT': return res([]);
    case 'WIN': return res([out('Bad command or file name')]);
  }

  // Running a program: NAME, NAME.EXE, or a path to one. PATH includes the desktop's folder.
  const name = cmd.replace(/\.(COM|EXE|BAT)$/, '');
  const tryPaths = [
    resolve(cwd, cmd),
    ...['COM', 'EXE', 'BAT'].map((e) => resolve(cwd, `${name}.${e}`)),
    ...['COM', 'EXE'].map((e) => resolve([], `${B.gui}\\${name.split('\\').pop()}.${e}`)),
  ];
  if (name === B.exe || name === 'MENU') return res([], { launch: 'menu' });
  if (name === 'MAIL') return res([], { launch: 'mail' });
  if (name === 'DEFRAG') return res([], { launch: 'defrag' }); // it lives in C:\DOS, which is on the PATH
  if (name === 'SCANDISK') return res([], { launch: 'scandisk' }); // so does this
  if (name === 'SHUTDOWN') return res([], { launch: 'shutdown' });
  for (const p of tryPaths) {
    const n = p && nodeAt(root, p);
    if (n && !n.dir && n.run) return res([], n.run === 'fall' ? { launch: 'fall', fallMessage: n.fall ?? '' } : { launch: n.run });
    if (n && !n.dir && p![p!.length - 1].endsWith('.BAT') && n.text) {
      return res([out(`Batch file runs ${B.exe}...`)], { launch: 'menu' });
    }
  }
  return res([out('Bad command or file name')]);
}
