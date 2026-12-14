// /.well-known/security.txt: where to report a security problem (RFC 9116).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { securityTxt } from '../site/securityTxt';

describe('security.txt', () => {
  const now = new Date('2026-12-14T12:34:56.789Z');
  const field = (name: string) => securityTxt(now).split('\n').filter((l) => l.startsWith(`${name}: `)).map((l) => l.slice(name.length + 2));

  it("uses the website's own support address and domain", () => {
    // Read as text: config.ts needs a browser.
    const config = readFileSync('site/src/config.ts', 'utf8');
    const setting = (name: string) => new RegExp(`${name} = '([^']+)'`).exec(config)?.[1];
    expect(field('Contact')).toEqual([`mailto:${setting('SUPPORT_EMAIL')}`]);
    expect(field('Canonical')).toEqual([`${setting('SITE_URL')}/.well-known/security.txt`]);
    expect(field('Preferred-Languages')).toEqual(['en']);
  });

  it('has one end date, in the future and under a year away', () => {
    expect(field('Expires')).toEqual(['2027-11-09T12:34:56Z']);
    const days = (Date.parse(field('Expires')[0]) - now.getTime()) / 86_400_000;
    expect(days).toBeGreaterThan(300);
    expect(days).toBeLessThan(365);
  });
});
