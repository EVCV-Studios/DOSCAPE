// C:\SOUND\BLIPTRAK.EXE: a music tracker, the kind every bedroom musician had (see "Going fully retro"
// in docs/CHEATS-PLAN.md). Four channels scroll past as the tune plays. Our own tunes, all of them.
// The secret: in VEGPATCH.BLP the lead's note names spell a toy's code, and the sample names, as on
// many old tracker songs, carry the message that says so. It can be read with the sound off.
// Pure: the songs and how a row looks. Playing them is src/ui/eggs/tracker.ts.

export const TRACKER_NAME = 'BLIPTRAK 1.3';
export const CHANNELS = 4;
/** Each channel's voice: lead, bass, chords and drums. */
export const VOICES: readonly ('square' | 'triangle' | 'sawtooth' | 'noise')[] = ['square', 'triangle', 'sawtooth', 'noise'];

export interface Song {
  /** The file in C:\SOUND. */
  file: string;
  title: string;
  /** Rows a second. */
  rate: number;
  /** Sample names, numbered from 01. The first four are the channels' voices; the rest only carry words. */
  samples: string[];
  /** [channel][row]: a note such as C4 or F#5, or null. Every channel has the same number of rows. */
  chans: (string | null)[][];
}

/** One channel: a note at each row given, nothing elsewhere. */
function chan(rows: number, notes: string): (string | null)[] {
  const out: (string | null)[] = Array.from({ length: rows }, () => null);
  for (const pair of notes.trim().split(/\s+/)) {
    const [at, note] = pair.split(':');
    out[Number(at)] = note;
  }
  return out;
}

const KIT = '0:C2 4:F#5 8:D3 12:F#5 16:C2 20:F#5 24:D3 28:F#5 30:F#5';

export const SONGS: readonly Song[] = [
  {
    file: 'DISKSWAP.BLP',
    title: 'Disk Swap Shuffle',
    rate: 8,
    samples: ['square', 'bass', 'arp', 'kit', 'greetz to', 'BISCUIT CARTEL'],
    chans: [
      chan(32, '0:E5 2:G5 4:C6 6:G5 8:A5 10:G5 12:E5 14:D5 16:E5 18:G5 20:A5 22:C6 24:D6 26:C6 28:A5 30:G5'),
      chan(32, '0:C3 2:C4 4:C3 6:C4 8:A2 10:A3 12:A2 14:A3 16:F2 18:F3 20:F2 22:F3 24:G2 26:G3 28:G2 30:G3'),
      chan(32, '1:G4 5:G4 9:E4 13:E4 17:A4 21:A4 25:B4 29:B4'),
      chan(32, KIT),
    ],
  },
  {
    file: 'RAINY.BLP',
    title: 'Rainy Tuesday',
    rate: 5,
    samples: ['flute', 'bass', 'pad', 'brush', 'no fish today', 'made in 1993'],
    chans: [
      chan(32, '0:A4 4:C5 6:B4 8:A4 12:E4 16:F4 20:E4 22:D4 24:E4'),
      chan(32, '0:A2 8:F2 16:D3 24:E2'),
      chan(32, '0:E4 8:C4 16:F4 24:G#4'),
      chan(32, '4:F#5 12:F#5 20:F#5 28:F#5'),
    ],
  },
  {
    file: 'VEGPATCH.BLP',
    title: 'Veg Patch',
    rate: 6,
    samples: ['lead', 'bass', 'stabs', 'drums', 'read the lead', 'then TRAINER it'],
    chans: [
      // The code: C A B B A G E.
      chan(32, '0:C5 4:A4 8:B4 10:B4 12:A4 16:G4 20:E4'),
      chan(32, '0:C3 4:C3 8:G2 12:G2 16:A2 20:A2 24:F2 28:G2'),
      chan(32, '2:E4 6:E4 10:D4 14:D4 18:C4 22:C4 26:A3 30:B3'),
      chan(32, KIT),
    ],
  },
];

export const NOTE = /^([A-G])(#?)([0-8])$/;
const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** A note's pitch in Hz, with A4 at 440. */
export function freq(note: string): number {
  const m = NOTE.exec(note);
  if (!m) return 0;
  const n = SEMI[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) + 1) * 12; // MIDI number
  return 440 * 2 ** ((n - 69) / 12);
}

/** One cell as a tracker shows it: "C-4 01", "F#5 04", or "--- ..". */
export function cell(note: string | null, chanIndex: number): string {
  const m = note ? NOTE.exec(note) : null;
  if (!m) return '--- ..';
  return `${m[1]}${m[2] || '-'}${m[3]} ${String(chanIndex + 1).padStart(2, '0')}`;
}

export const hex = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');

/** One row of the pattern: "00 C-5 01|--- ..|...", 30 characters, narrow enough for a phone. */
export const rowLine = (s: Song, r: number) => `${hex(r)} ${s.chans.map((c, i) => cell(c[r], i)).join('|')}`;

export const rowsOf = (s: Song) => s.chans[0].length;

/** The song's header: name, speed and sample list, two samples a line. */
export function headerLines(s: Song, index: number): string[] {
  const names = s.samples.map((n, i) => `${String(i + 1).padStart(2, '0')} ${n}`);
  const out = [`${s.file}  ${index + 1}/${SONGS.length}`, `"${s.title}"  ${s.rate * 15} BPM`, ''];
  for (let i = 0; i < names.length; i += 2) out.push(`${names[i].padEnd(17)}${names[i + 1] ?? ''}`);
  return out;
}

/** The lead channel's notes in order, as letters (the sharp sign dropped): what a careful listener writes down. */
export const leadLetters = (s: Song) => s.chans[0].filter((n): n is string => !!n).map((n) => n[0]).join('');

/** PIANO KEYS (the CABBAGE toy): the note a typed key plays. A to G play themselves; anything else lands on a note of C major. */
export function keyNote(ch: string): string | null {
  const c = ch.toUpperCase();
  if (!c || c === ' ') return null;
  if (/[A-G]/.test(c)) return `${c}4`;
  const scale = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  return `${scale[c.charCodeAt(0) % 7]}5`;
}
