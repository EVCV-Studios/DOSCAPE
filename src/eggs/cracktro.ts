// The crack intro before Disk 0 (src/disk0.ts): THE NIGHT SHIFT's logo, a starfield, a sine-wave
// scroller and a looping chiptune, until a key or a tap starts the level. All made up: the crew,
// its members and the greetings belong to the game's own world (the night shift at LOCK SYSTEMS).
// Pure functions and data only; the screen is src/ui/eggs/cracktro.ts.

/** THE NIGHT SHIFT, in box-drawing letters. 27 columns, so it fits a phone's 40. */
export const LOGO: readonly string[] = [
  '         T  H  E',
  '╔╗╔╦╔═╗╦ ╦╔╦╗ ╔═╗╦ ╦╦╔═╗╔╦╗',
  '║║║║║ ╦╠═╣ ║  ╚═╗╠═╣║╠╣  ║ ',
  '╝╚╝╩╚═╝╩ ╩ ╩  ╚═╝╩ ╩╩╚   ╩ ',
];

export const PRESENTS = 'PROUDLY PRESENTS:  UNIT 7';

/** What the scroller says, end to end, before it loops. */
export const SCROLL_TEXT = [
  'THE NIGHT SHIFT PROUDLY PRESENTS ... UNIT 7 ... THE LEVEL THEY LEFT OFF THE RELEASE, PUT BACK BY US',
  'CRACKED BY MOTHBALL ... INTRO BY LANTERN ... MUSIC BY DOT ... SUPPLIED BY NIGHTJAR',
  'GREETINGS TO TUMBLER AND THE KEYHOLE BBS, TO THE PORTERS OF THE MERIDIAN, TO BADGER IN HIS CASTLE, AND TO EVERYONE STILL AWAKE',
  'NO GREETINGS TO THE LOCKDOWN',
  'PRESS ANY KEY TO START ...',
].join(' ... ') + ' ... ';

/** Rows the sine-wave scroller moves through. */
export const WAVE_ROWS = 3;

/**
 * One frame of the scroller: `WAVE_ROWS` lines of `width` characters. `offset` is how many characters
 * have scrolled past (it loops); each letter rides a long, slow sine wave (it moves at half the text's
 * speed), so the line ripples as it goes and the words stay readable.
 */
export function scrollerRows(text: string, offset: number, width: number, phase = offset / 2): string[] {
  const rows = Array.from({ length: WAVE_ROWS }, () => Array<string>(width).fill(' '));
  const n = text.length;
  if (!n || width <= 0) return rows.map((r) => r.join(''));
  const start = ((Math.floor(offset) % n) + n) % n;
  for (let x = 0; x < width; x++) {
    const ch = text[(start + x) % n];
    const y = Math.round((WAVE_ROWS - 1) / 2 + Math.sin((x + phase) / 7) * ((WAVE_ROWS - 1) / 2));
    rows[Math.max(0, Math.min(WAVE_ROWS - 1, y))][x] = ch;
  }
  return rows.map((r) => r.join(''));
}

/** Put `text` in the middle of a line `width` wide (cut if it is wider). */
export const centre = (text: string, width: number): string => {
  const t = text.slice(0, width);
  const left = Math.max(0, Math.floor((width - t.length) / 2));
  return (' '.repeat(left) + t).padEnd(width);
};

// ── The tune ──────────────────────────────────────────────────────────────
// 32 rows, looping, at 8 rows a second: an A minor arpeggio, a bass and a short lead. Note names as
// BLIPTRAK writes them ("A3", "C#4"), so its freq() plays them. null is a rest.

export const TUNE_RATE = 8;
export type Voice = 'square' | 'triangle' | 'sawtooth';
export const TUNE_VOICES: readonly Voice[] = ['square', 'triangle', 'sawtooth'];

const arp = (a: string, b: string, c: string) => [a, b, c, b, a, b, c, b];
const bar = (n: string) => [n, null, n, null, n, null, n, n];

export const TUNE: readonly (string | null)[][] = [
  // Lead
  ['E5', null, null, 'D5', 'C5', null, 'D5', null, 'E5', null, 'A5', null, 'G5', null, 'E5', null,
    'F5', null, null, 'E5', 'D5', null, 'C5', null, 'E5', null, null, null, null, null, null, null],
  // Bass
  [...bar('A2'), ...bar('A2'), ...bar('F2'), ...bar('E2')],
  // Arpeggio
  [...arp('A3', 'C4', 'E4'), ...arp('A3', 'C4', 'E4'), ...arp('F3', 'A3', 'C4'), ...arp('E3', 'G#3', 'B3')],
];

export const TUNE_ROWS = 32;
