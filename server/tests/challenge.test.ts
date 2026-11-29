import { describe, it, expect } from 'vitest';
import { World, DAY, T0 } from './helpers';
import { challengeFor, currentChallenge, MIN_MS_PER_MOVE, weekOf, weekStart } from '../src/challenge';
import { replayTranscript } from '../src/replay';
import { cleanup } from '../src/app';
import { chapterOf, startChapter } from '../../src/engine/chapters';
import { puzzleConfig, solvePuzzle, step } from '../../src/engine/game';
import { quizOf } from '../../src/engine/kinds';
import { questionsFor } from '../../src/engine/kinds/quiz';

/** A transcript that wins the chapter, the way the game's UI would record it: commands as typed, "#id" for a picture puzzle. */
function winningTranscript(chapter: number, seed: number): string[] {
  const s = startChapter(chapter, 0, seed);
  const ch = chapterOf(s)!;
  const out: string[] = [];
  for (const c of ch.solution) {
    if (typeof c === 'string') { out.push(c); step(s, c, 1000); }
    else if (puzzleConfig(s, c.solve)) { out.push(`#${c.solve}`); solvePuzzle(s, c.solve, 1000); }
    else { // the quiz: its answers are typed
      const quiz = quizOf(ch)!;
      while (s.mode === 'quiz') { const a = questionsFor(quiz, s.seed)[s.quizIndex].a[0]; out.push(a); step(s, a, 1000); }
    }
  }
  expect(s.mode, `the solution of chapter ${chapter} wins`).toBe('won');
  return out;
}

/** What the engine says about a transcript, for the numbers a client would send. */
const played = (chapter: number, seed: number, t: string[]) => replayTranscript(chapter, seed, t)!;

const score = (w: World, token: string, t: string[], extra: Record<string, unknown> = {}) => {
  const c = currentChallenge(w.clock.now);
  const r = played(c.chapter, c.seed, t);
  return w.post('/v1/challenge/score', { week: c.week, moves: r.moves, hints: r.hints, timeMs: r.moves * 1000 + 5000, transcript: t, ...extra }, { token });
};

describe('weeks, chapters and seeds', () => {
  it('names ISO weeks (UTC): the week belongs to the year of its Thursday', () => {
    expect(weekOf(T0)).toBe('2026-W49');
    expect(weekOf(Date.UTC(2026, 10, 29, 23, 59, 59))).toBe('2026-W48'); // Sunday night
    expect(weekOf(Date.UTC(2026, 10, 30, 0, 0, 0))).toBe('2026-W49');  // Monday 00:00
    expect(weekOf(Date.UTC(2026, 11, 31))).toBe('2026-W53');
    expect(weekOf(Date.UTC(2027, 0, 1))).toBe('2026-W53');
    expect(weekOf(Date.UTC(2027, 0, 4))).toBe('2027-W01');
    expect(weekOf(Date.UTC(2024, 11, 30))).toBe('2025-W01');
  });

  it('turns a week label back into its Monday, and refuses labels that are not weeks', () => {
    expect(weekStart('2026-W49')).toBe(Date.UTC(2026, 10, 30));
    expect(weekStart('2026-W53')).toBe(Date.UTC(2026, 11, 28));
    expect(weekStart('2027-W01')).toBe(Date.UTC(2027, 0, 4));
    for (const bad of ['2026-W54', '2027-W53', '2026-W00', '2026-49', 'nonsense', '', '2026-W1']) expect(weekStart(bad), bad).toBeNull();
  });

  it('is the same for everybody: chapter 1 and 2 take turns, the seed comes from the week', () => {
    const weeks = ['2026-W47', '2026-W48', '2026-W49', '2026-W50', '2026-W51', '2026-W52', '2026-W53', '2027-W01', '2027-W02'];
    const cs = weeks.map((w) => challengeFor(w)!);
    cs.forEach((c, i) => { if (i) expect(c.chapter, `${c.week} differs from ${cs[i - 1].week}`).not.toBe(cs[i - 1].chapter); });
    expect(new Set(cs.map((c) => c.chapter))).toEqual(new Set([1, 2]));
    for (const c of cs) {
      expect(Number.isInteger(c.seed) && c.seed >= 1 && c.seed <= 2_000_000_000).toBe(true);
      expect(challengeFor(c.week)).toEqual(c); // deterministic
    }
    expect(new Set(cs.map((c) => c.seed)).size).toBe(cs.length); // a different seed each week
    expect(challengeFor('2026-W49')).toMatchObject({ startsAt: Date.UTC(2026, 10, 30), endsAt: Date.UTC(2026, 11, 7) });
  });

  it('GET /v1/challenge/current gives { week, chapter, seed }', async () => {
    const w = new World();
    const r = await w.get('/v1/challenge/current');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, ...challengeFor('2026-W49')! });
    w.advance(7 * DAY);
    expect((await w.get('/v1/challenge/current')).json.week).toBe('2026-W50');
  });
});

