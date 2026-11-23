// A pretend DOS prompt, for when the player picks "Exit to DOS".
// A tiny read-only hard drive with a few things worth finding.
// Pure: takes the current folder and a command, returns lines and what to do.

import type { Line } from './game';
import { BRAND as B } from '../brand';

type Node = { dir: true; kids: Record<string, Node> } | { dir: false; size: number; text?: string; run?: Launch };
export type Launch = 'menu' | 'panes';

const f = (text: string, run?: Launch): Node => ({ dir: false, size: text.length * 9 + 1024, text, run });
const exe = (size: number, run?: Launch, text?: string): Node => ({ dir: false, size, run, text });
const d = (kids: Record<string, Node>): Node => ({ dir: true, kids });

const DRIVE = d({
  'COMMAND.COM': exe(54645),
  'CONFIG.SYS': f('DEVICE=C:\\DOS\\HIMEM.SYS\nDOS=HIGH\nFILES=30\nBUFFERS=20'),
  'AUTOEXEC.BAT': f([
    '@ECHO OFF',
    'PROMPT $P$G',
    `PATH C:\\DOS;C:\\${B.gui}`,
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
  }),
  GAMES: d({
    'README.TXT': f('Nothing installed yet.\n\nPlease insert Disk 2.'),
  }),
  [B.gui]: d({
    [`${B.gui}.COM`]: exe(44170, 'panes'),
    [`${B.gui}.INI`]: f(`[${B.gui.toLowerCase()}]\nshell=progshelf.exe\nwallpaper=dither\n\n[${B.company.toLowerCase()}]\n; do not tell the warden about this`),
    'README.TXT': f(`${B.gui} Version 3.1\nA graphical shell for your PC.\n\nType ${B.gui} to start.`),
  }),
});

export const HELP = [
  'CD        Change folder        DIR       List files',
  'TYPE      Show a text file     CLS       Clear the screen',
  'VER       DOS version          MEM       Memory',
  'DATE      Today\'s date         TIME      The time',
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

function nodeAt(path: string[]): Node | null {
  let n: Node = DRIVE;
  for (const seg of path) {
    if (!n.dir || !n.kids[seg]) return null;
    n = n.kids[seg];
  }
  return n;
}

export const promptOf = (cwd: string[]) => `C:\\${cwd.join('\\')}>`;

function fmtSize(n: number) { return n.toLocaleString('en-US').padStart(10); }

function dir(cwd: string[], arg: string): Line[] {
  const path = arg ? resolve(cwd, arg) : cwd;
  const n = path && nodeAt(path);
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
    if (k.dir) lines.push(out(`${shown}    <DIR>        03-15-89  11:04p`));
    else { files++; bytes += k.size; lines.push(out(`${shown} ${fmtSize(k.size)} 03-15-89  11:04p`)); }
  }
  lines.push(out(`${String(files).padStart(9)} file(s) ${fmtSize(bytes)} bytes`));
  lines.push(out(`${' '.repeat(18)}${fmtSize(1_441_792)} bytes free`));
  return lines;
}

export interface DosResult { lines: Line[]; cwd: string[]; launch?: Launch; cls?: boolean }

export function dosStep(cwd: string[], input: string, now = new Date()): DosResult {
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
    case 'DIR': return res(dir(cwd, arg.replace(/\/\w/g, '').trim()));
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
      const n = p && nodeAt(p);
      if (!n || !n.dir) return res([out('Invalid directory')]);
      return { lines: [], cwd: p };
    }
    case 'TYPE': {
      const p = resolve(cwd, arg);
      const n = p && nodeAt(p);
      if (!arg) return res([out('Required parameter missing')]);
      if (!n) return res([out('File not found')]);
      if (n.dir) return res([out('Access denied')]);
      if (!n.text) return res([out('\u263a\u2665\u2666\u2663\u2660\u2022\u25d8\u25cb\u25d9\u2642\u2640\u266a\u266b\u263c\u25ba\u25c4\u2195\u203c')]);
      return res(n.text.split('\n').map((l) => out(l)));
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
  for (const p of tryPaths) {
    const n = p && nodeAt(p);
    if (n && !n.dir && n.run) return res([], { launch: n.run });
    if (n && !n.dir && p![p!.length - 1].endsWith('.BAT') && n.text) {
      return res([out(`Batch file runs ${B.exe}...`)], { launch: 'menu' });
    }
  }
  return res([out('Bad command or file name')]);
}
