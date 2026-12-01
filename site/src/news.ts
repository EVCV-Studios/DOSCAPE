// News: release notes, what's coming, known problems. Shown at /news, and
// written by the build to /news.json (for the game and apps to fetch later)
// and /news.xml (RSS). Newest first. How to post: docs/WEBSITE.md, "News".

export type NewsKind = 'update' | 'coming' | 'issue';

export interface NewsPost {
  /** Stable, used as the #anchor and the RSS guid. Never change it once posted. */
  id: string;
  kind: NewsKind;
  /** ISO date (YYYY-MM-DD) it was posted. */
  date: string;
  title: string;
  /** One paragraph per entry. */
  body: string[];
  /** "issue" posts: true once fixed. */
  fixed?: boolean;
}

export const NEWS: NewsPost[] = [
  {
    id: 'website-up',
    kind: 'update',
    date: '2026-12-01',
    title: 'The DOSCAPE website is up',
    body: [
      'DOSCAPE has a home on the web: how to play, every disk and its chapters, the press kit and help.',
      'Disk 1 (chapters 1 to 10) is free. Disk 2, The Sewers, adds chapters 11 to 20.',
    ],
  },
  {
    id: 'apps-in-testing',
    kind: 'coming',
    date: '2026-12-01',
    title: 'Android and iPhone apps',
    body: ['The phone apps are in testing on Google Play and TestFlight. They show the game on an old beige monitor with a keyboard below it.'],
  },
];

/** "1 December 2026". */
export function newsDay(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export const KIND_LABEL: Record<NewsKind, string> = { update: 'UPDATE', coming: 'COMING SOON', issue: 'KNOWN PROBLEM' };
