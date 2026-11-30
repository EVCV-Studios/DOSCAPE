// The game's side of LOCKNET: the API client, the cloud-save helpers and the weekly challenge
// recorder. (The service itself is tested in server/, inside the Workers runtime.)

import { describe, it, expect, beforeEach } from 'vitest';
import {
  ConflictError, createClient, explain, LocknetError, locknetEnabled, wirePassword, type Challenge, type CloudSave,
} from '../src/locknet/api';
import { locknet } from '../src/locknet';
import { clearSession, loggedIn, session, sessionToken, setRevision, setSession } from '../src/locknet/session';
import { applyCloud, applyEntitlements, cloudRun, forUpload, stamp, summarise } from '../src/locknet/sync';
import {
  isWon, newWeekly, noteCommand, notePuzzle, savedWeekly, saveWeekly, scoreUpload, submitWeekly, tidyWinLines, weeklyFor, forgetWeekly,
} from '../src/locknet/weekly';
import { newProfile, type Profile } from '../src/profile';
import { chapterOf, startChapter } from '../src/engine/chapters';
import { puzzleConfig, solvePuzzle, step } from '../src/engine/game';
import { quizOf } from '../src/engine/kinds';
import { questionsFor } from '../src/engine/kinds/quiz';
import { replayTranscript } from '../server/src/replay';

// ── A fake LOCKNET to talk to ────────────────────────────────────────────

interface Call { method: string; url: string; headers: Record<string, string>; body: unknown }

