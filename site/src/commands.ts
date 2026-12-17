// The site's own DOS prompt (components/Prompt.tsx): every page can be reached
// by typing, like the game, and the disk is a little broken: there are hidden
// files, lost clusters and something resident in memory (site/src/secrets.ts).
// Plain functions, no DOM, so they can be tested: run() reads the prompt's
// state and says what to do; the prompt does it.

import { BRAND } from '../../src/brand';
import { PHOSPHORS, type Phosphor } from './display';
import { GEMS, gemById, gemsLog, type GemId } from './secrets';
import { HOMEPAGE_PATH, KEYHOLE_NUMBER } from './homepage';
import { MAINFRAME_NUMBER, MAINFRAME_PATH } from './mainframe';

export interface Ctx {
  /** A question waiting for Y or N. */
  pending?: 'format' | 'chkdsk';
  /** CHKDSK has turned the lost chains into files in FOUND.000. */
  recovered: boolean;
  found: GemId[];
  /** How many times XYZZY has been typed. */
  xyzzy: number;
}

export const NEW_CTX: Ctx = { recovered: false, found: [], xyzzy: 0 };

export interface Result {
  /** Lines to print under the command. */
  out: string[];
  /** A page of the site to open. */
  go?: string;
  /** Leave the site for the game. */
  play?: boolean;
  /** Clear the screen. */
  cls?: boolean;
  phosphor?: Phosphor;
  /** Open the Options menu. */
  options?: boolean;
  /** The question now waiting for Y/N (none: whatever was waiting is answered). */
  pending?: Ctx['pending'];
  /** CHKDSK recovered the lost chains. */
  recover?: boolean;
  /** A gem found by this command. */
  gem?: GemId;
  /** FORMAT C: went ahead: the screen breaks (components/Breakdown.tsx). */
  breakdown?: boolean;
  /** XYZZY was typed. */
  xyzzy?: boolean;
  /** Forget the gems found (DEL GEMS.LOG). */
  resetGems?: boolean;
}

/** The "files" on the site's drive, and the page each one opens. */
export const FILES: { name: string; ext: string; to: string; about: string }[] = [
  { name: 'README', ext: 'TXT', to: '/', about: 'The home page' },
  { name: 'HOWTO', ext: 'TXT', to: '/how-to-play', about: 'How to play' },
  { name: 'DISKS', ext: '', to: '/disks', about: 'Every disk and chapter' },
  { name: 'NEWS', ext: 'TXT', to: '/news', about: 'Updates and fixes' },
  { name: 'HELP', ext: '', to: '/support', about: 'Help and questions' },
  { name: 'PRESS', ext: '', to: '/press', about: 'Press kit' },
  { name: 'LEGAL', ext: '', to: '/legal/terms-of-service', about: 'Terms, privacy and the rest' },
  { name: BRAND.exe, ext: 'EXE', to: '/play/', about: 'The game' },
];

/** Hidden and system files: only DIR /A shows them. */
const HIDDEN: { name: string; ext: string; attr: string; about: string }[] = [
  { name: `${BRAND.prefix}IO`, ext: 'SYS', attr: 'HSR', about: 'System file' },
  { name: `${BRAND.prefix}DOS`, ext: 'SYS', attr: 'HSR', about: 'System file' },
  { name: 'SECRET', ext: 'TXT', attr: 'H', about: 'For snoopers' },
  { name: 'GEMS', ext: 'LOG', attr: 'H', about: 'What you have recovered' },
];

const CHK_FILES: GemId[] = ['chk0', 'chk1', 'chk2'];

const ALIASES: Record<string, string> = {
  HOME: '/', INDEX: '/', HOWTOPLAY: '/how-to-play', HOW: '/how-to-play', CHAPTERS: '/disks', DISK: '/disks', SHOP: '/disks',
  SUPPORT: '/support', FAQ: '/support', CONTACT: '/support', PRIVACY: '/legal/privacy-policy', TERMS: '/legal/terms-of-service',
};

