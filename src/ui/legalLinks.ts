// Links to the privacy policy and the terms, from inside the game. The stores ask for them: Apple wants
// both in any app that sells auto-renewing subscriptions (guideline 3.1.2), and Google Play wants the
// privacy policy reachable from inside the app. They sit on the LOCKNET membership pages, the order form
// for a membership, and ABOUT.
//
// In the apps, Capacitor sends any address outside the app to the phone's own browser; on the web it opens
// a new tab, so the game keeps running behind it.

import type { Item } from './menu';

const SITE = 'https://playdoscape.com';

export const LEGAL = {
  privacy: `${SITE}/legal/privacy-policy`,
  terms: `${SITE}/legal/terms-of-service`,
} as const;

/** Open an outside page without leaving the game. */
export function openLink(url: string, open: (url: string, target: string, features: string) => unknown = window.open.bind(window)): void {
  open(url, '_blank', 'noopener,noreferrer');
}

/** Two menu lines: PRIVACY POLICY and TERMS OF SERVICE. */
export function legalItems(open?: Parameters<typeof openLink>[1]): Item[] {
  return [
    { label: 'Privacy policy', info: () => 'Opens playdoscape.com/legal/privacy-policy in your browser.', act: () => openLink(LEGAL.privacy, open) },
    { label: 'Terms of service', info: () => 'Opens playdoscape.com/legal/terms-of-service in your browser.', act: () => openLink(LEGAL.terms, open) },
  ];
}