function fakeFetch(reply: (c: Call) => { status?: number; body?: unknown } | Error | 'hang') {
  const calls: Call[] = [];
  const fn: typeof fetch = async (input, init) => {
    const call: Call = {
      method: init?.method ?? 'GET', url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const r = reply(call);
    if (r === 'hang') return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    if (r instanceof Error) throw r;
    return new Response(r.body === undefined ? '' : JSON.stringify(r.body), { status: r.status ?? 200 });
  };
  return { fn, calls };
}

const BASE = 'https://locknet.example';
const client = (reply: Parameters<typeof fakeFetch>[0], token: string | null = null, timeoutMs?: number) => {
  const f = fakeFetch(reply);
  return { api: createClient({ base: `${BASE}/`, fetch: f.fn, token: () => token, timeoutMs }), calls: f.calls };
};

beforeEach(() => { clearSession(); forgetWeekly(); });

describe('LOCKNET is off unless a service address is built in', () => {
  it('has no client and no menus without VITE_LOCKNET_URL', () => {
    expect(locknetEnabled).toBe(false);
    expect(locknet).toBeNull();
  });
});

describe('the API client', () => {
  it('signs up and logs in without a token; the password is sent in capitals', async () => {
    const login = { ok: true, accountId: 'a'.repeat(32), handle: 'ALICE', token: 't'.repeat(43), expiresAt: 5 };
    const { api, calls } = client(() => ({ status: 201, body: login }), 'stale-token');
    expect(await api.signUp('alice', 'correct horse')).toEqual(login);
    await api.logIn('alice', 'Correct Horse');
    expect(calls[0]).toMatchObject({ method: 'POST', url: `${BASE}/v1/accounts`, body: { handle: 'alice', password: 'CORRECT HORSE' } });
    expect(calls[1]).toMatchObject({ method: 'POST', url: `${BASE}/v1/sessions`, body: { handle: 'alice', password: 'CORRECT HORSE' } });
    expect(calls[0].headers.Authorization).toBeUndefined();
    expect(calls[1].headers.Authorization).toBeUndefined();
    expect(wirePassword('aB 3!')).toBe('AB 3!');
  });

  it('sends the login as a Bearer token on calls that need it, and not on public ones', async () => {
    const { api, calls } = client((c) => ({ body: c.url.includes('/save') ? { ok: true, save: null } : { ok: true, owned: [], member: null, tokens: 0, week: 'w', entries: [], chapter: 1, seed: 1 } }), 'TOKEN123');
    await api.getSave();
    await api.getEntitlements();
    await api.getChallenge();
    await api.getLeaderboard('2026-W49');
    expect(calls.map((c) => [c.url.replace(BASE, ''), c.headers.Authorization])).toEqual([
      ['/v1/save', 'Bearer TOKEN123'],
      ['/v1/entitlements', 'Bearer TOKEN123'],
      ['/v1/challenge/current', undefined],
      ['/v1/challenge/leaderboard?week=2026-W49', undefined],
    ]);
  });

  it('logs out, deletes and checks the account with the right methods', async () => {
    const { api, calls } = client(() => ({ body: { ok: true, accountId: 'x', handle: 'ALICE' } }), 'T');
    await api.logOut();
    await api.deleteAccount();
    await api.whoAmI();
    expect(calls.map((c) => `${c.method} ${c.url.replace(BASE, '')}`)).toEqual(['DELETE /v1/sessions', 'DELETE /v1/accounts/me', 'GET /v1/accounts/me']);
  });

  it('uploads a save, and turns a 409 into a ConflictError that carries the server copy', async () => {
    const server: CloudSave = { revision: 4, profile: { v: 1, name: 'THEM' }, run: null, daily: null, updatedAt: 9 };
    const ok = client(() => ({ body: { ok: true, revision: 2, updatedAt: 7 } }), 'T');
    expect(await ok.api.putSave({ revision: 1, profile: { v: 1 }, run: null })).toEqual({ ok: true, revision: 2, updatedAt: 7 });
    expect(ok.calls[0]).toMatchObject({ method: 'PUT', url: `${BASE}/v1/save`, body: { revision: 1, profile: { v: 1 }, run: null } });
    const clash = client(() => ({ status: 409, body: { ok: false, error: 'conflict', save: server } }), 'T');
    const e = await clash.api.putSave({ revision: 1, profile: { v: 1 } }).catch((x) => x);
    expect(e).toBeInstanceOf(ConflictError);
    expect((e as ConflictError).save).toEqual(server);
  });

  it('wraps failures in LocknetError: the service\'s code, no answer, a timeout, a page that is not JSON', async () => {
    const taken = await client(() => ({ status: 409, body: { ok: false, error: 'handle_taken' } })).api.signUp('a', 'b').catch((x) => x);
    expect(taken).toBeInstanceOf(LocknetError);
    expect(taken).toMatchObject({ status: 409, code: 'handle_taken' });
    const limited = await client(() => ({ status: 429, body: { ok: false, error: 'rate_limited', retryAfter: 600 } })).api.logIn('a', 'b').catch((x) => x);
    expect(limited).toMatchObject({ status: 429, code: 'rate_limited' });
    expect(explain(limited)).toBe('TOO MANY TRIES. WAIT 10 MINUTES.');
    const offline = await client(() => new TypeError('Failed to fetch')).api.getChallenge().catch((x) => x);
    expect(offline).toMatchObject({ status: 0, code: 'offline' });
    const slow = await client(() => 'hang', null, 20).api.getChallenge().catch((x) => x);
    expect(slow).toMatchObject({ status: 0, code: 'timeout' });
    const junk = await client(() => ({ status: 502 })).api.getChallenge().catch((x) => x);
    expect(junk).toMatchObject({ status: 502, code: 'bad_response' });
    // A 200 that does not say ok: true is not trusted.
    const odd = await client(() => ({ body: { hello: 1 } })).api.getChallenge().catch((x) => x);
    expect(odd).toBeInstanceOf(LocknetError);
  });

  it('keeps its time limit running while the body is read: a server that stalls after its headers does not hang the menu', async () => {
    const stalled: typeof fetch = (_input, init) => Promise.resolve({
      status: 200, ok: true,
      json: () => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))),
    } as unknown as Response);
    const api = createClient({ base: BASE, fetch: stalled, timeoutMs: 20 });
    expect(await api.getChallenge().catch((x) => x)).toMatchObject({ status: 0, code: 'timeout' });
  });

  it('has a line in the game\'s voice for every code the service can send', () => {
    const lines = ['offline', 'timeout', 'handle_taken', 'bad_handle', 'handle_not_allowed', 'bad_password', 'bad_credentials', 'rate_limited', 'unauthorized', 'too_large', 'wrong_week', 'not_a_win', 'implausible_time', 'something_new']
      .map((code) => explain(new LocknetError(code === 'offline' ? 0 : 400, code)));
    for (const l of lines) expect(l).toMatch(/^[A-Z0-9 ()_.,'-]+$/); // capitals, like the rest of the system messages
    expect(explain(new LocknetError(503, 'not_configured'))).toBe('LOCKNET IS HAVING TROUBLE. TRY LATER.');
    expect(explain('nope')).toBe('SOMETHING WENT WRONG.');
  });
});

