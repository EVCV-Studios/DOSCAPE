// Where things live. The site is served from SITE_URL with the game at /play/
// (docs/WEBSITE.md). In development the game runs on its own Vite server, so
// "Play" links point there instead.

/** The site's domain (the plain .com was taken). To change it, change it here and search the repo for the old one (site/index.html, site/legal/, docs/). */
export const SITE_URL = 'https://playdoscape.com';

export const PLAY_URL = import.meta.env.DEV ? `http://${location.hostname}:5173/` : '/play/';

export const SUPPORT_EMAIL = 'support@playdoscape.com';
export const PRESS_EMAIL = 'support@playdoscape.com';

/**
 * The apps. Flip `live` to true (and fill `url`) when each store listing is
 * public: every "coming soon" badge on the site turns into a link.
 */
export const APPS = {
  ios: { label: 'App Store', live: false, url: '' },
  android: { label: 'Google Play', live: false, url: '' },
  steam: { label: 'Steam', live: false, url: '' },
  itch: { label: 'itch.io', live: false, url: '' },
} as const;