describe('replaying a transcript with the game engine', () => {
  for (const week of ['2026-W49', '2026-W50']) {
    const c = challengeFor(week)!;
    it(`plays the winning run of ${week} (chapter ${c.chapter}, seed ${c.seed}) to a win`, () => {
      const t = winningTranscript(c.chapter, c.seed);
      expect(t.length).toBeGreaterThan(15);
      const r = replayTranscript(c.chapter, c.seed, t)!;
      expect(r.won).toBe(true);
      expect(r.moves).toBeGreaterThan(10);
      expect(r.hints).toBe(0);
    });
  }

  it('counts hints, ignores what comes after the win, and does not win on half a run', () => {
    const c = challengeFor('2026-W49')!;
    const t = winningTranscript(c.chapter, c.seed);
    const clean = played(c.chapter, c.seed, t);
    const withHints = played(c.chapter, c.seed, ['hint', 'hint', ...t]);
    expect(withHints).toMatchObject({ won: true, hints: 2, moves: clean.moves + 2 });
    expect(played(c.chapter, c.seed, [...t, 'look', 'hint'])).toEqual(clean);
    expect(played(c.chapter, c.seed, t.slice(0, -1)).won).toBe(false);
  });

  it('is the same game for the same seed, a different one for another layout', () => {
    // The same commands in the other layout (the seed picks one of three) do not win it.
    const a = challengeFor('2026-W49')!;
    const t = winningTranscript(a.chapter, a.seed);
    const others = [1, 2, 3, 4, 5, 6].map((d) => played(a.chapter, a.seed + d, t).won);
    expect(others).toContain(false);
  });

  it('refuses transcripts that are not well formed, or that use the engine\'s quiz shortcut', () => {
    const c = challengeFor('2026-W49')!;
    expect(replayTranscript(c.chapter, c.seed, [])).toBeNull();
    expect(replayTranscript(c.chapter, c.seed, ['look', 'x'.repeat(121)])).toBeNull();
    expect(replayTranscript(c.chapter, c.seed, Array(1501).fill('look'))).toBeNull();
    expect(replayTranscript(c.chapter, c.seed, ['#nosuchpuzzle'])).toBeNull();
    expect(replayTranscript(c.chapter, c.seed, ['#security'])).toBeNull(); // the quiz: "#" is for picture puzzles only
    expect(replayTranscript(c.chapter, c.seed, ['#SLIDE'])).toBeNull();
  });

  it('a picture puzzle cannot be skipped to: it needs the room it is in', () => {
    const c = challengeFor('2026-W49')!; // chapter 1 has the slide puzzle
    const r = replayTranscript(1, c.seed, ['#slide', 'say coin']);
    expect(r?.won).toBe(false);
  });
});