describe('the login on this device', () => {
  it('keeps a token only while it is valid, and forgets it on request', () => {
    expect(session()).toBeNull();
    expect(sessionToken()).toBeNull();
    setSession({ token: 'tok', handle: 'ALICE', accountId: 'id', expiresAt: Date.now() + 1000, rev: 0 });
    expect(loggedIn()).toBe(true);
    expect(sessionToken()).toBe('tok');
    setRevision(3);
    expect(session()!.rev).toBe(3);
    expect(loggedIn(Date.now() + 5000)).toBe(false); // expired
    clearSession();
    expect(sessionToken()).toBeNull();
    setRevision(9); // nothing to change
    expect(session()).toBeNull();
  });
});

// ── The cloud save ───────────────────────────────────────────────────────

const rich = (): Profile => {
  const p = newProfile(1000);
  p.name = 'ALICE';
  p.chapters[1] = { plays: 2, done: true, bestTimeMs: 90_000, bestMoves: 60, fewestHints: 0, bestRank: 'GHOST' };
  p.owned = ['disk02', 'theme_plasma'];
  p.member = { plan: 'monthly', until: 9_999_999_999_999 };
  p.tokens = { free: 2, day: '2026-11-30', paid: 7 };
  return p;
};

describe('cloud save helpers', () => {
  it('uploads the profile without owned, member or paid tokens', () => {
    const up = forUpload(rich());
    expect(up).not.toHaveProperty('owned');
    expect(up).not.toHaveProperty('member');
    expect(up.tokens).toEqual({ free: 2, day: '2026-11-30' });
    expect(up).toMatchObject({ v: 1, name: 'ALICE', chapters: { 1: { done: true } } });
    expect(JSON.stringify(up)).not.toMatch(/disk02|theme_plasma|9999999999999/);
  });

  it('a downloaded profile takes progress and settings, but never touches what this machine owns', () => {
    const local = rich();
    const remote = newProfile(5);
    remote.name = 'BOB';
    remote.chapters[2] = { plays: 1, done: true, bestTimeMs: 1, bestMoves: 1, fewestHints: 0, bestRank: 'LUCKY' };
    remote.settings.phosphor = 'amber';
    // A cloud profile that came with entitlements (an older client, or a forged one) is ignored for them.
    const forged = { ...forUpload(remote), owned: ['boxset'], member: { plan: 'yearly', until: 1e15 }, tokens: { free: 3, day: '', paid: 999 } };
    const merged = applyCloud(local, { profile: forged });
    expect(merged.name).toBe('BOB');
    expect(merged.chapters[2]?.done).toBe(true);
    expect(merged.settings.phosphor).toBe('amber');
    expect(merged.owned).toEqual(['disk02', 'theme_plasma']);
    expect(merged.member).toEqual({ plan: 'monthly', until: 9_999_999_999_999 });
    expect(merged.tokens).toEqual({ free: 2, day: '2026-11-30', paid: 7 });
    // A damaged cloud profile still gives a usable one.
    expect(applyCloud(local, { profile: { v: 1, chapters: 'nonsense' } as never }).owned).toEqual(['disk02', 'theme_plasma']);
  });

  it('describes a save in one line', () => {
    expect(summarise(forUpload(rich()), null)).toMatch(/^ALICE: 1 of \d+ chapters escaped$/);
    expect(summarise(forUpload(rich()), { v: 1, chapter: 2 })).toMatch(/now in chapter 2$/);
    expect(cloudRun({ v: 2 })).toBeNull();
    expect(cloudRun(null)).toBeNull();
    expect(cloudRun([1])).toBeNull();
    expect(cloudRun({ v: 1, room: 'x' })).toMatchObject({ room: 'x' });
    expect(stamp(Date.UTC(2026, 10, 30, 14, 5))).toBe('2026-11-30 14:05 UTC');
  });

  it('restoring from LOCKNET adds disks and a longer membership, and never adds tokens', () => {
    const p = newProfile(1);
    p.owned = ['theme_paper'];
    p.tokens.paid = 3;
    const now = 1_000_000;
    const { added, removed } = applyEntitlements(p, { owned: ['disk02', 'theme_paper'], member: { plan: 'yearly', until: now + 1000 }, tokens: 500, revoked: [] }, now);
    expect(added.sort()).toEqual(['disk02', 'locknet_yearly']);
    expect(removed).toEqual([]);
    expect(p.owned.sort()).toEqual(['disk02', 'theme_paper']);
    expect(p.member).toEqual({ plan: 'yearly', until: now + 1000 });
    expect(p.tokens.paid).toBe(3);
    // The account is the authority on its membership (tests/membership.test.ts): a shorter end replaces the device's longer one,
    // and an answer with no membership ends it. Neither touches what the player owns.
    applyEntitlements(p, { owned: [], member: { plan: 'monthly', until: now + 10 }, tokens: 0, revoked: [] }, now);
    expect(p.member).toEqual({ plan: 'monthly', until: now + 10 });
    applyEntitlements(p, { owned: [], member: null, tokens: 0, revoked: [] }, now);
    expect(p.member).toBeNull();
    expect(p.owned).toHaveLength(2);
  });

  it('takes back what the account bought and had refunded, and nothing else on the device', () => {
    const p = newProfile(1);
    p.owned = ['disk02', 'disk03', 'theme_plasma', 'pack01'];
    // disk02 and disk03 were refunded (the Box Set); disk03 was also bought on its own, so the account still owns it.
    const { added, removed } = applyEntitlements(p, { owned: ['disk03'], member: null, tokens: 0, revoked: ['disk02', 'disk03', 'boxset'] }, 1);
    expect(added).toEqual([]);
    expect(removed).toEqual(['disk02']);
    expect(p.owned.sort()).toEqual(['disk03', 'pack01', 'theme_plasma']); // pack01 and the theme were never the account's: untouched
    // An older service that does not send the list changes nothing.
    expect(applyEntitlements(p, { owned: [], member: null, tokens: 0 } as never, 1).removed).toEqual([]);
  });
});

