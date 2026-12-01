// What a brand-new player meets first: replies to commands nothing understood, HELP, two-word
// verbs, leaving a terminal quiz, the searchlight's first step, and the chapter 1 / 2 edits that
// came out of the blind play-test.

import { describe, it, expect } from 'vitest';
import { registerChapter, startChapter, chapterOf } from '../src/engine/chapters';
import { parse } from '../src/engine/parser';
import { step, stage, hintsFor, isFallbackReply, solvePuzzle, type State, type Line } from '../src/engine/game';
import { fallbackReply } from '../src/engine/replies';

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const text = (lines: Line[]) => lines.map((l) => l.text).join('\n');
const run = (s: State, cmds: string[]) => cmds.map((c) => text(step(s, c)));
const lastOf = (s: State, cmds: string[]) => run(s, cmds).pop() as string;

/** A small chapter whose rules catch the verbs a two-word command is turned into. */
const verbChapter = (n: number): Data => ({
  chapter: n, title: 'VERBS', blurb: 'Words.', par: 5,
  start: { room: 'hall' }, intro: ['A hall.'],
  extra_verbs: ['wear', 'put', 'extinguish', 'blow', 'turn', 'dance'],
  items: {},
  rooms: {
    hall: {
      area: 'HALL', look: [{ say: 'A hall.' }],
      rules: [
        { verbs: ['extinguish'], nouns: ['candle'], say: 'EXTINGUISH rule.' },
        { verbs: ['blow'], nouns: ['whistle'], say: 'BLOW rule.' },
        { verbs: ['wear'], nouns: ['coat'], say: 'WEAR rule.' },
        { verbs: ['put'], nouns: ['hat'], say: 'PUT rule.' },
        { verbs: ['turn'], nouns: ['dial'], say: 'TURN rule.' },
        { verbs: ['use'], nouns: ['scarf'], say: 'USE rule.' },
        { verbs: ['take'], nouns: ['box'], say: 'TAKE rule.' },
        { verbs: ['open'], nouns: ['lid'], say: 'OPEN rule.' },
        { verbs: ['search'], nouns: ['rug'], say: 'SEARCH rule.' },
        { verbs: ['dance'], nouns: ['floor'], say: 'DANCE rule.' },
      ],
    },
  },
  hints: [{ id: 'only', lines: ['Look.'] }],
  solution: ['look'],
});

registerChapter(verbChapter(91), { source: 'verbs91.json' });

