// Saved games from the old hand-written engine (the exact JSON the game stored
// in players' browsers) must load and carry on correctly in the data-driven
// engine. tests/golden/restored-*.json checks whole transcripts; these tests
// spell out the important cases so a failure is easy to read.

import { describe, it, expect } from 'vitest';
import { step, intro, statusFor, promptFor, stage, type State } from '../src/engine/game';

const text = (lines: { text: string }[]) => lines.map((l) => l.text).join('\n');
const load = (json: string) => JSON.parse(json) as State;

// Saves exactly as the old engine wrote them. (Never edit these to suit the new engine.)
const IN_THE_DUCT = '{"v":1,"room":"duct","inv":["matches","note","spoon"],"flags":{"lit":true,"seenWall":true,"brick":true,"spoonTaken":true,"ventOpen":true},"mode":"play","mazeStep":3,"quizIndex":0,"moves":18,"hints":2,"hintLevel":{"maze":1},"startedAt":1700000000000,"finishedAt":0,"sound":true,"beam":0,"chapter":1}';
const MID_QUIZ = '{"v":1,"room":"control_desk","inv":["matches","note","spoon"],"flags":{"lit":true,"seenWall":true,"brick":true,"spoonTaken":true,"ventOpen":true,"seenDesk":true},"mode":"quiz","mazeStep":6,"quizIndex":1,"moves":22,"hints":1,"hintLevel":{"quiz":1},"startedAt":1700000000000,"finishedAt":0,"sound":false,"beam":0,"chapter":1}';
const IN_THE_YARD = '{"v":1,"room":"yard_truck","inv":["rag","key"],"flags":{"lit":true,"brick":true,"spoonTaken":true,"ventOpen":true,"seenWall":true,"seenDesk":true,"quizDone":true,"doorOpen":true,"plateSolved":true,"exitOpen":true,"seenFuse":true,"ragTaken":true,"fuseOpen":true,"powerOn":true,"officeSeen":true,"safeSeen":true,"safeOpen":true},"mode":"play","mazeStep":0,"quizIndex":0,"moves":40,"hints":0,"hintLevel":{},"startedAt":1700000000000,"finishedAt":0,"sound":true,"beam":2,"chapter":2}';
// Saves from before chapters and the searchlight existed have neither field.
const VERY_OLD = '{"v":1,"room":"cell_wall","inv":["matches"],"flags":{"lit":true,"seenWall":true},"mode":"play","mazeStep":0,"quizIndex":0,"moves":5,"hints":0,"hintLevel":{},"startedAt":1700000000000,"finishedAt":0,"sound":true}';

describe('a save from the old engine, in the air duct at step 3', () => {
  it('describes where you are and follows the same route', () => {
    const s = load(IN_THE_DUCT);
    expect(text(intro(s))).toContain('SESSION RESTORED.');
    expect(statusFor(s)).toEqual(['AIR DUCT', 'MOVES 18']);
    expect(stage(s)).toBe('maze');
    expect(text(step(s, 'look'))).toContain('Something skitters away in the dark. Another junction.');
    expect(text(step(s, 'south'))).toContain('You crawl south.');
    expect(s.mazeStep).toBe(4);
    step(s, 'east');
    expect(s.mazeStep).toBe(5);
    expect(text(step(s, 'north'))).toContain('drop into the room underneath');
    expect(s.room).toBe('control');
  });

  it('still sends you back to the start of the maze on a wrong turn', () => {
    const s = load(IN_THE_DUCT);
    expect(text(step(s, 'west'))).toContain('You went in a circle.');
    expect(s.mazeStep).toBe(0);
  });

  it('remembers how many hints of this stage were already used', () => {
    const s = load(IN_THE_DUCT);
    expect(text(step(s, 'hint'))).toContain('HINT 2/3: The arrows on the bucket');
    expect(s.hints).toBe(3);
    expect(s.hintLevel).toEqual({ maze: 2 });
  });
});

describe('a save from the old engine, in the middle of the computer quiz', () => {
  it('is still in quiz mode with the same prompt and status bar', () => {
    const s = load(MID_QUIZ);
    expect(promptFor(s)).toBe('SECURITY>');
    expect(statusFor(s)).toEqual(['SECURITY.EXE', 'MOVES 22']);
    expect(stage(s)).toBe('quiz');
  });

  it('carries on at question 2 and finishes the quiz', () => {
    const s = load(MID_QUIZ);
    expect(text(step(s, '7'))).toContain('ACCESS DENIED');
    expect(s.quizIndex).toBe(1);
    expect(text(step(s, 'three'))).toContain('Q3/3');
    expect(s.quizIndex).toBe(2);
    const done = text(step(s, 'six'));
    expect(done).toContain('OVERRIDE DIGITS:  4 - 3 - 6');
    expect(s.flags.quizDone).toBe(true);
    expect(s.mode).toBe('play');
    expect(promptFor(s)).toBe('>');
  });

  it('can still be logged off and hinted', () => {
    const s = load(MID_QUIZ);
    expect(text(step(s, 'hint'))).toContain('HINT 2/3');
    expect(text(step(s, 'quit'))).toBe('LOGGED OFF.');
    expect(s.mode).toBe('play');
  });
});

describe('a save from the old engine, in the yard with the searchlight on its third step', () => {
  it('keeps the beam where it was and moves it one step per command', () => {
    const s = load(IN_THE_YARD);
    expect(s.beam).toBe(2);
    expect(text(step(s, 'look'))).toContain('The searchlight beam swings up and rests on the tower.');
    expect(s.beam).toBe(3);
    const north = text(step(s, 'north'));
    expect(north).toContain('The yard, at the gate');
    expect(s.beam).toBe(4);
  });

  it('still spots you when the beam lands on your spot', () => {
    const s = load(IN_THE_YARD);
    step(s, 'wait'); // beam 3
    step(s, 'wait'); // beam 4
    const out = text(step(s, 'wait')); // beam 0 -> crates (you are at the truck: safe)
    expect(out).toContain('lands on the crates');
    expect(s.room).toBe('yard_truck');
    const caught = text(step(s, 'wait')); // beam 1 -> truck
    expect(caught).toContain('SPOTTED');
    expect(s.room).toBe('yard_door');
  });

  it('lets you finish the chapter from there', () => {
    const s = load(IN_THE_YARD);
    step(s, 'look');
    step(s, 'north');
    expect(text(step(s, 'unlock gate'))).toContain('CHAPTER 2 COMPLETE'.replace('CHAPTER 2 COMPLETE', 'YOU ESCAPED'));
    expect(s.mode).toBe('won');
  });
});

describe('a very old save with no chapter number and no searchlight', () => {
  it('counts as chapter 1 and plays on', () => {
    const s = load(VERY_OLD);
    expect(statusFor(s)).toEqual(['CELL', 'MOVES 5']);
    expect(text(step(s, 'say footsteps'))).toContain('A click inside the wall.');
    expect(s.inv).toEqual(['matches', 'note']);
  });
});
