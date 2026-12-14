// LOCKBIOS SETUP: the screen you get by pressing DEL while the PC starts.
// A hidden extra. Three settings really do something (BIOS FEATURES):
// a quicker boot, the floppy drive check, and trying drive A: first.
// Everything else is there to look the part.

import type { Menu, Page, Item } from './menu';
import { BIOS_DEFAULTS, type Bios } from '../profile';
import { TOTAL_KB, EXT_KB } from './post';
import { BRAND as B } from '../brand';

export interface SetupCtx {
  menu: Menu;
  /** The saved settings. SETUP edits a copy until SAVE & EXIT. */
  bios: Bios;
  save(b: Bios): void;
  /** Leave SETUP and carry on booting. */
  done(): void;
}

const en = (b: boolean) => (b ? 'Enabled ' : 'Disabled');
const back = (m: Menu): Item => ({ label: 'Return to main menu', act: () => m.back(), info: () => 'Esc : Quit' });

function yesNo(c: SetupCtx, title: string, q: string, yes: () => void): Page {
  return {
    title, body: () => [q],
    items: () => [
      { label: 'N', act: () => c.menu.back() },
      { label: 'Y', act: yes },
    ],
  };
}

function msg(c: SetupCtx, title: string, lines: string[]): Page {
  return { title, body: () => lines, items: () => [{ label: 'Press ENTER to continue', act: () => c.menu.back() }] };
}

export function setupMain(c: SetupCtx): Page {
  const b: Bios = { ...c.bios };
  const m = c.menu;
  const leave = (saveIt: boolean) => {
    if (saveIt) c.save({ ...b });
    m.close();
    c.done();
  };
  return {
    title: `${B.bios} SETUP UTILITIES`,
    back: () => m.open(yesNo(c, 'QUIT', 'Quit without saving (Y/N)?', () => leave(false))),
    body: () => [`(C) 1992 ${B.company} Inc.`, 'All Rights Reserved'],
    items: () => [
      { label: 'STANDARD CMOS SETUP', info: () => 'Time, Date, Hard Disk Type...', act: () => m.open(cmosPage(c)) },
      { label: 'BIOS FEATURES SETUP', info: () => 'Boot speed, floppy check, boot order', act: () => m.open(featuresPage(c, b)) },
      { label: 'CHIPSET FEATURES SETUP', info: () => 'Memory timing and cache', act: () => m.open(chipsetPage(c)) },
      { label: 'POWER MANAGEMENT SETUP', info: () => 'Green PC power saving', act: () => m.open(powerPage(c)) },
      {
        label: 'LOAD SETUP DEFAULTS', info: () => 'Put every setting back to the factory values',
        act: () => m.open(yesNo(c, 'LOAD SETUP DEFAULTS', 'Load Setup Defaults (Y/N)?', () => { Object.assign(b, BIOS_DEFAULTS); m.back(); })),
      },
      {
        label: 'SUPERVISOR PASSWORD', info: () => 'Lock SETUP with a password',
        act: () => m.open({
          title: 'SUPERVISOR PASSWORD', body: () => ['Enter Password, then ENTER.'],
          input: {
            label: 'Enter Password:', max: 8, value: '', allowed: /^[A-Z0-9]$/,
            done: () => m.open(msg(c, 'SUPERVISOR PASSWORD', [
              'PASSWORD DISABLED !!!', '', 'Nothing in this machine is worth locking.',
              'Last trainer code used: KAZOO',
            ]), true),
          },
          items: () => [],
        }),
      },
      { label: 'IDE HDD AUTO DETECTION', info: () => 'Look for hard disks', act: () => m.open(hddPage(c)) },
      {
        label: 'SAVE & EXIT SETUP', info: () => 'F10 : Save & Exit Setup',
        act: () => m.open(yesNo(c, 'SAVE & EXIT', 'SAVE to CMOS and EXIT (Y/N)?', () => leave(true))),
      },
      {
        label: 'EXIT WITHOUT SAVING', info: () => 'Esc : Quit',
        act: () => m.open(yesNo(c, 'EXIT', 'Quit without saving (Y/N)?', () => leave(false))),
      },
    ],
  };
}