describe('replies to a command nothing understood', () => {
  it('say what the game actually knows, by verb', () => {
    const s = startChapter(1, 0);
    step(s, 'search');
    step(s, 'light match');
    expect(lastOf(s, ['examine glow'])).toBe('You see nothing special about the glow.');
    expect(lastOf(s, ['examine'])).toBe('Examine what?');
    expect(lastOf(s, ['take wall'])).toBe("You can't take that.");
    expect(lastOf(s, ['take'])).toBe('Take what?');
    expect(lastOf(s, ['pick up matches'])).toBe('You already have that.');
    expect(lastOf(s, ['open floor'])).toBe("You can't see how to do that.");
    expect(lastOf(s, ['use'])).toBe('Use what?');
    step(s, 'n');
    expect(lastOf(s, ['search floor'])).toBe('You search the floor and find nothing.');
    expect(lastOf(s, ['dance'])).toBe("I don't know how to dance.");
    expect(lastOf(s, ['frobnicate widget'])).toBe("I don't know how to frobnicate.");
    expect(lastOf(s, ['say hello'])).toBe('You say it aloud. Nobody answers.');
    expect(lastOf(s, ['enter 12'])).toBe('There is nothing here to type that into.');
  });

  it('are the same every time: nothing depends on the move count or chance', () => {
    const a = startChapter(1, 0);
    const b = startChapter(1, 0);
    b.moves = 12345;
    for (const c of ['examine glow', 'take wall', 'dance', 'open floor']) {
      expect(text(step(a, c))).toBe(text(step(b, c)));
      expect(text(step(a, c))).toBe(text(step(a, c)));
    }
  });

  it('no longer use the old refusing lines', () => {
    const s = startChapter(1, 0);
    const lines = run(s, ['dance', 'take wall', 'examine glow', 'open floor', 'xyz', 'search', 'jump', 'sing loudly']).join('\n');
    for (const old of ['Bad command or file name.', "I don't understand that", 'Nothing happens.', "That doesn't seem to work here.", 'You consider it.']) {
      expect(lines).not.toContain(old);
    }
  });

  it('call a verb the chapter uses elsewhere "not that" rather than unknown', () => {
    const s = startChapter(91, 0);
    expect(lastOf(s, ['dance'])).toBe('Dance what?');
    expect(lastOf(s, ['dance upstairs'])).toBe("You can't see how to do that.");
    expect(lastOf(s, ['sing'])).toBe("I don't know how to sing.");
  });

  it('are recognised by isFallbackReply, and a real answer is not', () => {
    const s = startChapter(1, 0);
    step(s, 'search');
    step(s, 'light match');
    for (const c of ['examine glow', 'take wall', 'dance', 'open floor', 'say hi']) {
      const lines = step(s, c);
      expect(lines.length).toBe(1);
      expect(isFallbackReply(lines[0].text)).toBe(true);
    }
    expect(isFallbackReply('You lie down. It is very uncomfortable. You get back up.')).toBe(false);
    expect(isFallbackReply('Cell, north end')).toBe(false);
  });

  it('is a function of the command only (fallbackReply)', () => {
    const ch = chapterOf(startChapter(1, 0))!;
    expect(fallbackReply(ch, parse('pick up spoon'))).toBe("You can't take that.");
    expect(fallbackReply(ch, parse('turn on lamp'))).toBe("You can't see how to do that.");
    expect(fallbackReply(ch, parse('turn on'))).toBe('Turn on what?');
  });
});

describe('HELP', () => {
  it('lists WAIT', () => {
    const s = startChapter(1, 0);
    const help = text(step(s, 'help'));
    expect(help).toMatch(/^ {2}WAIT \(Z\) {2,}let a moment pass$/m);
    // Same style as its neighbours: the description starts in the same column.
    const lines = help.split(/\r?\n/);
    expect(lines.find((l) => l.includes('WAIT'))!.indexOf('let')).toBe(lines.find((l) => l.includes('answer a riddle'))!.indexOf('answer'));
  });
});