/** "howto.txt", "\\DISKS", "c:\\news" -> "HOWTO", "DISKS", "NEWS" (FOUND.000\X keeps its folder). */
function clean(arg: string): string {
  return arg.toUpperCase().replace(/^[A-Z]:/, '').replace(/\//g, '\\').replace(/^\\+/, '');
}

function pageFor(arg: string): string | undefined {
  const name = clean(arg).replace(/\\/g, '').replace(/\.(TXT|EXE|COM|BAT)$/, '');
  if (!name || name === '..') return '/';
  return FILES.find((f) => f.name === name)?.to ?? ALIASES[name];
}

const pad = (s: string, n: number) => s.padEnd(n);

function stamp(): string {
  const t = new Date();
  return `${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}-93`;
}

function dir(ctx: Ctx, all: boolean): string[] {
  const d = stamp();
  const rows = FILES.map((f) => `${pad(f.name, 9)}${pad(f.ext || '<DIR>', 7)}${d}  ${f.about}`);
  if (ctx.recovered) rows.push(`${pad('FOUND', 9)}${pad('000', 7)}${d}  <DIR>  Recovered by CHKDSK`);
  if (all) rows.push(...HIDDEN.map((f) => `${pad(f.name, 9)}${pad(f.ext, 7)}${d}  ${pad(f.attr, 5)}${f.about}`));
  return [
    ` Volume in drive C is ${BRAND.game}`,
    ` Directory of C:\\${BRAND.game}${all ? '  (all files)' : ''}`,
    '',
    ...rows,
    `        ${rows.length} file(s)`,
  ];
}

function foundDir(): string[] {
  const d = stamp();
  return [
    ` Directory of C:\\FOUND.000`,
    '',
    ...CHK_FILES.map((id) => `${pad(gemById(id).file.split('.')[0], 9)}${pad('CHK', 7)}${d}  ${2048} bytes`),
    '        3 file(s)',
  ];
}

/** TYPE of a secret file: its text, and the gem for reading it (if it can be read yet). */
function readSecret(name: string, ctx: Ctx): Result | null {
  const file = name.replace(/^FOUND\.000\\/, '');
  if (file === 'GEMS.LOG' || file === 'GEMS') return { out: gemsLog(ctx.found) };
  if (file === 'SECRET.TXT' || file === 'SECRET') return { out: gemById('secret').text, gem: 'secret' };
  if (/^(LOCKIO|LOCKDOS|IO|MSDOS)\.SYS$/.test(file)) return { out: ['Access denied'] };
  const gem = GEMS.find((g) => g.file === file);
  if (!gem) return null;
  if (CHK_FILES.includes(gem.id)) return ctx.recovered ? { out: gem.text, gem: gem.id } : { out: ['File not found'] };
  if (gem.id === 'ghost') return { out: ['MZ\u00a0\u263a\u2665\u2591\u2592\u2593 HELLO? \u2593\u2592\u2591', '(It is a program. Try running it.)'] };
  // The rest are found on the home page, not here; once found they can be read again.
  return ctx.found.includes(gem.id) ? { out: gem.text } : { out: ['File not found'] };
}

const HELP = [
  'DIR            List the files on this site',
  'DIR /A         ...the hidden ones too',
  'CD <name>      Go there (CD DISKS, CD HELP, CD ..)',
  'TYPE <file>    Read it (TYPE HOWTO.TXT, TYPE NEWS.TXT)',
  `${pad(BRAND.exe, 15)}Start the game`,
  'COLOR <name>   GREEN, AMBER, WHITE or PAPER',
  'OPTIONS        Colours, text size, effects',
  'VER  DATE  TIME  MEM  CLS',
];

/** Run one line typed at the prompt. */
export function run(line: string, ctx: Ctx = NEW_CTX): Result {
  const words = line.trim().split(/\s+/).filter(Boolean);
  const upper = line.trim().toUpperCase();

  // A Y/N question is waiting: this line is its answer.
  if (ctx.pending) {
    const yes = /^Y(ES)?$/.test(upper);
    const no = /^N(O)?$/.test(upper);
    if (!yes && !no) return { out: ['Please answer Y or N.'], pending: ctx.pending };
    if (ctx.pending === 'format') {
      return yes ? { out: ['Formatting...'], breakdown: true, pending: undefined } : { out: ['Format cancelled. Probably wise.'], pending: undefined };
    }
    return yes
      ? { out: ['3 lost chains converted to files in C:\\FOUND.000', 'Type DIR FOUND.000 to see them.'], recover: true, pending: undefined }
      : { out: ['Lost chains not converted.'], pending: undefined };
  }

  if (!words.length) return { out: [] };
  const cmd = words[0].toUpperCase();
  const arg = words.slice(1).join(' ');
  const a = clean(arg);
  /** A switch like /A or /C, read from what was typed (clean() turns "/" into "\"). */
  const sw = (x: string) => new RegExp(`(^|\\s)[/-]${x}\\b`, 'i').test(arg);

  if (/^ATD[TP]?/.test(cmd)) {
    // The modem. THE KEYHOLE's number (found in the game) leads to where its sysop went next,
    // and LOCKNET's night line to the mainframe.
    const digits = (cmd.replace(/^ATD[TP]?/, '') + arg).replace(/\D/g, '');
    if (!digits) return { out: ['NO DIALTONE'] };
    if (digits === MAINFRAME_NUMBER.replace(/\D/g, '')) {
      // LOCKNET's night line (in robots.txt, the page source and the full GEMS.LOG).
      return { out: [`DIALING ${digits}...`, 'CONNECT 2400', 'LOCK SYSTEMS LTD. LOCKNET/OS. NIGHT SHIFT ONLY.'], go: MAINFRAME_PATH };
    }
    if (digits !== KEYHOLE_NUMBER.replace(/\D/g, '')) return { out: [`DIALING ${digits}...`, 'NO CARRIER'] };
    return { out: [`DIALING ${digits}...`, 'NUMBER DISCONNECTED. THE KEYHOLE CLOSED IN 1996.', `A message on the line: "Find me on the Web: ${HOMEPAGE_PATH}"`], go: HOMEPAGE_PATH };
  }
  if (cmd === 'HELP' || cmd === '?') return { out: HELP };
  if (cmd === 'DIR' || cmd === 'LS') {
    if (/^FOUND(\.000)?\\?$/.test(a)) return { out: ctx.recovered ? foundDir() : ['File not found'] };
    return { out: dir(ctx, sw('A')) };
  }
  if (cmd === 'CLS' || cmd === 'CLEAR') return { out: [], cls: true };
  if (cmd === 'VER') return { out: [`${BRAND.dos} Version 6.20`, `${BRAND.game} ${BRAND.version}. ${BRAND.slogan}`] };
  if (cmd === 'DATE') return { out: [`Current date is ${new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}`] };
  if (cmd === 'TIME') return { out: [`Current time is ${new Date().toLocaleTimeString('en-GB')}`] };
  if (cmd === 'OPTIONS' || cmd === 'SETUP' || cmd === 'MODE') return { out: ['Opening display options...'], options: true };
  if (cmd === BRAND.exe || (cmd === 'RUN' && a === BRAND.exe) || cmd === 'PLAY' || upper === `${BRAND.exe}.EXE`) {
    return { out: [`Loading ${BRAND.game}...`], play: true };
  }
  if (cmd === 'COLOR' || cmd === 'COLOUR' || cmd === 'PHOSPHOR') {
    const p = arg.toLowerCase() as Phosphor;
    if (PHOSPHORS.some((x) => x.id === p)) return { out: [`Screen colour set to ${p.toUpperCase()}.`], phosphor: p };
    return { out: ['Usage: COLOR GREEN, COLOR AMBER, COLOR WHITE or COLOR PAPER'] };
  }

  // The broken bits.
  if (cmd === 'CHKDSK' || cmd === 'SCANDISK') {
    if (ctx.recovered) return { out: [`Volume ${BRAND.game}   created 06-14-1993 9:41p`, '', 'No errors found.', '', '  655360 total bytes memory', '  655360 bytes free'] };
    return {
      out: [
        `Volume ${BRAND.game}   created 06-14-1993 9:41p`,
        '',
        '3 lost allocation units found in 3 chains.',
        'Convert lost chains to files (Y/N)?',
      ],
      pending: 'chkdsk',
    };
  }
  if (cmd === 'MEM') {
    if (sw('C') || sw('D') || sw('P')) {
      return {
        out: [
          'Modules using memory below 1 MB:',
          '',
          '  Name        Total   =  Conventional',
          '  --------  --------    ------------',
          `  ${pad(BRAND.prefix + 'DOS', 10)}  19,456       19,456`,
          '  COMMAND      3,584        3,584',
          '  GHOST        1,993        1,993   (not loaded by anyone)',
          '  Free       630,327      630,327',
        ],
      };
    }
    return { out: ['  655360 bytes total conventional memory', '  630327 bytes available', '', '  (Something is resident. MEM /C for details.)'] };
  }
  if (cmd === 'GHOST' || upper === 'GHOST.COM') return { out: gemById('ghost').text, gem: 'ghost' };
  if (cmd === 'HELLO' || cmd === 'HI') {
    return { out: ctx.found.includes('ghost') ? ['HELLO.', 'YOU CAME BACK.'] : ['Bad command or file name', '(...but something in memory twitched.)'] };
  }
  if (cmd === 'XYZZY' || cmd === 'PLUGH') {
    return ctx.xyzzy >= 1 ? { out: gemById('xyzzy').text, gem: 'xyzzy', xyzzy: true } : { out: ['Nothing happens.'], xyzzy: true };
  }
  if (cmd === 'FORMAT') {
    const drive = /^([A-Z]):?/i.exec(arg.trim())?.[1]?.toUpperCase();
    if (!drive) return { out: ['Required parameter missing'] };
    return { out: ['WARNING: ALL DATA ON NON-REMOVABLE DISK', `DRIVE ${drive}: WILL BE LOST!`, 'Proceed with Format (Y/N)?'], pending: 'format' };
  }
  if (cmd === 'GEMS' || cmd === 'TREASURE') return { out: gemsLog(ctx.found) };
  if (/^(DEL|ERASE)$/.test(cmd) && /^GEMS(\.LOG)?$/.test(a)) {
    return { out: ['1 file deleted. Everything you recovered is lost again.'], resetGems: true };
  }
  if (/^(DEL|ERASE|DELTREE|RD|RMDIR)$/.test(cmd)) return { out: ['Access denied. The files are locked in.'] };
  if (cmd === 'EXIT' || cmd === 'QUIT') return { out: ['There is no EXIT. Finding one is the game.'] };
  if (cmd === 'WIN' || cmd === 'WINDOWS') return { out: ['Bad command or file name.', 'This PC came with something else. Look closer, in the game.'] };

  if (cmd === 'CD' || cmd === 'TYPE' || cmd === 'CHDIR' || cmd === 'MORE') {
    if (!arg) return { out: [cmd === 'CD' ? `C:\\${BRAND.game}` : 'Required parameter missing'] };
    if (cmd !== 'CD') {
      const s = readSecret(a, ctx);
      if (s) return s;
    } else if (/^FOUND(\.000)?$/.test(a)) {
      return { out: ctx.recovered ? ['(Use TYPE FOUND.000\\FILE0000.CHK to read one.)', ...foundDir()] : ['Invalid directory'] };
    }
    const to = pageFor(arg);
    if (to === '/play/') return { out: [`Loading ${BRAND.game}...`], play: true };
    return to ? { out: [], go: to } : { out: [cmd === 'CD' ? 'Invalid directory' : 'File not found'] };
  }

  // A file name on its own opens it.
  const s = /\.(TXT|CHK|LOG)$/.test(upper) ? readSecret(clean(upper), ctx) : null;
  if (s) return s;
  const to = pageFor(cmd);
  if (to && !arg) return to === '/play/' ? { out: [`Loading ${BRAND.game}...`], play: true } : { out: [], go: to };
  return { out: ['Bad command or file name', 'Type HELP for a list of commands.'] };
}
