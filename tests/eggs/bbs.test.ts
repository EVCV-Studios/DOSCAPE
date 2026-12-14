import { describe, it, expect } from 'vitest';
import {
  atStep, bbsStart, bbsStep, bbsPrompt, BBS_NUMBER, BBS_DIGITS, BOARDS, BULLETINS, wrongNumberReply, cleanNumber,
} from '../../src/eggs/bbs';
import { SHOP_NUMBER } from '../../src/engine/mail';

const txt = (r: { lines: { text: string }[] }) => r.lines.map((l) => l.text).join('\n');

describe('modem', () => {
  it('connects on the real number, however it is typed', () => {
    for (const cmd of [`ATDT ${BBS_NUMBER}`, 'ATDT5550193', 'ATDT 5550193', 'atdt 555-0193', 'ATDP 555-0193', 'ATD 555 0193', 'ATDT 555.0193']) {
      const r = atStep(cmd);
      expect(r?.connect, cmd).toBe('bbs');
      expect(r?.seq?.some((l) => l.text === 'CONNECT 2400')).toBe(true);
    }
    expect(cleanNumber(BBS_NUMBER)).toBe(BBS_DIGITS);
  });
  it('reaches the shop on its own number, and never the board', () => {
    for (const cmd of [`ATDT ${SHOP_NUMBER}`, `atdt${cleanNumber(SHOP_NUMBER)}`, `ATDP ${SHOP_NUMBER}`]) {
      const r = atStep(cmd);
      expect(r?.connect, cmd).toBe('shop');
      expect(r?.sound).toBe('dial-connect');
      expect(r?.seq?.some((l) => l.text === 'CONNECT 2400')).toBe(true);
      expect(r?.seq?.some((l) => l.text.endsWith('MAIL ORDER'))).toBe(true);
    }
    expect(SHOP_NUMBER).toMatch(/^555-01\d\d$/); // the range kept for fiction: never a real phone
    expect(atStep(`ATDT ${BBS_NUMBER}`)?.seq?.some((l) => l.text.endsWith('MAIL ORDER'))).toBe(false);
  });
  it('answers wrong numbers with BUSY or NO CARRIER, the same way every time', () => {
    const seen = new Set<string>();
    for (let n = 0; n < 40; n++) {
      const cmd = `ATDT 555-${String(1000 + n)}`;
      const a = atStep(cmd)!;
      expect(a.connect).toBeUndefined();
      expect(txt(a)).toMatch(/BUSY|NO CARRIER/);
      expect(txt(atStep(cmd)!)).toBe(txt(a));
      seen.add(wrongNumberReply(cleanNumber(cmd)));
    }
    expect(seen.size).toBe(2); // both replies occur
  });
  it('knows a few AT commands and leaves other words to DOS', () => {
    expect(txt(atStep('AT')!)).toBe('OK');
    expect(txt(atStep('ATZ')!)).toBe('OK');
    expect(txt(atStep('ATDT')!)).toBe('ERROR');
    expect(txt(atStep('ATI')!)).toContain('2400');
    expect(atStep('ATTRIB')).toBeNull();
    expect(atStep('DIR')).toBeNull();
    expect(atStep('ATHENS')).toBeNull();
  });
});

describe('the board', () => {
  it('starts at the main menu', () => {
    const r = bbsStart('ZOE');
    expect(r.state.screen).toBe('main');
    expect(txt(r)).toContain('ZOE');
    expect(bbsPrompt(r.state)).toMatch(/MAIN/);
  });
  it('navigates boards, posts, bulletins and who is online', () => {
    let s = bbsStart().state;
    let r = bbsStep(s, 'm'); s = r.state;
    expect(s.screen).toBe('boards');
    expect(txt(r)).toContain(BOARDS[0].name);
    r = bbsStep(s, '1'); s = r.state;
    expect(s.screen).toBe('board');
    r = bbsStep(s, '1'); s = r.state;
    expect(s.screen).toBe('post');
    expect(txt(r)).toContain(BOARDS[0].posts[0].subject);
    r = bbsStep(s, 'n'); s = r.state;
    expect(s.post).toBe(1);
    r = bbsStep(s, 'p'); s = r.state;
    expect(s.post).toBe(0);
    expect(txt(bbsStep(s, 'p'))).toMatch(/first/);
    r = bbsStep(s, 'q'); s = r.state;
    expect(s.screen).toBe('board');
    s = bbsStep(s, 'q').state; s = bbsStep(s, 'q').state;
    expect(s.screen).toBe('main');
    r = bbsStep(s, 'b'); s = r.state;
    expect(s.screen).toBe('bulletins');
    r = bbsStep(s, '1'); s = r.state;
    expect(txt(r)).toContain(BULLETINS[0].title);
    s = bbsStep(s, '').state; s = bbsStep(s, 'q').state;
    expect(s.screen).toBe('main');
    r = bbsStep(s, 'w');
    expect(r.state.screen).toBe('who');
    expect(txt(r)).toMatch(/TUMBLER/);
  });
  it('does not run off the end of a board, and complains about nonsense', () => {
    let s = bbsStart().state;
    s = bbsStep(s, 'm').state; s = bbsStep(s, '1').state;
    s = bbsStep(s, String(BOARDS[0].posts.length)).state;
    expect(txt(bbsStep(s, 'n'))).toMatch(/last/);
    expect(bbsStep(s, 'n').state.post).toBe(BOARDS[0].posts.length - 1);
    expect(txt(bbsStep(bbsStart().state, 'zzz'))).toMatch(/\?\?/);
    expect(bbsStep(bbsStart().state, 'zzz').hangup).toBeUndefined();
    s = bbsStep(bbsStart().state, 'm').state;
    expect(bbsStep(s, '99').state.screen).toBe('boards');
  });
  it('hangs up on goodbye, from anywhere', () => {
    let s = bbsStart().state;
    let r = bbsStep(s, 'g');
    expect(r.hangup).toBe(true);
    expect(txt(r)).toContain('NO CARRIER');
    s = bbsStep(bbsStep(bbsStart().state, 'm').state, '2').state;
    r = bbsStep(s, 'G');
    expect(r.hangup).toBe(true);
  });
  it('is pure: the old state is never changed', () => {
    const s = bbsStart().state;
    const copy = JSON.stringify(s);
    bbsStep(s, 'm');
    expect(JSON.stringify(s)).toBe(copy);
  });
  it('keeps every line within the 80-column screen', () => {
    for (const b of BOARDS) for (const p of b.posts) for (const l of [...p.body, `${p.subject}`]) expect(l.length).toBeLessThanOrEqual(78);
    let s = bbsStart().state;
    const all = [txt(bbsStart())];
    for (const cmd of ['m', '1', '1', 'n', 'q', 'q', 'q', 'b', '1', '', 'q', 'w', '']) {
      const r = bbsStep(s, cmd); s = r.state; all.push(txt(r));
    }
    for (const l of all.join('\n').split('\n')) expect(l.length).toBeLessThanOrEqual(78);
  });
});
