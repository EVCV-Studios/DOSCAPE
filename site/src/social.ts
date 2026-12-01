// The game's social accounts, for the footer's "Follow" list and the
// Organization's `sameAs` (seo.ts). Empty until the accounts are made: the
// footer hides the list while it is empty. See docs/WEBSITE.md, "Social".

export interface Social {
  label: string;
  /** Where the link goes (an invite, a channel). */
  href: string;
  /** The account's profile address, if `href` is something else (e.g. a Discord invite). */
  profile?: string;
}

export const SOCIAL: Social[] = [];
