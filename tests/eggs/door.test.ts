import { describe, it, expect } from 'vitest';
import {
  doorEnter, doorStep, doorPrompt, fixDoor, newDoor, roomKind, guestAt, topPorters, untilNextNight,
  ROOMS, TOP_FLOOR, TURNS_PER_NIGHT, WRONG_COST, GUESTS, type DoorState,
} from '../../src/eggs/door';
import { bbsStart, bbsStep } from '../../src/eggs/bbs';
import { newProfile, fixProfile, exportCode, importCode } from '../../src/profile';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 16, 20, 0); // 8pm UTC
/** A floor and a door count where the next door is an empty room, so a turn costs exactly one. */
function emptySpot(): { floor: number; room: number } {
  for (let f = 1; f < TOP_FLOOR; f++) for (let r = 1; r <= ROOMS; r++) if (roomKind(f, r) === 'empty') return { floor: f, room: r - 1 };
  throw new Error('no empty room');
}
const txt = (r: { lines: { text: string }[] }) => r.lines.map((l) => l.text).join('\n');

/** Plays with the right manners until Room 4, a new night whenever the lamp goes out. */
function climb(): { nights: number; d: DoorState; seen: string[] } {
  let now = T0;
  let d = doorEnter(newDoor(), now).door;
  const seen: string[] = [];
  for (let i = 0; i < 2000; i++) {
    if (d.done) return { nights: d.nights, d, seen };
    if (d.pending) {
      const g = guestAt(d.floor, d.room + 1);
      d = doorStep(d, g.noticed ? 'B' : 'S', now).door;
      continue;
    }
    if (d.turns === 0) { now += DAY; d = doorEnter(d, now).door; continue; }
    const r = doorStep(d, d.room >= ROOMS && d.floor < TOP_FLOOR ? 'U' : 'O', now);
    seen.push(txt(r));
    d = r.door;
  }
  throw new Error('never reached Room 4');
}

describe('THE MERIDIAN: the hotel', () => {
  it('every floor has exactly one way to a key, before the stairwell', () => {
    for (let f = 1; f <= TOP_FLOOR; f++) {
      const kinds = Array.from({ length: ROOMS }, (_, i) => roomKind(f, i + 1));
      expect(kinds.filter((k) => k === 'key' || k === 'guest-key'), `floor ${f}`).toHaveLength(1);
    }
    expect(roomKind(TOP_FLOOR, ROOMS)).toBe('room4');
  });
  it('both kinds of guest turn up, and the hotel is the same for everyone', () => {
    expect(GUESTS.some((g) => g.noticed)).toBe(true);
    expect(GUESTS.some((g) => !g.noticed)).toBe(true);
    expect(roomKind(5, 2)).toBe(roomKind(5, 2));
    expect(guestAt(3, 1)).toBe(guestAt(3, 1));
  });
});