// ── The weekly challenge ─────────────────────────────────────────────────

/** Play the chapter's own solution the way main.ts does, recording as main.ts does. */
function playWeekly(c: Challenge, opts: { extra?: string[]; hints?: number } = {}) {
  const w = newWeekly(c, 1_000);
  const ch = chapterOf(w.run)!;
  let t = 1_000;
  const type = (cmd: string) => { noteCommand(w, cmd); step(w.run, cmd, (t += 1)); };
  for (const h of Array(opts.hints ?? 0).fill('hint')) type(h);
  for (const x of opts.extra ?? []) type(x);
  for (const c2 of ch.solution) {
    if (typeof c2 === 'string') type(c2);
    else if (puzzleConfig(w.run, c2.solve)) { notePuzzle(w, c2.solve); solvePuzzle(w.run, c2.solve, (t += 1)); }
    else { const q = quizOf(ch)!; while (w.run.mode === 'quiz') type(questionsFor(q, w.run.seed)[w.run.quizIndex].a[0]); }
  }
  return w;
}

const WEEK1: Challenge = { week: '2026-W50', chapter: 1, seed: 424242, startsAt: 0, endsAt: 1 };
const WEEK2: Challenge = { week: '2026-W49', chapter: 2, seed: 777777, startsAt: 0, endsAt: 1 };

