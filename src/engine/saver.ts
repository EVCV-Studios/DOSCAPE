// The line the idle-screen screensaver may show now and then: a quiet nudge
// taken from the mail, either stream. Pure: the clock comes in as a parameter.

import { dayNumber, keyOf, parseKey, type Book } from './mail';
import { BOOK } from './mailbook';
import { arrivalDay, inboxRefs, isOpened, msgOf, peekDay } from './mailstate';
import type { Profile } from '../profile';

/**
 * The saver line of the newest message that is opened but not yet solved (newest by the day
 * it arrived; on the same day, story before daily). With none of those, the line of a
 * message that arrived today, but only if it has been opened: the screensaver never spoils
 * mail that has not been read. Otherwise nothing.
 */
export function saverLine(profile: Profile, now: Date, book: Book = BOOK): string | undefined {
  const m = profile.mail;
  const today = peekDay(m, dayNumber(now));
  const open = Object.keys(m.msgs)
    .filter((k) => m.msgs[k].opened > 0 && !m.msgs[k].solved)
    .map((key) => ({ key, ref: parseKey(key)! }))
    .filter((e) => e.ref)
    .sort((a, b) => arrivalDay(m, b.ref, today) - arrivalDay(m, a.ref, today)
      || (a.ref.stream === b.ref.stream ? b.ref.n - a.ref.n : a.ref.stream === 'story' ? -1 : 1));
  for (const e of open) {
    const line = msgOf(m, book, e.key)?.saver;
    if (line) return line;
  }
  for (const ref of inboxRefs(m, book, today)) {
    if (arrivalDay(m, ref, today) !== today) break;
    const key = keyOf(ref.stream, ref.n);
    if (!isOpened(m, key)) continue;
    const line = msgOf(m, book, key)?.saver;
    if (line) return line;
  }
  return undefined;
}
