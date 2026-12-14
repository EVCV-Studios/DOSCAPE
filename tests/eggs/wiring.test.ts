// The pieces that wire the four easter eggs into the game: the numbers and codes the
// mail and the programs must agree on, the secrets, the achievements, the hint list.

import { describe, it, expect } from 'vitest';
import { BBS_NUMBER as MAIL_BBS, SHOP_NUMBER, PATIENCE_CODE as MAIL_CODE, storyMail } from '../../src/engine/mail';
import { BOOK } from '../../src/engine/mailbook';
import { BBS_NUMBER, BBS_DIGITS, atStep } from '../../src/eggs/bbs';
import { PATIENCE_CODE, isPatienceCode } from '../../src/eggs/patience';
import { GENERIC_HINTS, nextGenericHint } from '../../src/eggs/hints';
import { achievements, achieveLogText } from '../../src/engine/achievements';
import { SECRETS, newProfile, fixProfile, exportCode, importCode } from '../../src/profile';
import { dosStep } from '../../src/engine/dos';
import { dosExtras } from '../../src/engine/extras';

// Story day n, the hand-written mail (the BBS number and the card code are story mail).
const text = (day: number) => storyMail(BOOK, day)!.body.join('\n');

describe('one source of truth for the shared constants', () => {
  it('the eggs use the very values the mail module holds', () => {
    expect(BBS_NUMBER).toBe(MAIL_BBS);
    expect(PATIENCE_CODE).toBe(MAIL_CODE);
  });
  it('story day 5 contains the BBS number, and dialling it connects', () => {
    expect(text(5)).toContain(BBS_NUMBER);
    expect(atStep(`ATDT ${BBS_NUMBER}`)?.connect).toBe('bbs');
    expect(BBS_DIGITS).toBe(BBS_NUMBER.replace(/\D/g, ''));
  });
  it('the shop number is printed in plain sight: story day 5 and MODEM.TXT', () => {
    expect(text(5)).toContain(SHOP_NUMBER);
    expect(dosStep(['DOS'], 'type modem.txt').lines.map((l) => l.text).join('\n')).toContain(SHOP_NUMBER);
    expect(atStep(`ATDT ${SHOP_NUMBER}`)?.connect).toBe('shop');
  });
  it('story day 12 contains the Patience code, and the game accepts it', () => {
    expect(text(12)).toContain(PATIENCE_CODE);
    expect(isPatienceCode(PATIENCE_CODE)).toBe(true);
  });
});

describe('secrets and achievements for the programs', () => {
  const ids = ['bbs-connect', 'patience-register', 'patience-win', 'leaves-run'];
  it('SECRETS lists the three secrets, and not the win flag', () => {
    expect([...SECRETS]).toEqual(['panes', 'setup', 'bbs', 'patience', 'leaves']);
    expect((SECRETS as readonly string[]).includes('patience-win')).toBe(false);
  });
  it('the four achievements are hidden until earned, and follow the secrets', () => {
    const p = newProfile(0);
    const on = () => new Set(achievements(p).filter((a) => a.unlocked).map((a) => a.id));
    for (const id of ids) expect(achievements(p).find((a) => a.id === id)?.hidden, id).toBe(true);
    p.secrets.push('bbs');
    expect(on()).toEqual(new Set(['bbs-connect']));
    p.secrets.push('patience', 'leaves', 'patience-win');
    expect(on()).toEqual(new Set(ids));
    const log = achieveLogText(p).join('\n');
    for (const t of ['ONLINE', 'PAID IN FULL', 'THE GHOST BOWS', 'AUTUMN']) expect(log).toContain(`[X] ${t}`);
  });
});

describe('the profile keeps the Patience deal count', () => {
  it('starts at 0, is filled in for an old profile, and survives a save code', () => {
    expect(newProfile(0).patienceDeals).toBe(0);
    const old = { v: 1, name: 'OLD', created: 1, settings: {}, chapters: {}, secrets: [], notes: '', owned: [] } as never;
    expect(fixProfile(old).patienceDeals).toBe(0);
    expect(fixProfile({ ...newProfile(0), patienceDeals: -3 }).patienceDeals).toBe(0);
    expect(fixProfile({ ...newProfile(0), patienceDeals: 'x' as never }).patienceDeals).toBe(0);
    const p = newProfile(0);
    p.patienceDeals = 31;
    expect(importCode(exportCode(p, null))?.p.patienceDeals).toBe(31);
  });
});

describe('the screensaver generic hints', () => {
  it('are short, and one nudges toward the modem and one toward the mail', () => {
    for (const h of GENERIC_HINTS) expect(h.length, h).toBeLessThanOrEqual(60);
    expect(GENERIC_HINTS.length).toBeLessThanOrEqual(12);
    expect(GENERIC_HINTS.some((h) => /ATDT/.test(h))).toBe(true);
    expect(GENERIC_HINTS.some((h) => /MAIL/.test(h))).toBe(true);
  });
  it('rotate, and wrap round', () => {
    const seen = Array.from({ length: GENERIC_HINTS.length * 2 }, () => nextGenericHint());
    expect(new Set(seen)).toEqual(new Set(GENERIC_HINTS));
    expect(seen.slice(0, GENERIC_HINTS.length)).toEqual(seen.slice(GENERIC_HINTS.length));
  });
});

describe('MODEM.TXT', () => {
  it('is on the drive in C:\DOS and explains ATDT without giving the board\'s number away', () => {
    const t = dosStep(['DOS'], 'type modem.txt', new Date(), dosExtras(newProfile(0))).lines.map((l) => l.text).join('\n');
    expect(t).toContain('ATDT');
    expect(t).not.toContain(BBS_NUMBER);
    expect(dosStep(['DOS'], 'dir').lines.map((l) => l.text).join('\n')).toMatch(/MODEM\s+TXT/);
  });
});