describe('the weekly challenge run', () => {
  it('starts the chapter the service names, in the layout its seed picks', () => {
    const w = newWeekly(WEEK1, 5);
    expect(w.run).toMatchObject({ chapter: 1, seed: 424242, moves: 0, startedAt: 5 });
    expect(w.run).toEqual(startChapter(1, 5, 424242));
    expect(w.transcript).toEqual([]);
    expect(w.submitted).toBe(false);
  });

  for (const c of [WEEK1, WEEK2]) {
    it(`records a transcript that LOCKNET's replay agrees with (chapter ${c.chapter}): same win, same moves, same hints`, () => {
      const w = playWeekly(c, { hints: 2, extra: ['look'] });
      expect(isWon(w)).toBe(true);
      const body = scoreUpload(w)!;
      expect(body).toMatchObject({ week: c.week, moves: w.run.moves, hints: 2 });
      const replayed = replayTranscript(c.chapter, c.seed, body.transcript)!;
      expect(replayed).toEqual({ won: true, moves: body.moves, hints: body.hints });
      if (c.chapter === 2) expect(body.transcript).toContain('#wires'); // the picture puzzle goes in as #id
      // The recorded time never falls below what the service accepts (200 ms a move), even for a very fast run.
      expect(body.timeMs).toBeGreaterThanOrEqual(body.moves * 200);
      expect(body.timeMs).toBeGreaterThanOrEqual(1000);
    });
  }

  it('sends nothing for a run that is not finished', () => {
    const w = newWeekly(WEEK1, 5);
    noteCommand(w, 'look');
    expect(scoreUpload(w)).toBeNull();
  });

  it('records exactly what the engine is given: an over-long command is cut before it is played, so the replay agrees', () => {
    const w = newWeekly(WEEK1, 5);
    const long = 'say ' + 'x'.repeat(500);
    const sent = noteCommand(w, long);
    expect(sent).toHaveLength(120);
    expect(w.transcript).toEqual([sent]);
    step(w.run, sent, 6);
    const replayed = replayTranscript(1, WEEK1.seed, w.transcript)!;
    expect(replayed.moves).toBe(w.run.moves); // the same game on both sides
  });

  it('stops recording at the 1500 commands LOCKNET replays, and then the run cannot be posted (and says so)', async () => {
    const w = playWeekly(WEEK1);
    expect(scoreUpload(w)).not.toBeNull();
    const full = newWeekly(WEEK1, 5);
    for (let i = 0; i < 1500; i++) noteCommand(full, 'look');
    expect(full.transcript).toHaveLength(1500);
    expect(full.overflow).toBeUndefined();
    noteCommand(full, 'look');
    expect(full.transcript).toHaveLength(1500);
    expect(full.overflow).toBe(true);
    full.run.mode = 'won';
    expect(scoreUpload(full)).toBeNull();
    const lines = await submitWeekly(null, full);
    expect(lines[0].text).toBe('THIS RUN IS TOO LONG TO POST (OVER 1500 COMMANDS).');
  });

  it('resumes an unfinished run of the same challenge, and starts fresh for anything else', () => {
    const half = newWeekly(WEEK1, 10);
    noteCommand(half, 'look');
    step(half.run, 'look', 11);
    expect(weeklyFor(WEEK1, half, 20)).toBe(half);                                  // same week, unfinished: carry on
    expect(weeklyFor({ ...WEEK1, week: '2026-W51', seed: 5 }, half, 20)).not.toBe(half); // another week
    expect(weeklyFor({ ...WEEK1, seed: 6 }, half, 20)).not.toBe(half);               // same label, another seed
    expect(weeklyFor(WEEK1, null, 20).transcript).toEqual([]);
    const done = playWeekly(WEEK1);
    const again = weeklyFor(WEEK1, done, 99);                                        // a finished run: a new attempt
    expect(again).not.toBe(done);
    expect(again.run.moves).toBe(0);
  });

  it('puts "Press ENTER for the menu" where the win screen offered the next chapter', () => {
    const lines = [{ text: 'RANK ... GHOST', kind: 'sys' as const }, { text: '', kind: 'text' as const }, { text: 'Press ENTER for CHAPTER 2: THE SEWERS.  (Or type MENU.)', kind: 'dim' as const }];
    tidyWinLines(lines);
    expect(lines.map((l) => l.text)).toEqual(['RANK ... GHOST', '', 'Press ENTER for the menu.']);
    const last = [{ text: 'More chapters are coming. Press ENTER for the menu.', kind: 'dim' as const }];
    tidyWinLines(last);
    expect(last[0].text).toBe('Press ENTER for the menu.');
    const none: { text: string; kind: 'dim' }[] = [];
    tidyWinLines(none);
    expect(none).toHaveLength(1);
  });

  it('keeps its own save slot', () => {
    const w = newWeekly(WEEK1, 5);
    saveWeekly(w);
    expect(savedWeekly()).toBe(w);
    forgetWeekly();
    expect(savedWeekly()).toBeNull();
  });
});