function cmosPage(c: SetupCtx): Page {
  return {
    title: 'STANDARD CMOS SETUP',
    body: () => {
      const d = new Date();
      const p2 = (n: number) => String(n).padStart(2, '0');
      const day = d.toLocaleDateString('en-GB', { weekday: 'short' });
      return [
        `Date (mm:dd:yy) : ${day} ${p2(d.getMonth() + 1)}:${p2(d.getDate())}:93`,
        `Time (hh:mm:ss) : ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`,
        '',
        'HARD DISKS   TYPE  SIZE  CYLS HEAD SECT',
        'Primary Mstr  47   420M  1010  16   51',
        'Primary Slv   CD-ROM',
        '',
        'Drive A : 1.44M, 3.5 in.',
        'Drive B : 1.2M , 5.25 in.',
        'Video   : EGA/VGA',
        'Halt On : All Errors',
        '',
        `Base Memory     :    640K`,
        `Extended Memory : ${String(EXT_KB).padStart(6)}K`,
        `Total Memory    : ${String(TOTAL_KB).padStart(6)}K`,
      ];
    },
    items: () => [back(c.menu)],
  };
}

function featuresPage(c: SetupCtx, b: Bios): Page {
  const set = (k: keyof Bios): Item['cycle'] => () => { b[k] = !b[k]; };
  return {
    title: 'BIOS FEATURES SETUP',
    body: () => ['ENTER or ←→ to change. Changes are kept when you SAVE & EXIT.'],
    items: () => [
      { label: 'Virus Warning', value: () => 'Disabled', disabled: () => true },
      { label: 'CPU Internal Cache', value: () => 'Enabled ', disabled: () => true },
      {
        label: 'Quick Power On Self Test', value: () => en(b.quickPost), cycle: set('quickPost'),
        info: () => 'Enabled: skips the slow checks, so the PC starts faster.',
      },
      {
        label: 'Boot Up Floppy Seek', value: () => en(b.floppySeek), cycle: set('floppySeek'),
        info: () => 'Check the floppy drives at power on (brrrt, brrrt).',
      },
      {
        label: 'Boot Sequence', value: () => (b.bootFromA ? 'A,C' : 'C,A'), cycle: set('bootFromA'),
        info: () => 'Which drive to start from first. There is no disk in drive A:...',
      },
      { label: 'Boot Up NumLock Status', value: () => 'On      ', disabled: () => true },
      back(c.menu),
    ],
  };
}

function chipsetPage(c: SetupCtx): Page {
  return {
    title: 'CHIPSET FEATURES SETUP',
    body: () => [
      'Auto Configuration      : Enabled',
      'DRAM Read Wait State    : 1 W/S',
      'DRAM Write Wait State   : 0 W/S',
      'Cache Read Hit Burst    : 3-1-1-1',
      'Cache Write Hit Wait    : 0 W/S',
      'ISA Bus Clock           : 8.33 MHz',
      'Video BIOS Shadow       : Enabled',
      '',
      'These were set at the factory. Best left alone.',
    ],
    items: () => [back(c.menu)],
  };
}

function powerPage(c: SetupCtx): Page {
  return {
    title: 'POWER MANAGEMENT SETUP',
    body: () => [
      'Power Management        : Disabled',
      'Video Off Option        : Susp,Stby -> Off',
      'Doze Timer              : Disabled',
      'Standby Timer           : Disabled',
      'Suspend Timer           : Disabled',
      'HDD Standby Timer       : Disabled',
      '',
      'This machine never sleeps. Neither does whoever is watching it.',
    ],
    items: () => [back(c.menu)],
  };
}

function hddPage(c: SetupCtx): Page {
  return {
    title: 'IDE HDD AUTO DETECTION',
    body: () => [
      'HARD DISK  TYPE  SIZE  CYLS HEAD SECT',
      'Primary Master:',
      `  ${B.prefix}DISK LD-420A`,
      '           47    420M  1010  16   51',
      '',
      'Primary Slave: CD-ROM (no disk type)',
      'Secondary Master: None',
      'Secondary Slave: None',
    ],
    items: () => [
      { label: 'Accept', act: () => c.menu.open(msg(c, 'IDE HDD AUTO DETECTION', ['Drive C: accepted. (It was already set.)']), true) },
      back(c.menu),
    ],
  };
}
