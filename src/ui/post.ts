// The power-on sequence of an early-90s 486, screen by screen: the video
// card's BIOS, the main BIOS memory count, the system configuration table,
// then DOS loading its drivers from CONFIG.SYS and AUTOEXEC.BAT.
// All names are made up (see brand.ts); no real brands.

/** One step: clear the screen, print lines, count memory, or pause. */
export type PostStep =
  | { cls: true }
  | { line: string; kind?: 'text' | 'dim' | 'sys'; wait?: number; /** DEL opens SETUP from here until the screen clears. */ del?: true }
  | { waitKey: true }
  | { count: { prefix: string; to: number; suffix: string; step: number } }
  | { pad: { keep: number } }
  | { wait: number }
  | { sfx: 'beep' | 'floppy' | 'seek' | 'cdrom'; ms?: number; from?: number };

import type { Bios } from '../profile';
import { BRAND as B } from '../brand';

export const EXT_KB = 3456;
export const TOTAL_KB = 640 + EXT_KB;

function configBox(cols: number): string[] {
  const left: [string, string][] = [
    ['Main Processor', '80486DX2'],
    ['Numeric Processor', 'Present'],
    ['Floppy Drive A:', '1.44 MB, 3½"'],
    ['Floppy Drive B:', '1.2 MB, 5¼"'],
    ['Display Type', 'VGA/PGA/EGA'],
    [`${B.bios} Date`, '11/11/92'],
  ];
  const right: [string, string][] = [
    ['Base Memory Size', '640 KB'],
    ['Ext. Memory Size', `${EXT_KB} KB`],
    ['Hard Disk C: Type', '47'],
    ['Hard Disk D: Type', 'None'],
    ['Serial Port(s)', '3F8,2F8'],
    ['Parallel Port(s)', '378'],
  ];
  const cell = ([k, v]: [string, string], w: number) => ` ${k.padEnd(17)} : ${v}`.padEnd(w);

  if (cols >= 78) {
    const L = 37, R = 37, W = L + R + 1;
    const title = ` ${B.bios} System Configuration (C) 1985-1992, ${B.company} Inc.`;
    return [
      `╔${'═'.repeat(W)}╗`,
      `║${title.padEnd(W)}║`,
      `╟${'─'.repeat(L)}┬${'─'.repeat(R)}╢`,
      ...left.map((l, i) => `║${cell(l, L)}│${cell(right[i], R)}║`),
      `╚${'═'.repeat(L)}╧${'═'.repeat(R)}╝`,
    ];
  }
  // Narrow screens (phones): one column.
  const W = Math.min(cols - 2, 36);
  const c2 = ([k, v]: [string, string]) => ` ${k.padEnd(17)}: ${v}`.slice(0, W).padEnd(W);
  return [
    `╔${'═'.repeat(W)}╗`,
    `║${` ${B.bios} System Configuration`.slice(0, W).padEnd(W)}║`,
    `╟${'─'.repeat(W)}╢`,
    ...[...left, ...right].map((l) => `║${c2(l)}║`),
    `╚${'═'.repeat(W)}╝`,
  ];
}

function mouseBox(cols: number): string[] {
  const W = Math.min(cols - 4, 40);
  const mid = (t: string) => {
    const s = t.slice(0, W);
    const l = Math.floor((W - s.length) / 2);
    return `  │${' '.repeat(l)}${s}${' '.repeat(W - l - s.length)}│`;
  };
  return [
    `  ┌${'─'.repeat(W)}┐`,
    mid(`${B.maker} Mouse Driver (Version 10.43)`),
    mid(`Copyright 1988-1998 ${B.company}`),
    `  └${'─'.repeat(W)}┘`,
  ];
}

function videoBios(wide: boolean): PostStep[] {
  return [
    { cls: true },
    { line: wide ? `${B.prefix} VGA BIOS EG-100C Ver 1.41` : `${B.prefix} VGA BIOS Ver 1.41` },
    { line: '512K DRAM, VGA MODE', kind: 'sys' },
    { line: '' },
    { line: wide ? `Copyright (c) 1988, 1989 ${B.maker} Video Systems Inc.` : `Copyright (c) 1988, 1989\n${B.maker} Video Systems Inc.` },
    { wait: 1300 },
  ];
}