describe('posting a weekly score', () => {
  const finished = () => playWeekly(WEEK1);
  const login = () => setSession({ token: 'tok', handle: 'ALICE', accountId: 'id', expiresAt: Date.now() + 60_000, rev: 0 });

  it('says so when you are not logged in, and keeps the run for later', async () => {
    const f = client(() => ({ body: { ok: true } }));
    const w = finished();
    const lines = await submitWeekly(f.api, w);
    expect(lines[0].text).toBe('LOG IN TO LOCKNET TO POST THIS SCORE.');
    expect(w.submitted).toBe(false);
    expect(f.calls).toHaveLength(0);
  });

  it('posts the transcript and reports the rank', async () => {
    login();
    const w = finished();
    const f = client(() => ({ body: { ok: true, week: WEEK1.week, improved: true, rank: 3, best: { moves: w.run.moves, hints: 0, timeMs: 90_000 } } }), 'tok');
    const lines = await submitWeekly(f.api, w);
    expect(lines[0].text).toBe('POSTED TO LOCKNET. YOU ARE #3 THIS WEEK.');
    expect(lines[1].text).toMatch(/^BEST: \d+ MOVES, 0 HINTS, 1m 30s\.$/);
    expect(w.submitted).toBe(true);
    expect(w.result?.rank).toBe(3);
    expect(f.calls[0]).toMatchObject({ method: 'POST', url: `${BASE}/v1/challenge/score`, headers: { Authorization: 'Bearer tok' } });
    expect(f.calls[0].body).toMatchObject({ week: WEEK1.week, moves: w.run.moves, hints: 0 });
    expect((f.calls[0].body as { transcript: string[] }).transcript).toEqual(w.transcript);
  });

  it('reports a score that is not an improvement, a refusal, and no connection, and keeps the run in all but the first', async () => {
    login();
    const w = finished();
    const worse = client(() => ({ body: { ok: true, week: WEEK1.week, improved: false, rank: 5, best: { moves: 40, hints: 0, timeMs: 50_000 } } }), 'tok');
    expect((await submitWeekly(worse.api, w))[0].text).toBe('NOT YOUR BEST. YOU ARE STILL #5 THIS WEEK.');
    expect(w.submitted).toBe(true);

    const w2 = finished();
    const old = client(() => ({ status: 409, body: { ok: false, error: 'wrong_week', week: '2026-W51' } }), 'tok');
    const l2 = await submitWeekly(old.api, w2);
    expect(l2[0].text).toBe('THAT WEEK IS OVER. A NEW CHALLENGE IS UP.');
    expect(w2.submitted).toBe(true); // too late to try again

    const w3 = finished();
    const off = client(() => new TypeError('Failed to fetch'), 'tok');
    const l3 = await submitWeekly(off.api, w3);
    expect(l3[0].text).toBe("CAN'T REACH LOCKNET. CHECK YOUR CONNECTION.");
    expect(l3[1].text).toContain('Your run is kept');
    expect(w3.submitted).toBe(false);
  });

  it('does nothing for an unfinished run, and says so without a client', async () => {
    expect(await submitWeekly(null, newWeekly(WEEK1, 1))).toEqual([]);
    expect((await submitWeekly(null, finished()))[0].text).toBe('LOCKNET IS NOT AVAILABLE IN THIS BUILD.');
  });
});
