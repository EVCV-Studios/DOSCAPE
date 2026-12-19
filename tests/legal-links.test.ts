// The privacy policy and terms must be reachable from inside the game: Apple asks for both in an app
// that sells auto-renewing subscriptions (guideline 3.1.2), and Google Play for the privacy policy.

import { describe, it, expect } from 'vitest';
import { LEGAL, legalItems } from '../src/ui/legalLinks';
import { membershipPage, productPage } from '../src/ui/storePages';
import { DISKS, MEMBERSHIPS } from '../src/store';
import { newProfile } from '../src/profile';
import type { App } from '../src/ui/pages';

const LABELS = ['Privacy policy', 'Terms of service'];

const fakeApp = () => ({
  profile: newProfile(Date.now()),
  billing: { kind: 'preview' },
  menu: { open: () => undefined, back: () => undefined },
}) as unknown as App;

describe('legal links', () => {
  it('point at the live pages on playdoscape.com', () => {
    expect(LEGAL.privacy).toBe('https://playdoscape.com/legal/privacy-policy');
    expect(LEGAL.terms).toBe('https://playdoscape.com/legal/terms-of-service');
  });

  it('open in a new tab or the phone browser, never in place of the game', () => {
    const opened: string[][] = [];
    const items = legalItems((url, target, features) => opened.push([url, target, features]));
    expect(items.map((i) => i.label)).toEqual(LABELS);
    items.forEach((i) => i.act!());
    expect(opened).toEqual([
      [LEGAL.privacy, '_blank', 'noopener,noreferrer'],
      [LEGAL.terms, '_blank', 'noopener,noreferrer'],
    ]);
  });

  it('are on the LOCKNET membership page, with the renewal terms', () => {
    const page = membershipPage(fakeApp());
    expect(page.items().map((i) => i.label)).toEqual(expect.arrayContaining(LABELS));
    expect(page.body!(60).join(' ')).toContain('renew automatically until you cancel');
  });

  it('are on each membership plan next to ORDER, with price, length and renewal', () => {
    for (const m of MEMBERSHIPS) {
      const page = productPage(fakeApp(), m);
      const labels = page.items().map((i) => i.label);
      expect(labels).toEqual(expect.arrayContaining(['Order', ...LABELS]));
      expect(page.body!(60).join(' ')).toMatch(new RegExp(`${m.days === 365 ? 'a year' : 'a month'}\\. Renews automatically until you cancel it`));
    }
  });

  it('are not added to one-off purchases like a disk', () => {
    const labels = productPage(fakeApp(), DISKS.find((d) => d.status === 'sale')!).items().map((i) => i.label);
    expect(labels).not.toContain('Privacy policy');
  });
});
