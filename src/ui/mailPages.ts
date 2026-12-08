// The mail screens, in the menu's text-mode style: the inbox, one message, and
// the reply box. All the rules live in engine/mail.ts and engine/mailstate.ts;
// this file only draws them and passes the player's choices on.
//
// One inbox, two streams: the story (personal, written by hand) and the daily
// message (the same for everyone on the same date).

import type { Page, Item } from './menu';
import { message, type App } from './pages';
import { CHAPTER_META } from '../engine/chapters';
import { BRAND as B } from '../brand';
import {
  dayNumber, dosDate, keyOf, canReply, goalText, shareLine, storyLength, reflow, HINT_AFTER, type Mail, type MailRef,
} from '../engine/mail';
import { BOOK } from '../engine/mailbook';
import {
  arrivalDay, inboxRefs, logsOn, msgOf, openMessage, sendReply, syncMail, unreadCount, newLabel, newMailText,
} from '../engine/mailstate';
import { noteLogon, streakToday } from '../daily';

/** Messages per inbox page. With Newer, Older and Back, the page stays within the ten number keys. */
const PAGE = 7;

/**
 * Today, for the mail: the clock's day, made safe (a clock that went back never takes mail away, and a far-off
 * reading is not believed until a second one agrees), and every daily message in the inbox given its pool
 * entry so it never changes. Never call dayNumber directly for the mail.
 */
export const todayOf = (app: App) => syncMail(app.profile.mail, BOOK, dayNumber(app.now()));

/** How many messages are unread (both streams), for the main menu and the boot screen. */
export const unreadOf = (app: App) => unreadCount(app.profile.mail, BOOK, todayOf(app));

/** "You have 3 new messages. Type MAIL to read." */
export function bootMailLine(n: number): string {
  return `You have ${newLabel(n)} new message${n === 1 ? '' : 's'}. Type MAIL to read.`;
}

/** "You have 3 new messages." For the main menu, where the Mail item is right there (no need to say how to open it). */
export function menuMailLine(n: number): string {
  return `You have ${newLabel(n)} new message${n === 1 ? '' : 's'}.`;
}

export { newMailText, newLabel };

/**
 * LAST LOGON: 12-07-26 (3 DAYS RUNNING). The days running are the player's one daily streak, which
 * opening the day's mail or finishing the daily disk keeps going; the date is the last day it counted (UTC).
 */
export function logonLine(app: App): string {
  const last = app.profile.streak.last; // "YYYY-MM-DD", or "" before the first
  const date = last ? `${last.slice(5, 7)}-${last.slice(8, 10)}-${last.slice(2, 4)}` : dosDate(todayOf(app));
  const run = streakToday(app.profile, app.now().getTime());
  return `LAST LOGON: ${date} (${run} DAY${run === 1 ? '' : 'S'} RUNNING)`;
}

const titleOf = (n: number) => CHAPTER_META.find((c) => c.n === n)?.title ?? `CHAPTER ${n}`;

/** What to call a message's stream: "STORY 5 OF 30" or "LOCKNET DAILY #42". */
export const streamName = (ref: MailRef) => (ref.stream === 'story' ? `STORY ${ref.n} OF ${storyLength(BOOK)}` : `${B.net} DAILY #${ref.n}`);

/** MM-DD, for a narrow screen. */
const shortDate = (day: number) => dosDate(day).slice(0, 5);

/** Where Back and ESC go from the inbox. Without one, they go back a page (the main menu's Mail item opens it over the menu). */
export interface InboxOpts { onLeave?: () => void }

// ── Inbox ───────────────────────────────────────────────────────────────
export function inboxPage(app: App, pageNo = 0, opts: InboxOpts = {}): Page {
  // The inbox starts on the player's first day.
  todayOf(app);
  app.saveProfile();
  const leave = () => (opts.onLeave ? opts.onLeave() : app.menu.back());
  return {
    title: `${B.net} MAIL`,
    back: opts.onLeave ? leave : undefined,
    body: () => [logonLine(app), newMailText(unreadOf(app)), `» = story mail.  #n = ${B.net} DAILY.`],
    items: () => {
      const m = app.profile.mail;
      const today = todayOf(app);
      const refs = inboxRefs(m, BOOK, today);
      const rows = refs.slice(pageNo * PAGE, pageNo * PAGE + PAGE).map((ref): Item => {
        const mail = msgOf(m, BOOK, keyOf(ref.stream, ref.n))!;
        const rec = m.msgs[mail.key];
        // * new, blank read, a tick (the square-root sign in the old PC font) solved.
        const mark = rec?.solved ? '√' : rec?.opened ? ' ' : '*';
        const tag = ref.stream === 'story' ? '»' : `#${ref.n}`;
        return {
          label: `${mark} ${tag} ${mail.subject}`,
          value: (narrow) => (narrow ? shortDate(arrivalDay(m, ref, today)) : dosDate(arrivalDay(m, ref, today))),
          info: () => `${streamName(ref)}, from ${mail.from}`,
          act: () => app.menu.open(messagePage(app, openDay(app, mail))),
        };
      });
      const more: Item[] = [];
      if (pageNo > 0) more.push({ label: 'Newer messages', act: () => app.menu.open(inboxPage(app, pageNo - 1, opts), true) });
      if ((pageNo + 1) * PAGE < refs.length) more.push({ label: 'Older messages', act: () => app.menu.open(inboxPage(app, pageNo + 1, opts), true) });
      return [...rows, ...more, { label: 'Back', act: leave, info: () => 'Leave the mail.' }];
    },
  };
}

