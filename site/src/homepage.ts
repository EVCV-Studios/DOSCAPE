// /~tumbler: TUMBLER's homepage, circa 1996. The sysop of THE KEYHOLE (the game's
// made-up dial-up board) closed it and moved to the World Wide Web, like everyone.
// Found by dialling the board's number at the site's prompt (commands.ts).
//
// Rules, as for secrets.ts: lore and jokes only, all made up. Nothing here gives
// away a puzzle, a code or a route to anything the game hides. The guestbook is
// fixed text: nobody can sign it, and nothing typed anywhere is kept or sent.

/** The board's number, as the game prints it (tests check it matches src/engine/mail.ts). */
export const KEYHOLE_NUMBER = '555-0193';
export const HOMEPAGE_PATH = '/~tumbler';

export interface Entry {
  name: string;
  /** MM/DD/YY, as a 1996 guestbook would. */
  date: string;
  from: string;
  text: string;
}

export const GUESTBOOK: Entry[] = [
  { name: 'MOTHBALL', date: '11/03/96', from: 'the 7th floor', text: 'Cool page!!! Miss the board. Still stuck on floor 7 of THE MERIDIAN. Do NOT tell me how.' },
  { name: 'Wayne (aged 14)', date: '10/29/96', from: 'my mums computer', text: 'BIGHEADS still works if you type it really fast. Def.' },
  { name: 'LANTERN', date: '10/21/96', from: 'counting', text: 'There are more corridors in that hotel than there are floors. I have checked.' },
  { name: 'NIGHTJAR', date: '10/02/96', from: 'nights', text: 'Signed at 3:12am. Why is your counter going backwards when I am not looking?' },
  { name: 'a visitor', date: '09/14/96', from: '', text: 'hello?' },
  { name: 'ROOM4', date: '??/??/??', from: 'floor 13', text: 'Still here.' },
];

export interface RingSite {
  name: string;
  /** What happens when you follow the link in 1996. */
  status: string;
}

export const WEBRING: RingSite[] = [
  { name: "Dot's Patience Strategies", status: 'This site has moved. No forwarding address.' },
  { name: 'The Unofficial LOCK-PC 386 FAQ', status: 'Error 404: the FAQ has been asked too often.' },
  { name: 'Modem Noises Archive (now with sound!)', status: 'Connecting... connecting... NO CARRIER.' },
  { name: 'Night Porters of the Web', status: 'Closed for the night. Try again in the morning.' },
];

/** The hit counter: where it had got to when TUMBLER stopped updating, plus this browser's own visits. */
export const COUNTER_BASE = 4117;

/** Six digits, zero-padded, like an odometer. */
export const counterDigits = (visits: number) => String(COUNTER_BASE + Math.max(0, Math.floor(visits))).padStart(6, '0').slice(-6);

/** The ring's next, previous or random site, as an index into WEBRING. */
export function ringStep(from: number, how: 'prev' | 'next' | 'random', rnd: () => number = Math.random): number {
  const n = WEBRING.length;
  if (how === 'next') return (from + 1 + n) % n;
  if (how === 'prev') return (from - 1 + n) % n;
  return Math.floor(rnd() * n) % n;
}