describe('two-word verbs', () => {
  it('are turned into the verbs chapters use', () => {
    expect(parse('pick up matches')).toMatchObject({ verb: 'take', obj: 'matches' });
    expect(parse('look under bunk')).toMatchObject({ verb: 'search', obj: 'bunk' });
    expect(parse('look inside bunk')).toMatchObject({ verb: 'search', obj: 'bunk' });
    expect(parse('look behind the painting')).toMatchObject({ verb: 'search', obj: 'painting' });
    expect(parse('look in box')).toMatchObject({ verb: 'examine', obj: 'box' });
    expect(parse('turn on lamp')).toMatchObject({ verb: 'use', obj: 'lamp' });
    expect(parse('switch on lamp')).toMatchObject({ verb: 'use', obj: 'lamp' });
    expect(parse('put out candle')).toMatchObject({ verb: 'extinguish', obj: 'candle', alts: ['put'] });
    expect(parse('blow out the candle')).toMatchObject({ verb: 'extinguish', obj: 'candle', alts: ['blow'] });
    expect(parse('turn off lamp')).toMatchObject({ verb: 'extinguish', obj: 'lamp', alts: ['turn'] });
    expect(parse('switch off lamp')).toMatchObject({ verb: 'extinguish', obj: 'lamp' });
    expect(parse('put on coat')).toMatchObject({ verb: 'wear', obj: 'coat', alts: ['put'] });
    // "take off" stays plain TAKE, as it always was (a new reading could work machinery: "take off winch").
    expect(parse('take off coat')).toMatchObject({ verb: 'take' });
    expect(parse('take off coat').alts).toBeUndefined();
    // On their own, "look inside/behind" stay LOOK: a bare phrase must not search (and pick something up).
    expect(parse('look inside')).toMatchObject({ verb: 'look', obj: '' });
    expect(parse('look behind')).toMatchObject({ verb: 'look', obj: '' });
  });

  it('remember what the player typed', () => {
    expect(parse('put out candle').said).toBe('put out');
    expect(parse('dance wildly').said).toBe('dance');
    expect(parse('n').said).toBe('n');
  });

  it('do not change one-word commands, or "put X on Y"', () => {
    expect(parse('put key on hook')).toMatchObject({ verb: 'put', obj: 'key', obj2: 'hook' });
    expect(parse('take lamp')).toMatchObject({ verb: 'take', obj: 'lamp' });
    expect(parse('wear coat')).toMatchObject({ verb: 'wear', obj: 'coat' });
    expect(parse('turn dial')).toMatchObject({ verb: 'turn', obj: 'dial' });
    expect(parse('look')).toMatchObject({ verb: 'look', obj: '' });
    expect(parse('look lamp')).toMatchObject({ verb: 'look', obj: 'lamp' });
    expect(parse('put out candle').obj2).toBe('');
  });

  it('reach a rule written for the new verb OR the verb they always reached', () => {
    const s = startChapter(91, 0);
    expect(lastOf(s, ['put out candle'])).toBe('EXTINGUISH rule.');
    expect(lastOf(s, ['blow out candle'])).toBe('EXTINGUISH rule.');
    expect(lastOf(s, ['turn off candle'])).toBe('EXTINGUISH rule.');
    expect(lastOf(s, ['switch off candle'])).toBe('EXTINGUISH rule.');
    // A chapter that only knew the old reading keeps working:
    expect(lastOf(s, ['blow out whistle'])).toBe('BLOW rule.');
    expect(lastOf(s, ['put on coat'])).toBe('WEAR rule.');
    expect(lastOf(s, ['put on hat'])).toBe('PUT rule.');
    expect(lastOf(s, ['put on scarf'])).not.toBe('USE rule.'); // "put on" never works a USE rule (machinery)
    expect(lastOf(s, ['turn off dial'])).toBe('TURN rule.');
    expect(lastOf(s, ['pick up box'])).toBe('TAKE rule.');
    expect(lastOf(s, ['take off box'])).toBe('TAKE rule.');
    expect(lastOf(s, ['look under rug'])).toBe('SEARCH rule.');
    expect(lastOf(s, ['look inside rug'])).toBe('SEARCH rule.');
    expect(lastOf(s, ['look behind rug'])).toBe('SEARCH rule.');
  });

  it('work in chapter 1: look under, and pick up (as take)', () => {
    const s = startChapter(1, 0);
    step(s, 'search');
    step(s, 'light match');
    step(s, 'n');
    expect(text(step(s, 'pick up bunk'))).toBe("You can't take that.");
    expect(text(step(s, 'look under bunk'))).toContain('teaspoon');
    expect(s.inv).toContain('spoon');
  });
});

