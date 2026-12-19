// The game's social accounts, for the footer's "Follow" list, the press kit's
// "Follow" section and the Organization's `sameAs` (seo.ts).
//
// Every planned account is listed here with the handle to try first
// (docs/social/README.md), all `live: false`. Nothing is shown on the site
// until its flag is flipped: ACCOUNTS is the plan, SOCIAL is what the site
// uses, and SOCIAL only ever holds live accounts. While none are live, the
// footer and the press kit hide their Follow lists (as before).
// To flip one: docs/WEBSITE.md, "Social".

export interface Social {
  /** Stable key (also the short link's name: /discord). */
  id: string;
  /** Name of the platform, as shown in the footer. */
  label: string;
  /** The handle we are going for (or got: correct it when the real one differs). */
  handle: string;
  /** Where the link goes: an https address. */
  href: string;
  /** The account's profile address, if `href` is something else (e.g. a Discord invite). */
  profile?: string;
  /** Only live accounts are shown anywhere on the site. Flip it once the account is public. */
  live: boolean;
}

export const ACCOUNTS: Social[] = [
  // Discord goes through our own short link (site/public/_redirects): set the
  // invite there first, then flip `live`.
  { id: 'discord', label: 'Discord', handle: 'DOSCAPE server', href: 'https://playdoscape.com/discord', live: true },
  { id: 'youtube', label: 'YouTube', handle: '@PlayDOSCAPE', href: 'https://www.youtube.com/@PlayDOSCAPE', live: true },
  { id: 'tiktok', label: 'TikTok', handle: '@playdoscape', href: 'https://www.tiktok.com/@playdoscape', live: true },
  { id: 'bluesky', label: 'Bluesky', handle: '@playdoscape.com', href: 'https://bsky.app/profile/playdoscape.com', live: true },
  { id: 'instagram', label: 'Instagram', handle: '@doscape', href: 'https://www.instagram.com/doscape', live: false },
  { id: 'threads', label: 'Threads', handle: '@doscape', href: 'https://www.threads.net/@doscape', live: false },
  { id: 'facebook', label: 'Facebook', handle: 'DOSCAPE', href: 'https://www.facebook.com/doscape', live: false },
  { id: 'x', label: 'X', handle: '@DOSCAPE', href: 'https://x.com/DOSCAPE', live: false },
  { id: 'reddit', label: 'Reddit', handle: 'r/DOSCAPE', href: 'https://www.reddit.com/r/DOSCAPE', live: false },
  { id: 'itch', label: 'itch.io', handle: 'evcv-studios', href: 'https://evcv-studios.itch.io/doscape', live: false },
  { id: 'twitch', label: 'Twitch', handle: 'doscape', href: 'https://www.twitch.tv/doscape', live: false },
  { id: 'linkedin', label: 'LinkedIn', handle: 'EVCV Studios', href: 'https://www.linkedin.com/company/evcv-studios', live: false },
];

/** Only the accounts that are live (the plan, filtered). */
export const liveAccounts = (list: readonly Social[]): Social[] => list.filter((s) => s.live);

/** What the site shows: live accounts only. */
export const SOCIAL: Social[] = liveAccounts(ACCOUNTS);