/** Opening a message marks it read, and if it arrived today it keeps the daily streak going. */
function openDay(app: App, mail: Mail): Mail {
  const today = todayOf(app);
  openMessage(app.profile.mail, mail, today, Date.now());
  if (logsOn(app.profile.mail, mail, today)) noteLogon(app.profile, app.now().getTime());
  app.saveProfile();
  return mail;
}

// ── One message ─────────────────────────────────────────────────────────
function messagePage(app: App, mail: Mail): Page {
  const rec = () => app.profile.mail.msgs[mail.key];
  return {
    title: mail.stream === 'story' ? `STORY ${mail.n}/${storyLength(BOOK)}` : `${B.net} DAILY #${mail.n}`,
    // A lore message is only read: it opens with Back selected, so ENTER never shares by accident.
    initial: (items) => (mail.type === 'lore' ? items.length - 1 : Math.max(0, items.findIndex((it) => !it.disabled?.()))),
    body: (inner) => {
      const r = rec();
      const lines = [
        `From:    ${mail.from}`, `Subject: ${mail.subject}`,
        `Date:    ${dosDate(arrivalDay(app.profile.mail, mail, todayOf(app)))}`, '', ...reflow(mail.body, inner),
      ];
      if (mail.type === 'challenge' && mail.goal && mail.chapter) {
        lines.push('', `GOAL: ${goalText(mail.goal, titleOf(mail.chapter))}`);
        lines.push(r?.solved ? 'STATUS: MET' : 'STATUS: OPEN. Win the chapter, any time, to meet it.');
      }
      if (canReply(mail)) {
        if (r?.solved) lines.push('', `SOLVED after ${r.tries} wrong repl${r.tries === 1 ? 'y' : 'ies'}.`);
        else if (r && r.tries > 0) lines.push('', `Replies sent: ${r.tries}`);
        if (!r?.solved && mail.hint && (r?.tries ?? 0) >= HINT_AFTER) lines.push(`HINT: ${mail.hint}`);
      }
      if (r?.solved && mail.reply.length) lines.push('', ...reflow(mail.reply, inner));
      return lines;
    },
    items: () => {
      const r = rec();
      const items: Item[] = [];
      if (canReply(mail) && !r?.solved) {
        items.push({ label: 'Reply', info: () => 'Type your answer and send it.', act: () => app.menu.open(replyPage(app, mail)) });
      }
      items.push({
        label: 'Share',
        disabled: () => !rec()?.solved,
        info: () => (rec()?.solved ? 'Copy a result line, with no spoilers, to paste anywhere.' : 'Solve it first.'),
        act: async () => {
          const line = shareLine(mail, rec(), streakToday(app.profile, app.now().getTime()), storyLength(BOOK));
          const ok = await app.copy(line);
          app.menu.open(message(app, 'SHARE', ok ? ['Copied to the clipboard:', '', line] : ['Could not reach the clipboard. Your line:', '', line]));
        },
      });
      items.push({ label: 'Back', act: () => app.menu.back() });
      return items;
    },
  };
}

// ── Reply ───────────────────────────────────────────────────────────────
function replyPage(app: App, mail: Mail, note?: string): Page {
  const tries = () => app.profile.mail.msgs[mail.key]?.tries ?? 0;
  return {
    title: 'REPLY',
    body: () => [
      `To: ${mail.from}`, '',
      ...(note ? [note, ''] : []),
      'Type your reply, then press ENTER.',
      ...(mail.hint && tries() >= HINT_AFTER ? ['', `HINT: ${mail.hint}`] : []),
    ],
    input: {
      label: 'Reply:', max: 30, value: '', allowed: /^[A-Z0-9 '\-.,!?]$/,
      done: (text) => {
        if (!text) { app.menu.back(); return; }
        const res = sendReply(app.profile.mail, mail, text, Date.now());
        app.saveProfile();
        if (res === 'solved') {
          app.menu.open(message(app, 'REPLY SENT', [
            `${mail.from} writes back:`, '',
            ...(mail.reply.length ? mail.reply : ['That is right.']),
            '', 'You can share the result from the message.',
          ]), true);
        } else if (res === 'wrong') {
          app.menu.open(replyPage(app, mail, `${mail.from} does not seem to understand. (${tries()} wrong so far. There is no limit.)`), true);
        } else app.menu.back();
      },
    },
    items: () => [],
  };
}
