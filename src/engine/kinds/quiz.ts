// terminal-quiz: an old computer that asks questions about things the player
// has seen. While it runs the game is in "quiz" mode: everything the player
// types is an answer. Uses state.quizIndex and mode 'quiz'. One per chapter.
//
//   type: terminal-quiz
//   status: TERMINAL.EXE            shown in the status bar while it runs
//   prompt: "TERMINAL>"             the prompt while it runs
//   start: [actions]                lines shown when the player logs on (the first question follows)
//   questions:
//     - q: Q1/3  HOW MANY LAMPS...?
//       a: ["4", "four"]            answers that count (lower case; any word of the reply may match)
//   quit: [quit, exit, "log off"]   typing one of these logs off. The answers already given are kept:
//                                   logging on again carries on at the question that was up
//   logoff: LOGGED OFF.
//   correct: "> CORRECT."
//   denied: "> ACCESS DENIED. TRY AGAIN."
//   shuffle: true                   optional: in a run with a seed the questions come in a different order
//                                   (a question starting "Q1/3" is renumbered to match)
//   done: [actions]                 after the last answer. The game is back in normal play by then;
//                                   set your flag here (or `mode: won` to end the chapter)

import { isStr, isList, isObj, strings, cap, type Kind, type Check } from './kind.ts';
import { LIMITS } from '../limits.ts';
import type { Action, Ctx } from '../types';
import { rngFor } from '../rng.ts';

export interface QuizCfg {
  status: string; prompt: string; start: Action[];
  questions: { q: string; a: string[] }[];
  quit: string[]; logoff: string; correct: string; denied: string; done: Action[];
  shuffle?: boolean;
}

/** The questions in the order this run asks them: as written, unless `shuffle` is on and the run has a seed. */
export function questionsFor(cfg: QuizCfg, seed: number | undefined): QuizCfg['questions'] {
  if (!cfg.shuffle || !seed) return cfg.questions;
  const total = cfg.questions.length;
  return rngFor(seed, 'quiz').shuffle(cfg.questions).map((q, i) => ({ ...q, q: q.q.replace(/^Q\d+\/\d+/, `Q${i + 1}/${total}`) }));
}

export const quiz: Kind = {
  keys: ['status', 'prompt', 'start', 'questions', 'quit', 'logoff', 'correct', 'denied', 'done', 'shuffle'],
  actionKeys: ['start', 'done'],
  condKeys: [],
  check(cfg, path, c: Check) {
    if (!isStr(cfg.status)) c.error(`${path}.status`, 'must be text (shown in the status bar)');
    if (!isStr(cfg.prompt)) c.error(`${path}.prompt`, 'must be text (the prompt while the quiz runs)');
    c.actions(cfg.start, `${path}.start`);
    if (!isList(cfg.questions) || cfg.questions.length === 0) c.error(`${path}.questions`, 'must be a list of questions');
    else if (cap(c, cfg.questions, LIMITS.quizQuestions, `${path}.questions`, 'questions')) {
      cfg.questions.forEach((q, i) => {
        const p = `${path}.questions[${i}]`;
        if (!isObj(q)) { c.error(p, 'must have q and a'); return; }
        c.text(q.q, `${p}.q`);
        strings(q, 'a', p, c, 'a list of accepted answers', LIMITS.quizAnswers);
        if (isList(q.a)) q.a.forEach((a, j) => { if (typeof a === 'string' && a !== a.toLowerCase().replace(/[^a-z0-9 ]/g, '')) c.error(`${p}.a[${j}]`, 'answers must be lower case letters, digits and spaces only (and in quotes if they are numbers)'); });
        for (const k of Object.keys(q)) if (k !== 'q' && k !== 'a') c.error(`${p}.${k}`, 'unknown key (use q and a)');
      });
    }
    strings(cfg, 'quit', path, c, 'a list of words that log off', LIMITS.quizQuit);
    c.text(cfg.logoff, `${path}.logoff`);
    c.text(cfg.correct, `${path}.correct`);
    c.text(cfg.denied, `${path}.denied`);
    c.actions(cfg.done, `${path}.done`);
    if (cfg.shuffle !== undefined && cfg.shuffle !== true && cfg.shuffle !== false) c.error(`${path}.shuffle`, 'must be true or false');
  },
  act(ctx: Ctx, _id: string, cfg: QuizCfg) {
    const questions = questionsFor(cfg, ctx.s.seed);
    // Logging off keeps the answers already given: coming back carries on at the question that was up.
    // (A quiz that was finished, or a damaged index, starts again from the first question.)
    const resume = Number.isInteger(ctx.s.quizIndex) && ctx.s.quizIndex > 0 && ctx.s.quizIndex < questions.length;
    ctx.s.mode = 'quiz';
    if (!resume) ctx.s.quizIndex = 0;
    ctx.run(cfg.start);
    // `start` may itself reset the quiz: only say the answers were kept if they still are.
    if (resume && ctx.s.quizIndex > 0) ctx.out.dim('(Your earlier answers were kept.)');
    ctx.out.sys(questions[ctx.s.quizIndex].q);
  },
  reset(ctx: Ctx) { ctx.s.quizIndex = 0; },
};

/** One line typed while the quiz is running. */
export function quizInput(ctx: Ctx, cfg: QuizCfg) {
  const { s, cmd, out } = ctx;
  const text = cmd.raw.toLowerCase().trim();
  if (cfg.quit.includes(text)) {
    s.mode = 'play';
    out.sys(cfg.logoff);
    return;
  }
  const questions = questionsFor(cfg, s.seed);
  const q = questions[s.quizIndex];
  if (!q) { s.mode = 'play'; return; }
  if (cmd.verb === 'hint') { ctx.hint(); out.sys(q.q); return; }
  const ans = text.replace(/[^a-z0-9 ]/g, '').trim();
  if (q.a.includes(ans) || q.a.some((a) => ans.split(' ').includes(a))) {
    out.sys(cfg.correct);
    s.quizIndex++;
    if (s.quizIndex >= questions.length) {
      // The quiz itself hands the game back to normal play, so it can never be left stuck in quiz mode.
      // (`done` may then change the mode again, e.g. to end the chapter.)
      s.mode = 'play';
      ctx.run(cfg.done);
    } else out.sys(questions[s.quizIndex].q);
  } else {
    out.alert(cfg.denied);
  }
}
