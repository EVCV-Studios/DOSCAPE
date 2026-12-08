// Menu pages for LOCKNET: the account (sign up, log in, log out, delete), the cloud save with its
// "which one do you keep?" screen, and the weekly challenge with its leaderboard.
// Only reachable when the game was built with a LOCKNET address (VITE_LOCKNET_URL); see
// src/locknet/api.ts. Kept apart from pages.ts so that file needs only a few lines to link here.

import type { Item, Page } from './menu';
import { confirm, message, type App } from './pages';
import { CHAPTER_META } from '../engine/chapters';
import { fmtTime } from '../engine/game';
import { BRAND as B } from '../brand';
import { locknet } from '../locknet';
import { ConflictError, explain, LocknetError, type Challenge, type CloudSave, type Leaderboard } from '../locknet/api';
import { loggedIn, session, setRevision, setSession } from '../locknet/session';
import { applyCloud, applyEntitlements, cloudRun, forUpload, stamp, summarise } from '../locknet/sync';
import { isWon, saveWeekly, savedWeekly, submitWeekly } from '../locknet/weekly';

const back = (app: App): Item => ({ label: 'Back', act: () => app.menu.back(), info: () => 'Return to the previous menu.' });

const HANDLE_KEYS = /^[A-Z0-9_]$/;
const PASSWORD_KEYS = /^[A-Z0-9 _.,!?@#$%&*+=:;/-]$/;

/** The page shown for an error. A login that the service no longer accepts is forgotten. */
function failure(app: App, e: unknown): Page {
  if (e instanceof LocknetError && e.status === 401 && e.code === 'unauthorized') setSession(null);
  return message(app, B.net, [explain(e)]);
}

/**
 * Do something over the network. Shows a "connecting" page (ESC cancels it), then replaces it with
 * the page `work` returns, or with the error. If the player pressed ESC meanwhile, nothing is shown.
 */
function online(app: App, title: string, work: () => Promise<Page>): void {
  let cancelled = false;
  app.menu.open({
    title,
    body: () => [`CONNECTING TO ${B.net}...`, '', 'ESC to stop waiting. (The request may still go through.)'],
    items: () => [],
    back: () => { cancelled = true; app.menu.back(); },
  });
  work().then(
    (page) => { if (!cancelled) app.menu.open(page, true); },
    (e) => { if (!cancelled) app.menu.open(failure(app, e), true); },
  );
}

// ── The account ──────────────────────────────────────────────────────────

export function locknetPage(app: App): Page {
  return {
    title: `${B.net} ACCOUNT`,
    body: () => {
      const s = session();
      return loggedIn()
        ? [
            `Logged in as ${s!.handle}.`,
            s!.rev ? `Cloud save: revision ${s!.rev}.` : 'No cloud save yet from this machine.',
            '',
            'Upload your save to carry on from another device. Purchases you make while logged in stay with the account.',
          ]
        : [
            `${B.net} is optional. Without an account the game works exactly as it always did, on this device.`,
            '',
            'An account (a handle and a password, no e-mail) gives you a cloud save, your purchases on every device, and a place on the weekly leaderboard.',
          ];
    },
    items: () => loggedIn()
      ? [
          { label: 'Upload save', act: () => upload(app), info: () => 'Send this machine\'s save (progress, records, settings) to LOCKNET.' },
          { label: 'Download save', act: () => download(app), info: () => 'Replace this machine\'s progress with the save on LOCKNET.' },
          { label: 'Sync purchases', act: () => syncPurchases(app), info: () => 'Bring back what this account has bought.' },
          { label: 'Log out', act: () => logOut(app), info: () => 'Log out of this machine. Your save stays here.' },
          { label: 'Delete account', act: () => app.menu.open(deletePage(app)), info: () => `Erase the account and everything ${B.net} holds for it.` },
          back(app),
        ]
      : [
          { label: 'Log in', act: () => app.menu.open(handlePage(app, false)), info: () => 'Log in with your handle and password.' },
          { label: 'Sign up', act: () => app.menu.open(handlePage(app, true)), info: () => 'Make an account. It is free.' },
          back(app),
        ],
  };
}

function handlePage(app: App, create: boolean): Page {
  return {
    title: create ? 'SIGN UP' : 'LOG IN',
    body: () => create
      ? [
          'Pick a handle: 3 to 16 letters, numbers or _.',
          'It is public: it shows on the weekly leaderboard.',
          'There is no e-mail and NO password reset. Keep your password safe.',
        ]
      : ['Type your handle, then press ENTER.'],
    input: {
      label: 'Handle:', max: 16, value: '', allowed: HANDLE_KEYS,
      done: (h) => {
        if (h.length < 3) { app.menu.open(message(app, 'HANDLE', ['A handle is 3 to 16 letters, numbers or _.'])); return; }
        app.menu.open(passwordPage(app, h, create ? 'new' : 'login'), true);
      },
    },
    items: () => [],
  };
}

/** The password, typed hidden. For a new account it is typed twice. */
function passwordPage(app: App, handle: string, step: 'login' | 'new' | 'again', first = ''): Page {
  return {
    title: step === 'login' ? 'LOG IN' : step === 'new' ? 'SIGN UP' : 'SIGN UP: AGAIN',
    body: () => [
      `Handle: ${handle}`,
      step === 'again' ? 'Type the password again.' : step === 'new' ? 'Pick a password of 8 or more characters. Capitals only: it does not matter how you type it.' : 'Type your password.',
    ],
    input: {
      label: 'Password:', max: 64, value: '', allowed: PASSWORD_KEYS, secret: true,
      done: (pw) => {
        if (step === 'new') {
          if (pw.length < 8) { app.menu.open(message(app, 'PASSWORD', ['A password is at least 8 characters.'])); return; }
          app.menu.open(passwordPage(app, handle, 'again', pw), true);
          return;
        }
        if (step === 'again' && pw !== first) { app.menu.open(message(app, 'SIGN UP', ['The two passwords are not the same. Start again.']), true); return; }
        app.menu.back(); // out of the password page, so the result lands on the account page
        enter(app, handle, pw, step === 'again');
      },
    },
    items: () => [],
  };
}

function enter(app: App, handle: string, password: string, create: boolean): void {
  online(app, create ? 'SIGN UP' : 'LOG IN', async () => {
    if (!locknet) throw new LocknetError(0, 'offline');
    const l = create ? await locknet.signUp(handle, password) : await locknet.logIn(handle, password);
    setSession({ token: l.token, handle: l.handle, accountId: l.accountId, expiresAt: l.expiresAt, rev: 0 });
    const lines = [create ? `Welcome to ${B.net}, ${l.handle}.` : `Logged in as ${l.handle}.`];
    try { // what this account has bought comes back with the login
      const ent = await locknet.getEntitlements();
      const { added, removed, memberCut } = applyEntitlements(app.profile, ent, Date.now(), await app.heldMembership());
      if (added.length || removed.length || memberCut) { app.saveProfile(); app.applySettings(); }
      if (added.length) lines.push('', `Purchases restored: ${added.join(', ')}.`);
      if (removed.length) lines.push('', `Refunded, so removed: ${removed.join(', ')}.`);
      if (memberCut) lines.push('', memberCutLine(memberCut));
      const got = await app.collectTokens(ent);
      if (got.tokens) lines.push('', `${got.tokens} hint tokens you paid for have arrived.`);
    } catch { /* the login worked; Sync purchases can try again */ }
    lines.push('', 'Use Upload save / Download save to move your game.');
    return message(app, create ? 'ACCOUNT CREATED' : 'LOGGED IN', lines);
  });
}

function logOut(app: App): void {
  online(app, 'LOG OUT', async () => {
    try { await locknet?.logOut(); } catch { /* the login is forgotten here either way */ }
    setSession(null);
    return message(app, 'LOGGED OUT', ['Logged out. Your save is still on this machine.']);
  });
}

function deletePage(app: App): Page {
  return confirm(app, 'DELETE ACCOUNT', [
    `This erases your ${B.net} account and everything it holds: the cloud save and your weekly scores.`,
    '',
    'The game on this machine is not touched. Purchases stay on this device, but nothing will restore them from the account.',
    '',
    'It cannot be undone. Are you sure?',
  ], () => {
    app.menu.back();
    online(app, 'DELETE ACCOUNT', async () => {
      if (!locknet) throw new LocknetError(0, 'offline');
      await locknet.deleteAccount();
      setSession(null);
      return message(app, 'ACCOUNT DELETED', ['Your account and its data have been erased.']);
    });
  });
}

/** What to say when the account's record took a membership away or shortened it. */
const memberCutLine = (cut: 'ended' | 'shortened'): string =>
  cut === 'ended' ? `Your ${B.net} membership is over on this account (ended or refunded), so it is removed here.` : `Your ${B.net} membership now ends sooner: that is what the account says.`;

function syncPurchases(app: App): void {
  online(app, 'SYNC PURCHASES', async () => {
    if (!locknet) throw new LocknetError(0, 'offline');
    const ent = await locknet.getEntitlements();
    const { added, removed, memberCut } = applyEntitlements(app.profile, ent, Date.now(), await app.heldMembership());
    if (added.length || removed.length || memberCut) { app.saveProfile(); app.applySettings(); }
    const got = await app.collectTokens(ent); // hint packs paid for and never received (saved by the time it resolves)
    const lines = [
      ...(added.length ? ['Restored: ' + added.join(', ') + '.'] : []),
      ...(removed.length ? ['Refunded, so removed: ' + removed.join(', ') + '.'] : []),
      ...(memberCut ? [memberCutLine(memberCut)] : []),
      ...(got.tokens ? [`${got.tokens} hint tokens you paid for have arrived (${got.packs} pack${got.packs === 1 ? '' : 's'}).`] : []),
      ...(got.later ? ['Some hint tokens could not be collected yet. Try again in a moment.'] : []),
    ];
    return message(app, 'PURCHASES', lines.length ? lines : ['Nothing new: this machine already has everything the account bought.']);
  });
}

// ── The cloud save ───────────────────────────────────────────────────────

/** Upload. `revision` is the one the service last had; after "KEEP THIS MACHINE" it is the server's own. */
function upload(app: App, revision?: number): void {
  online(app, 'UPLOAD SAVE', async () => {
    if (!locknet) throw new LocknetError(0, 'offline');
    try {
      const r = await locknet.putSave({ revision: revision ?? session()?.rev ?? 0, profile: forUpload(app.profile), run: app.run(), daily: app.savedDaily() });
      setRevision(r.revision);
      return message(app, 'UPLOADED', [`Your save is on ${B.net} (revision ${r.revision}).`]);
    } catch (e) {
      if (e instanceof ConflictError) return conflictPage(app, e.save);
      throw e;
    }
  });
}

/** Another device saved since this one last did: the player chooses which save lives. */
function conflictPage(app: App, remote: CloudSave | null): Page {
  return {
    title: 'SAVE CONFLICT',
    body: () => [
      `${B.net} HAS A DIFFERENT SAVE.`,
      '',
      `THIS MACHINE: ${summarise(app.profile, app.run())}`,
      remote ? `${B.net}: ${summarise(remote.profile, remote.run)} (saved ${stamp(remote.updatedAt)})` : `${B.net}: nothing`,
      '',
      'Keep one. The other is lost.',
    ],
    items: () => [
      { label: 'KEEP THIS MACHINE', info: () => `Overwrite the ${B.net} save with this machine's.`, act: () => { app.menu.back(); upload(app, remote?.revision ?? 0); } },
      ...(remote ? [{ label: `KEEP ${B.net}`, info: () => 'Replace this machine\'s progress with the online save.', act: () => { app.menu.back(); keepCloud(app, remote); } } satisfies Item] : []),
      { label: 'Cancel', act: () => app.menu.back(), info: () => 'Change nothing.' },
    ],
  };
}

/** Put the cloud save on this machine (purchases and the token wallet stay as they are) and note its revision. */
function keepCloud(app: App, remote: CloudSave): void {
  app.importData(applyCloud(app.profile, remote), cloudRun(remote.run), cloudRun(remote.daily));
  setRevision(remote.revision);
  app.menu.open(message(app, 'LOADED', [`The ${B.net} save is now on this machine.`]));
}

function download(app: App): void {
  online(app, 'DOWNLOAD SAVE', async () => {
    if (!locknet) throw new LocknetError(0, 'offline');
    const remote = await locknet.getSave();
    if (!remote) return message(app, 'DOWNLOAD', [`There is no save on ${B.net} yet. Use Upload save first.`]);
    return confirm(app, 'DOWNLOAD SAVE', [
      `${B.net}: ${summarise(remote.profile, remote.run)}`,
      `Saved ${stamp(remote.updatedAt)}.`,
      '',
      `THIS MACHINE: ${summarise(app.profile, app.run())}`,
      '',
      'This replaces your progress on this machine (not your purchases). Load it?',
    ], () => { app.menu.back(); keepCloud(app, remote); });
  });
}

// ── The weekly challenge ─────────────────────────────────────────────────

/** The main menu's "Weekly challenge": ask LOCKNET for this week's, then show its page. */
export function openWeekly(app: App): void {
  online(app, 'WEEKLY CHALLENGE', async () => {
    if (!locknet) throw new LocknetError(0, 'offline');
    return weeklyPage(app, await locknet.getChallenge());
  });
}

function weeklyPage(app: App, c: Challenge): Page {
  const title = CHAPTER_META.find((m) => m.n === c.chapter)?.title ?? '';
  const mine = () => { const w = savedWeekly(); return w && w.week === c.week ? w : null; };
  return {
    title: 'WEEKLY CHALLENGE',
    body: () => {
      const w = mine();
      const status = !w ? 'NOT PLAYED YET'
        : !isWon(w) ? `IN PROGRESS (${w.run.moves} moves)`
        : w.submitted ? `FINISHED: ${w.run.moves} moves, ${w.run.hints} hints. ${w.result ? `RANK #${w.result.rank}` : 'POSTED'}`
        : `FINISHED: ${w.run.moves} moves, ${w.run.hints} hints, ${fmtTime(w.run.finishedAt - w.run.startedAt)}. NOT POSTED YET`;
      return [
        `WEEK ${c.week}   CHAPTER ${c.chapter}: ${title}`,
        `Ends ${stamp(c.endsAt)}.`,
        '',
        'Everyone plays the same layout. Fewest moves tops the board; ties go to fewest hints, then whoever posted first. Hints are free. LOCKNET plays your run back to check it.',
        '',
        `YOUR RUN: ${status}`,
        loggedIn() ? `Logged in as ${session()!.handle}.` : `You need a ${B.net} account to post a score.`,
      ];
    },
    items: () => {
      const w = mine();
      return [
        {
          label: w && !isWon(w) ? 'Resume your run' : 'Play this week\'s challenge',
          info: () => 'Starts the chapter in this week\'s layout. Your story save is not touched.',
          act: () => {
            // A finished run that was never posted is replaced by a new attempt: ask first.
            if (w && isWon(w) && !w.submitted && !w.overflow) app.menu.open(confirm(app, 'WEEKLY CHALLENGE', ['Your finished run has not been posted.', '', 'Starting again throws it away. Post it first, or start again anyway?'], () => { app.menu.back(); app.startWeekly(c); }));
            else app.startWeekly(c);
          },
        },
        {
          label: 'Post score', disabled: () => !(w && isWon(w) && !w.submitted),
          info: () => 'Send your finished run to LOCKNET.',
          act: () => post(app),
        },
        { label: 'Leaderboard', info: () => 'The top 50 this week.', act: () => showLeaderboard(app, c.week) },
        back(app),
      ];
    },
  };
}

function post(app: App): void {
  online(app, 'POST SCORE', async () => {
    const w = savedWeekly();
    if (!w) throw new LocknetError(0, 'offline');
    const lines = await submitWeekly(locknet, w);
    saveWeekly(w);
    return message(app, 'WEEKLY CHALLENGE', lines.map((l) => l.text));
  });
}

function showLeaderboard(app: App, week?: string): void {
  online(app, 'LEADERBOARD', async () => {
    if (!locknet) throw new LocknetError(0, 'offline');
    return leaderboardPage(app, await locknet.getLeaderboard(week));
  });
}

const ROWS = 10;

/** One line of the board: rank, handle, moves, hints, time. */
export const boardRow = (r: { rank: number; handle: string; moves: number; hints: number; timeMs: number }): string =>
  `${String(r.rank).padStart(2)} ${r.handle.padEnd(16)} ${String(r.moves).padStart(5)} ${String(r.hints).padStart(5)}  ${fmtTime(r.timeMs)}`;

export function leaderboardPage(app: App, lb: Leaderboard, at = 0): Page {
  const pages = Math.max(1, Math.ceil(lb.entries.length / ROWS));
  return {
    title: `LEADERBOARD ${lb.week}`,
    body: () => {
      const me = session()?.handle;
      const rows = lb.entries.slice(at * ROWS, at * ROWS + ROWS).map((e) => boardRow(e) + (e.handle === me ? ' <' : ''));
      return [
        ' #  HANDLE           MOVES HINTS  TIME',
        '─── ──────────────── ───── ─────  ───────',
        ...(rows.length ? rows : ['No scores yet. Be the first.']),
        '',
        `Page ${at + 1} of ${pages}. Fewest moves wins, then hints, then who posted first.`,
      ];
    },
    items: () => [
      ...(at + 1 < pages ? [{ label: 'Next page', act: () => app.menu.open(leaderboardPage(app, lb, at + 1), true) } satisfies Item] : []),
      ...(at > 0 ? [{ label: 'Previous page', act: () => app.menu.open(leaderboardPage(app, lb, at - 1), true) } satisfies Item] : []),
      back(app),
    ],
  };
}
