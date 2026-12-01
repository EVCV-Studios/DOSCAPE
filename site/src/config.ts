// Where things live. The site is served from SITE_URL with the game at /play/
// (docs/WEBSITE.md). In development the game runs on its own Vite server, so
// "Play" links point there instead.

/** The domain is not bought yet: change it here (and in site/prerender.mjs, site/public/_headers, site/index.html). */
export const SITE_URL = 'https://doscape.com';

export const PLAY_URL = import.meta.env.DEV ? `http://${location.hostname}:5173/` : '/play/';

export const SUPPORT_EMAIL = 'support@doscape.com';
export const PRESS_EMAIL = 'support@doscape.com';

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