describe('leaving a terminal quiz with QUIT', () => {
  const quizChapter = (n: number): Data => ({
    chapter: n, title: 'QUIZ', blurb: 'Questions.', par: 5,
    start: { room: 'desk' }, intro: ['A desk.'],
    puzzles: {
      quiz: {
        type: 'terminal-quiz', status: 'TERM', prompt: 'T>', start: [{ sys: 'HELLO' }],
        questions: [{ q: 'Q1/3 ONE?', a: ['1'] }, { q: 'Q2/3 TWO?', a: ['2'] }, { q: 'Q3/3 THREE?', a: ['3'] }],
        quit: ['quit'], logoff: 'BYE.', correct: 'OK.', denied: 'NO.', done: [{ set: 'finished' }], shuffle: true,
      },
    },
    rooms: { desk: { area: 'DESK', look: [{ say: 'A desk.' }], rules: [{ nouns: ['terminal'], puzzle: 'quiz' }] } },
    hints: [{ id: 'only', lines: ['Answer.'] }],
    solution: ['use terminal', '1', '2', '3'],
  });

  registerChapter(quizChapter(92), { source: 'quiz92.json' });

  it('keeps the answers already given, and carries on at the same question', () => {
    const s = startChapter(92, 0);
    step(s, 'use terminal');
    step(s, '1');
    expect(s.quizIndex).toBe(1);
    expect(text(step(s, 'quit'))).toBe('BYE.');
    expect(s.mode).toBe('play');
    expect(s.quizIndex).toBe(1);
    const back = text(step(s, 'use terminal'));
    expect(back).toContain('HELLO');
    expect(back).toContain('Q2/3 TWO?');
    expect(back).not.toContain('Q1/3');
    expect(back).toContain('earlier answers were kept');
    expect(s.mode).toBe('quiz');
    expect(s.quizIndex).toBe(1);
    // Question 2 is the one that counts now, then question 3, then the quiz is done.
    expect(text(step(s, '1'))).toContain('NO.');
    step(s, '2');
    step(s, '3');
    expect(s.mode).toBe('play');
    expect(s.flags.finished).toBe(true);
  });

  it('starts at the first question when nothing was answered, and again after the quiz was finished', () => {
    const s = startChapter(92, 0);
    step(s, 'use terminal');
    step(s, 'quit');
    expect(text(step(s, 'use terminal'))).toContain('Q1/3');
    expect(text(step(s, 'use terminal'))).not.toContain('earlier answers');
    for (const a of ['1', '2', '3']) step(s, a);
    expect(s.quizIndex).toBe(3);
    const again = text(step(s, 'use terminal'));
    expect(again).toContain('Q1/3');
    expect(s.quizIndex).toBe(0);
  });

  it('resumes inside a shuffled run too, in that run\'s own order', () => {
    const s = startChapter(92, 0, 1); // seed 1: shuffled
    step(s, 'use terminal');
    const first = text(step(s, 'quit'));
    expect(first).toBe('BYE.');
    s.quizIndex = 2;
    expect(text(step(s, 'use terminal'))).toContain('Q3/3');
  });

  it('chapter 1: go and look something up without losing question 1', () => {
    const s = startChapter(1, 0);
    s.room = 'control_desk';
    s.flags.seenDesk = true;
    step(s, 'use computer');
    expect(step(s, '4').some((l) => l.text.includes('CORRECT'))).toBe(true);
    step(s, 'quit');
    expect(s.quizIndex).toBe(1);
    const back = text(step(s, 'use computer'));
    expect(back).toContain('Q2/3');
    step(s, '3');
    step(s, '6');
    expect(s.flags.quizDone).toBe(true);
  });
});

describe('a patrol can say where it points now', () => {
  it('chapter 2: stepping out of the fire exit prints where the beam is, and the doorway says it is in shadow', () => {
    const s = startChapter(2, 0);
    s.room = 'office';
    const out = text(step(s, 'open door'));
    expect(out).toContain('The yard, by the fire exit');
    expect(out).toContain('in shadow');
    expect(out).toContain('WAIT');
    expect(out).toContain('The searchlight beam swings up and rests on the tower.');
    expect(s.beam).toBe(4); // showing it did not move it
    // The first step north is then as dangerous as it always was.
    expect(text(step(s, 'n'))).toContain('SPOTTED');
  });

  it('every layout prints the place its beam really starts at', () => {
    for (const seed of [0, 1, 2]) {
      const s = startChapter(2, 0, seed);
      s.room = 'office';
      const out = step(s, 'north');
      const beamLine = out.filter((l) => l.kind === 'dim').map((l) => l.text).pop()!;
      const ch = chapterOf(s)!;
      const cfg = Object.values(ch.puzzles).find((p) => p.type === 'patrol') as unknown as { cycle: string[]; says: Record<string, string> };
      expect(beamLine, `layout ${seed}`).toBe(cfg.says[cfg.cycle[s.beam!]]);
    }
  });

  it('the yard hint explains the timing', () => {
    const s = startChapter(2, 0);
    s.room = 'yard_door';
    s.flags.powerOn = true;
    s.inv.push('key');
    expect(stage(s)).toBe('yard');
    expect(hintsFor(s, 'yard')[0]).toMatch(/even LOOK/);
    expect(hintsFor(s, 'yard')[0]).toMatch(/window/);
  });
});