describe('THE MERIDIAN: playing', () => {
  it('can be climbed to Room 4, over several nights', () => {
    const { nights, d, seen } = climb();
    expect(d.done).toBe(1);
    expect(d.best).toBe(TOP_FLOOR);
    expect(d.floor).toBe(1); // a new shift
    expect(nights).toBeGreaterThanOrEqual(4); // a turn-a-day game, not an afternoon
    expect(nights).toBeLessThanOrEqual(12);
    expect(seen.join('\n')).toContain('ROOM 4');
  });
  it('the turns come back at UTC midnight, not before', () => {
    let d = doorEnter(newDoor(), T0).door;
    expect(d.nights).toBe(1);
    d = { ...d, ...emptySpot(), turns: 0 };
    const out = doorStep(d, 'O', T0 + 60_000);
    expect(out.door.turns).toBe(0);
    expect(txt(out)).toMatch(/next shift starts in 3h 59m/);
    const later = doorStep(d, 'O', Date.UTC(2026, 11, 17, 0, 1));
    expect(later.door.nights).toBe(2);
    expect(later.door.turns).toBe(TURNS_PER_NIGHT - 1);
    expect(txt(later)).toContain('Midnight');
  });
  it('the stairs need the end of the corridor and a key', () => {
    const d = doorEnter(newDoor(), T0).door;
    expect(txt(doorStep(d, 'U', T0))).toContain('Open the doors first');
    const end = { ...d, room: ROOMS, keys: 0 };
    expect(txt(doorStep(end, 'U', T0))).toContain('locked');
    const up = doorStep({ ...end, keys: 1 }, 'U', T0).door;
    expect(up).toMatchObject({ floor: 2, room: 0, keys: 0, best: 2, turns: TURNS_PER_NIGHT - 1 });
  });
  it('a wrong choice with a guest costs turns, and still moves on', () => {
    // Find a guest room.
    let f = 1, r = 1;
    outer: for (f = 1; f < TOP_FLOOR; f++) for (r = 1; r <= ROOMS; r++) if (roomKind(f, r).startsWith('guest')) break outer;
    const d: DoorState = { ...doorEnter(newDoor(), T0).door, floor: f, room: r - 1, pending: true };
    const g = guestAt(f, r);
    const wrong = doorStep(d, g.noticed ? 'S' : 'B', T0).door;
    const right = doorStep(d, g.noticed ? 'B' : 'S', T0).door;
    expect(wrong.turns).toBe(d.turns - WRONG_COST);
    expect(right.turns).toBe(d.turns);
    expect(wrong.room).toBe(r);
    expect(right.room).toBe(r);
    expect(wrong.keys).toBe(right.keys); // a key guest gives the key either way
    expect(wrong.pending || right.pending).toBe(false);
  });
  it('a waiting guest blocks everything but a bow or a slip, and survives leaving', () => {
    const d: DoorState = { ...doorEnter(newDoor(), T0).door, pending: true };
    expect(doorStep(d, 'O', T0).door.pending).toBe(true);
    expect(doorPrompt(d)).toContain('B,S');
    expect(txt(doorEnter(d, T0))).toContain('Bow (B) or slip past (S)?');
  });
  it('top porters places the player by their best floor', () => {
    const lines = topPorters({ ...newDoor(), best: 9 }, 'ZOE').map((l) => l.text);
    const at = (h: string) => lines.findIndex((l) => l.includes(h));
    expect(at('ZOE')).toBeGreaterThan(at('LANTERN'));
    expect(at('ZOE')).toBeLessThan(at('MOTHBALL'));
  });
  it('the status line fits a phone, on every floor and door', () => {
    for (let f = 1; f <= TOP_FLOOR; f++) for (let r = 0; r <= ROOMS; r++) {
      const sys = doorStep({ ...newDoor(), night: '2026-12-16', floor: f, room: r, keys: 12, turns: 22 }, '?', T0).lines.find((l) => l.kind === 'sys')!;
      expect(sys.text.length, sys.text).toBeLessThanOrEqual(40);
    }
  });
  it('says when the lamp goes out on the last turn', () => {
    const d = { ...doorEnter(newDoor(), T0).door, ...emptySpot(), turns: 1 };
    expect(txt(doorStep(d, 'O', T0))).toContain('lamp gutters out');
  });
  it('untilNextNight counts to UTC midnight', () => {
    expect(untilNextNight(Date.UTC(2026, 0, 1, 23, 30))).toBe('30m');
    expect(untilNextNight(Date.UTC(2026, 0, 1, 0, 0))).toBe('24h 0m');
  });
  it('no line is wider than the screen', () => {
    const all = [...climb().seen, txt(doorStep(newDoor(), 'I', T0)), txt(doorEnter(newDoor(), T0)),
      txt({ lines: topPorters({ ...newDoor(), done: 3, best: 13 }, 'ABCDEFGHIJKL') })];
    for (const g of GUESTS) all.push(g.text.join('\n'));
    for (const l of all.join('\n').split('\n')) expect(l.length, l).toBeLessThanOrEqual(78);
  });
});

describe('THE MERIDIAN: the save', () => {
  it('old saves start on floor 1, junk is clamped, and it survives a save code', () => {
    const old = newProfile(0) as Partial<ReturnType<typeof newProfile>>;
    delete old.door;
    expect(fixProfile(old).door).toEqual(newDoor());
    expect(fixDoor({ floor: 99, room: -4, keys: 'x', turns: 1e9, night: 'soon', pending: 1, best: 2 }))
      .toMatchObject({ floor: TOP_FLOOR, room: 0, keys: 0, night: '', pending: false, best: TOP_FLOOR });
    const p = newProfile(0);
    p.door = { ...newDoor(), floor: 6, best: 7, keys: 1 };
    expect(importCode(exportCode(p, null))?.p.door).toMatchObject({ floor: 6, best: 7, keys: 1 });
  });
});

describe('THE MERIDIAN: on the board', () => {
  it('D lists the door, 1 opens it, Q comes back, G hangs up', () => {
    let s = bbsStart('ZOE').state;
    const ctx = { door: newDoor(), now: T0 };
    let r = bbsStep(s, 'd', ctx); s = r.state;
    expect(s.screen).toBe('doors');
    expect(txt(r)).toContain('THE MERIDIAN');
    r = bbsStep(s, '1', ctx); s = r.state;
    expect(s.screen).toBe('door');
    expect(r.door?.nights).toBe(1);
    r = bbsStep(s, 'o', { door: { ...r.door!, ...emptySpot() }, now: T0 });
    expect(r.door?.turns).toBe(TURNS_PER_NIGHT - 1);
    expect(bbsStep(s, 'q', ctx).state.screen).toBe('doors');
    expect(bbsStep(s, 'g', ctx).hangup).toBe(true);
  });
  it('the sysop explains the manners on the board', () => {
    const r = (() => { let s = bbsStart().state; s = bbsStep(s, 'm').state; s = bbsStep(s, '3').state; return bbsStep(s, '4'); })();
    expect(txt(r)).toContain('if a guest has');
  });
});