describe('submitting a weekly score', () => {
  it('accepts a winning run, replays it, and ranks it', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const c = currentChallenge(w.clock.now);
    const t = winningTranscript(c.chapter, c.seed);
    const r = await score(w, token, t);
    expect(r.status).toBe(200);
    const mine = played(c.chapter, c.seed, t);
    expect(r.json).toMatchObject({ ok: true, week: c.week, improved: true, rank: 1, best: { moves: mine.moves, hints: 0, timeMs: mine.moves * 1000 + 5000 } });
  });

  it('takes the other chapter the week after (typed quiz answers, a slide puzzle), with a score of its own', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const first = currentChallenge(w.clock.now);
    expect((await score(w, token, winningTranscript(first.chapter, first.seed))).status).toBe(200);
    w.advance(7 * DAY);
    const next = currentChallenge(w.clock.now);
    expect(next.chapter).not.toBe(first.chapter);
    const t = winningTranscript(next.chapter, next.seed);
    expect(t.some((c) => c.startsWith('#'))).toBe(true);
    const r = await score(w, token, t);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ week: next.week, improved: true, rank: 1 });
    const rows = await w.db.prepare('SELECT week FROM challenge_scores ORDER BY week').all<{ week: string }>();
    expect(rows.results.map((x) => x.week)).toEqual([first.week, next.week]);
  });

  it('keeps one best score per account: a worse run changes nothing, a better one replaces it', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const c = currentChallenge(w.clock.now);
    const clean = winningTranscript(c.chapter, c.seed);
    const padded = ['look', 'look', ...clean]; // two wasted moves

    const first = await score(w, token, padded);
    expect(first.json).toMatchObject({ improved: true, best: { moves: played(c.chapter, c.seed, padded).moves } });
    // The same run again, slower: not better.
    const slower = await score(w, token, padded, { timeMs: played(c.chapter, c.seed, padded).moves * 1000 + 9000 });
    expect(slower.json).toMatchObject({ improved: false, best: { moves: played(c.chapter, c.seed, padded).moves, timeMs: played(c.chapter, c.seed, padded).moves * 1000 + 5000 } });
    // The clean run is two moves shorter: it wins.
    const better = await score(w, token, clean);
    expect(better.json).toMatchObject({ improved: true, rank: 1, best: { moves: played(c.chapter, c.seed, clean).moves } });
    // Going back to the padded run does not lose it.
    const back = await score(w, token, padded);
    expect(back.json.improved).toBe(false);
    expect(back.json.best.moves).toBe(played(c.chapter, c.seed, clean).moves);

    const rows = await w.db.prepare('SELECT COUNT(*) AS n FROM challenge_scores').first<{ n: number }>();
    expect(rows!.n).toBe(1);
  });

  it('ranks by moves, then hints, then whoever posted first: the reported time cannot win a tie', async () => {
    const w = new World();
    const a = await w.signup('ALICE');
    const b = await w.signup('BOBBY');
    const c = currentChallenge(w.clock.now);
    const clean = winningTranscript(c.chapter, c.seed);
    const moves = played(c.chapter, c.seed, clean).moves;
    await score(w, a.token, clean, { timeMs: moves * 1000 + 20_000 });
    w.advance(1000);
    await score(w, b.token, clean, { timeMs: moves * 200 }); // an invented, impossibly quick time
    const lb = (await w.get('/v1/challenge/leaderboard')).json.entries;
    expect(lb.map((e: { handle: string }) => e.handle)).toEqual(['ALICE', 'BOBBY']); // same moves: the first to post is ahead
    expect(lb[1].timeMs).toBe(moves * 200); // the time is shown, but it ranks nobody
    // Same number of moves, but one run used two hints: it ranks below, even though it was posted earlier.
    const wasted = ['look', 'look', ...clean];
    const hinted = ['hint', 'hint', ...clean];
    expect(played(c.chapter, c.seed, wasted)).toMatchObject({ moves: moves + 2, hints: 0 });
    expect(played(c.chapter, c.seed, hinted)).toMatchObject({ moves: moves + 2, hints: 2 });
    const cy = await w.signup('CYRUS');
    const di = await w.signup('DIANA');
    w.advance(1000);
    await score(w, cy.token, hinted);
    w.advance(1000);
    await score(w, di.token, wasted);
    const lb2 = (await w.get('/v1/challenge/leaderboard')).json.entries;
    expect(lb2.map((e: { handle: string }) => e.handle)).toEqual(['ALICE', 'BOBBY', 'DIANA', 'CYRUS']);
    // The same score posted again, faster, does not move an account up or change its row.
    w.advance(1000);
    const again = await score(w, a.token, clean, { timeMs: moves * 200 });
    expect(again.json).toMatchObject({ improved: false, rank: 1 });
  });

  it('refuses a run that does not win', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const c = currentChallenge(w.clock.now);
    const half = winningTranscript(c.chapter, c.seed).slice(0, 8);
    const r = await score(w, token, half);
    expect(r.status).toBe(422);
    expect(r.json.error).toBe('not_a_win');
  });

  it('refuses claimed moves or hints that the replay does not agree with', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const c = currentChallenge(w.clock.now);
    const t = winningTranscript(c.chapter, c.seed);
    const real = played(c.chapter, c.seed, t);
    for (const extra of [{ moves: real.moves - 1, timeMs: 60_000 }, { moves: real.moves + 1, timeMs: 60_000 }, { hints: 1 }]) {
      const r = await score(w, token, t, extra);
      expect(r.status, JSON.stringify(extra)).toBe(422);
      expect(r.json.error).toBe('transcript_mismatch');
    }
    const none = await w.db.prepare('SELECT COUNT(*) AS n FROM challenge_scores').first<{ n: number }>();
    expect(none!.n).toBe(0);
  });

  it('refuses a transcript that is a win in some other chapter or seed', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const c = currentChallenge(w.clock.now);
    const otherChapter = challengeFor('2026-W50')!;
    const t = winningTranscript(otherChapter.chapter, otherChapter.seed);
    const r = await w.post('/v1/challenge/score', { week: c.week, moves: 50, hints: 0, timeMs: 60_000, transcript: t }, { token });
    expect([400, 422]).toContain(r.status);
  });

  it('checks the week, the bounds and the shape of the request', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const c = currentChallenge(w.clock.now);
    const t = winningTranscript(c.chapter, c.seed);
    const real = played(c.chapter, c.seed, t);
    const base = { week: c.week, moves: real.moves, hints: 0, timeMs: real.moves * 1000 + 5000, transcript: t };
    const post = (over: Record<string, unknown>) => w.post('/v1/challenge/score', { ...base, ...over }, { token });

    const old = await post({ week: '2026-W48' });
    expect(old.status).toBe(409);
    expect(old.json).toMatchObject({ error: 'wrong_week', week: c.week });
    expect((await post({ week: '2026-W50' })).status).toBe(409); // not yet
    expect((await post({ week: 'whenever' })).status).toBe(409);

    expect((await post({ moves: 0 })).json.error).toBe('bad_score');
    expect((await post({ moves: 5001 })).json.error).toBe('bad_score');
    expect((await post({ moves: 1.5 })).json.error).toBe('bad_score');
    expect((await post({ moves: '12' })).json.error).toBe('bad_score');
    expect((await post({ hints: -1 })).json.error).toBe('bad_score');
    expect((await post({ hints: real.moves + 1 })).json.error).toBe('bad_score');

    // Time: 200 ms a move is the quickest a person can type; a week is the longest.
    expect(MIN_MS_PER_MOVE).toBe(200);
    expect((await post({ timeMs: real.moves * 200 - 1 })).json.error).toBe('implausible_time');
    expect((await post({ timeMs: 500 })).json.error).toBe('implausible_time');
    expect((await post({ timeMs: 7 * DAY + 1 })).json.error).toBe('implausible_time');
    expect((await post({ timeMs: 'fast' })).json.error).toBe('implausible_time');
    expect((await post({ timeMs: real.moves * 200 })).status).toBe(200);

    expect((await post({ transcript: [] })).json.error).toBe('bad_transcript');
    expect((await post({ transcript: 'look' })).json.error).toBe('bad_transcript');
    expect((await post({ transcript: [1, 2, 3] })).json.error).toBe('bad_transcript');
    expect((await post({ transcript: Array(1501).fill('look') })).json.error).toBe('bad_transcript');
    expect((await post({ transcript: ['look', 'y'.repeat(500)] })).json.error).toBe('bad_transcript');
    expect((await post({ transcript: [...t, '#quiz'] })).status).toBe(200); // after the win: ignored, as a win is a win
  });

  it('needs a login, and limits submissions to 30 an hour per account', async () => {
    const w = new World();
    const c = currentChallenge(w.clock.now);
    expect((await w.post('/v1/challenge/score', { week: c.week })).status).toBe(401);
    const { token } = await w.signup('ALICE');
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await w.post('/v1/challenge/score', { week: c.week }, { token })).status;
    expect(last).toBe(429);
  });

  it('takes the longest legal run (1500 commands of 120 characters) and refuses a body over 200 KB', async () => {
    const w = new World();
    const { token } = await w.signup('ALICE');
    const c = currentChallenge(w.clock.now);
    const longest = Array(1500).fill('x'.repeat(120));
    const ok = await w.post('/v1/challenge/score', { week: c.week, moves: 1500, hints: 0, timeMs: 1500 * 1000, transcript: longest }, { token });
    expect(ok.status).toBe(422); // read and played back in full: it is simply not a win
    expect(ok.json.error).toBe('not_a_win');
    const r = await w.post('/v1/challenge/score', undefined, { token, raw: JSON.stringify({ transcript: ['x'.repeat(120)].concat(Array(2200).fill('y'.repeat(100))) }) });
    expect(r.status).toBe(413);
  });
});