describe('chapter 2 hints that stop repeating what was done', () => {
  const inOffice = () => {
    const s = startChapter(2, 0);
    Object.assign(s.flags, { powerOn: true, officeSeen: true });
    s.room = 'office_desk';
    return s;
  };

  it('the first stage still starts with the painting', () => {
    const s = inOffice();
    expect(stage(s)).toBe('safe');
    expect(hintsFor(s, 'safe')[0]).toMatch(/EXAMINE PAINTING/);
  });

  it('SEARCH DESK sets a flag, and the hint no longer sends the player there', () => {
    const s = inOffice();
    step(s, 'search desk');
    expect(s.flags.noteSeen).toBe(true);
    expect(stage(s)).toBe('safe-painting');
    expect(hintsFor(s, 'safe-painting').join(' ')).not.toMatch(/SEARCH DESK/);
    expect(hintsFor(s, 'safe-painting')[0]).toMatch(/EXAMINE PAINTING/);
  });

  it('EXAMINE PAINTING moves it on to the desk', () => {
    const s = inOffice();
    step(s, 'examine painting');
    expect(stage(s)).toBe('safe-note');
    expect(hintsFor(s, 'safe-note').join(' ')).not.toMatch(/EXAMINE PAINTING/);
    expect(hintsFor(s, 'safe-note')[0]).toMatch(/SEARCH DESK/);
  });

  it('doing both leaves only the code', () => {
    const s = inOffice();
    step(s, 'search desk');
    step(s, 'examine painting');
    expect(stage(s)).toBe('safe-code');
    const lines = hintsFor(s, 'safe-code');
    expect(lines.join(' ')).not.toMatch(/EXAMINE PAINTING|SEARCH DESK/);
    expect(lines[lines.length - 1]).toMatch(/The code is \d{3}\./);
  });

  it('keeps the old stage id and its place for saves in progress', () => {
    const ch = chapterOf(startChapter(2, 0))!;
    const ids = ch.hints.map((h) => h.id);
    expect(ids).toContain('safe');
    expect(ids.indexOf('safe-code')).toBeLessThan(ids.indexOf('safe'));
  });
});

describe('chapter 1 edits from the play-test', () => {
  const atBunk = (lit = true) => {
    const s = startChapter(1, 0);
    if (lit) { step(s, 'search'); step(s, 'light match'); }
    step(s, 'n');
    return s;
  };

  it('climbing or standing on the bunk says the vent is within reach', () => {
    for (const c of ['climb bunk', 'stand on bunk', 'go bed', 'climb on the mattress', 'use bunk']) {
      const out = lastOf(atBunk(), [c]);
      expect(out, c).toMatch(/within reach/);
      expect(out, c).toMatch(/vent/);
      expect(out, c).not.toMatch(/lie down|uncomfortable/);
    }
  });

  it('after the vent is open it points at crawling in', () => {
    const s = atBunk();
    Object.assign(s.flags, { ventOpen: true });
    const out = lastOf(s, ['stand on bunk']);
    expect(out).toMatch(/open vent/);
    expect(out).toMatch(/crawl in/);
  });

  it('lying down and sleeping keep the joke', () => {
    for (const c of ['lie on bunk', 'sleep on bunk', 'sit on bed', 'rest on mattress']) {
      expect(lastOf(atBunk(), [c]), c).toBe('You lie down. It is very uncomfortable. You get back up.');
    }
  });

  it('plain waiting is still just waiting', () => {
    expect(lastOf(atBunk(), ['wait'])).toMatch(/^Time passes/);
  });

  it('the win text describes the picture on the plate', () => {
    const ch = chapterOf(startChapter(1, 0))!;
    const art = (Object.values(ch.puzzles).find((p) => p.type === 'slide') as unknown as { art: string[] }).art.join('\n');
    expect(art).toContain('1989');
    const s = startChapter(1, 0);
    s.room = 'corridor';
    step(s, 'examine plate');
    const lines = text(solvePuzzle(s, 'slide'));
    expect(lines).toContain('smiling face');
    expect(lines).toContain('1989');
    expect(lines).not.toContain('profile');
  });
});