/** The whole power-on sequence, laid out for a screen `cols` characters wide. */
export function postSteps(cols: number, bios: Bios): PostStep[] {
  const wide = cols >= 60;
  const quick = bios.quickPost;
  return [
    // 1. The video card wakes up first (Quick POST skips straight past it).
    ...(quick ? [] : videoBios(wide)),

    // 2. Main BIOS: one beep, count the memory.
    { cls: true },
    { sfx: 'beep' },
    { line: wide ? `${B.bios} (C)1992 ${B.company} Inc.,` : `${B.bios} (C)1992` },
    { line: 'L753 08/08/93' },
    { line: '' },
    { count: { prefix: '', to: TOTAL_KB, suffix: 'KB OK', step: quick ? 1024 : 64 } },
    { line: '' },
    { line: wide ? 'Hit <DEL>, if you want to run SETUP' : 'Hit <DEL> to run SETUP', del: true },
    // Both floppy drives check themselves: brrrt... brrrt.
    ...(bios.floppySeek ? [{ sfx: 'floppy' }, { sfx: 'floppy', from: 1200 }, { wait: 2300 }] as PostStep[] : [{ wait: 1600 }]),
    { pad: { keep: 2 } },
    { line: `(C) ${B.company} Inc.,`, kind: 'dim' },
    { line: wide ? `51-0102-001199-00101111-111192-${B.prefix}486-H` : `51-0102-001199-${B.prefix}486-H`, kind: 'dim', wait: 700 },

    // 3. The configuration table, while the hard disk finds the boot sector.
    { cls: true },
    { sfx: 'seek', ms: 700 },
    ...configBox(cols).map((l): PostStep => ({ line: l, kind: 'sys' })),
    { line: '' },
    { line: '66MHz DX2 CPU' },
    { line: 'FAST A20 GATE ENABLE', wait: 500 },
    // Boot Sequence A,C: it tries the floppy first, and there's no disk in it.
    ...(bios.bootFromA ? [
      { sfx: 'floppy' },
      { wait: 1000 },
      { line: '' },
      { line: 'Non-System disk or disk error' },
      { line: wide ? 'Replace and strike any key when ready' : 'Replace and strike any key' },
      { waitKey: true },
      { line: '' },
    ] as PostStep[] : []),
    { sfx: 'seek', ms: 1100 },
    { line: `Starting ${B.dos}...`, wait: 1100 },
    { line: '' },

    // 4. CONFIG.SYS and AUTOEXEC.BAT load their drivers.
    { line: wide ? 'HIMEM is testing extended memory...' : 'HIMEM testing memory...', wait: 700 },
    { sfx: 'seek', ms: 300 },
    { line: '' },
    { line: wide ? `${B.prefix} IDE CD-ROM device driver Version 1.53 (06/10/1996)` : `${B.prefix} IDE CD-ROM driver V1.53` },
    { line: wide ? `Copyright (C) ${B.company} Ltd. 1994,1995,1996` : `(C) ${B.company} 1994-96` },
    { sfx: 'cdrom' },
    { wait: 900 },
    { line: '1 drive(s) detected' },
    { line: wide ? '  unit 0, SLAVE , IRQ 14, I/O address 0x01F0' : '  unit 0, SLAVE, IRQ 14', wait: 300 },
    { sfx: 'seek', ms: 400 },
    { line: `${B.prefix}CDEX Version 2.23` },
    { line: wide ? `Copyright (C) ${B.company} 1986-1993. All rights reserved.` : `(C) ${B.company} 1986-1993.` },
    { line: wide ? `        Drive D: = Driver ${B.prefix}CD01 unit 0` : `  Drive D: = ${B.prefix}CD01 unit 0`, wait: 300 },
    { line: '' },
    { line: wide ? 'MODE prepare code page function completed' : 'MODE prepare code page: done', wait: 200 },
    { line: '' },
    { line: wide ? 'MODE select code page function completed' : 'MODE select code page: done', wait: 200 },
    { sfx: 'seek', ms: 300 },
    { line: 'SoundMaster Init Version 2.1', wait: 300 },
    { sfx: 'seek', ms: 400 },
    { line: '' },
    ...mouseBox(cols).map((l): PostStep => ({ line: l, kind: 'sys' })),
    { line: '' },
    { line: wide ? 'Mouse installed on COM1: (Port 3F8 IRQ 04)' : 'Mouse installed on COM1:', wait: 300 },
    { line: '' },
  ];
}
