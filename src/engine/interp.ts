// The interpreter: plays a chapter's data. It knows nothing about any
// particular chapter. Everything it does comes from the rooms, rules and
// puzzles it is given.
//
// How one command is handled in a room (first thing that understands it wins):
//   1. the rulesets the room `include`s
//   2. LOOK: describe the room
//   3. the room's own `rules`, top to bottom
//   4. the room's `exits` (GO <direction>)
// If something understood the command, any patrol in the area moves on a step.

import { parse, matches, DIRECTIONS, type Command } from './parser';
import { holds } from './conditions';
import { digitsOf, fill } from './text';
import { KINDS, patrolsOf } from './kinds';
import { patrolTick } from './kinds/patrol';
import type { Action, Chapter, Ctx, Line, Room, Rule, RuleEntry, Ruleset, State } from './types';
import { Out } from './types';
import { glyphAwardLine } from './glyphtext';

const LOOK = parse('look');
/**
 * How deeply actions, rulesets and room entries may nest inside one command. A real chapter
 * nests a handful of levels. A chapter that loops (the checker rejects those, but a chapter
 * can come from outside) hits this instead of hanging or crashing the game.
 */
const MAX_DEPTH = 40;
let depth = 0;
/** Commands that already hit the limit: they stop running further actions and report once. */
const halted = new WeakSet<Out>();

function overflow(out: Out) {
  if (halted.has(out)) return;
  halted.add(out);
  out.sys('CHAPTER ERROR: this chapter loops. Type LOOK to carry on.');
}

export function makeCtx(s: State, cmd: Command, out: Out, ch: Chapter, hint: () => void): Ctx {
  const ctx: Ctx = {
    s, cmd, out, ch,
    run: (actions) => runActions(ctx, actions),
    look: () => describeRoom(makeCtx(s, LOOK, out, ch, hint)),
    hint,
  };
  return ctx;
}

export function roomOf(ch: Chapter, s: State): Room {
  // A save that points at a room this chapter does not have starts over at the chapter's first room.
  return (Object.hasOwn(ch.rooms, s.room) ? ch.rooms[s.room] : undefined) ?? ch.rooms[ch.start.room];
}

/** Print the description of the room the player is in. */
function describeRoom(ctx: Ctx) {
  ctx.run(roomOf(ctx.ch, ctx.s).look);
}

/** Move the player: set the room, run its onEnter, then describe it. */
function goTo(ctx: Ctx, id: string) {
  const { s, out, ch } = ctx;
  if (!ch.rooms[id]) return; // (the checker rejects this; a chapter from outside could still try it)
  s.room = id;
  ctx.run(ch.rooms[id].onEnter);
  out.gap();
  describeRoom(makeCtx(s, LOOK, out, ch, ctx.hint));
}

export function runActions(ctx: Ctx, actions: Action[] | undefined) {
  if (!actions || halted.has(ctx.out)) return;
  if (depth >= MAX_DEPTH) { overflow(ctx.out); return; }
  depth++;
  try {
    for (const a of actions) {
      if (halted.has(ctx.out)) break;
      if (!holds(a.cond, ctx.s)) continue;
      exec(ctx, a);
      if (a.stop) break;
    }
  } finally {
    depth--;
  }
}

function exec(ctx: Ctx, a: Action) {
  const { s, out, cmd, ch } = ctx;
  switch (a.op) {
    case 'say': case 'dim': case 'sys': case 'alert': case 'title': case 'big': {
      const kind = a.op === 'say' ? 'text' : a.op;
      for (const t of a.arg as string[]) out.say(fill(t, cmd), kind);
      break;
    }
    case 'gap': for (let i = 0; i < (a.arg as number); i++) out.gap(); break;
    case 'set': for (const f of a.arg as string[]) s.flags[f] = true; break;
    case 'clear': for (const f of a.arg as string[]) delete s.flags[f]; break;
    case 'give': for (const id of a.arg as string[]) if (!s.inv.includes(id)) s.inv.push(id); break;
    case 'drop': s.inv = s.inv.filter((id) => !(a.arg as string[]).includes(id)); break;
    case 'go': goTo(ctx, a.arg as string); break;
    case 'move': s.room = a.arg as string; break;
    case 'mode': s.mode = a.arg as State['mode']; break;
    case 'look': describeRoom(makeCtx(s, LOOK, out, ch, ctx.hint)); break;
    case 'run': ctx.run(ch.snippets[a.arg as string]); break;
    case 'glyph': {
      // The chapter's glyph: its lines every time, the award line only the first time in this run.
      const g = ch.glyph;
      if (!g) break;
      for (const t of g.found) out.say(fill(t, cmd));
      if (!s.glyph) { s.glyph = true; out.sys(glyphAwardLine(g.mark, g.letter)); }
      break;
    }
    case 'puzzle': case 'reset': case 'show': {
      const id = a.arg as string;
      const cfg = ch.puzzles[id];
      const kind = KINDS[cfg.type];
      const fn = a.op === 'puzzle' ? kind.act : a.op === 'reset' ? kind.reset : kind.show;
      (fn as ((c: Ctx, id: string, cfg: unknown) => void) | undefined)?.(ctx, id, cfg);
      break;
    }
    case 'stop': break;
  }
}

// ── Rules ─────────────────────────────────────────────────────────────────

function ruleMatches(r: Rule, ctx: Ctx): boolean {
  const { cmd, s } = ctx;
  if (r.verbs && !r.verbs.includes(cmd.verb) && !cmd.alts?.some((v) => r.verbs!.includes(v))) return false;
  if (r.noObj && cmd.obj) return false;
  if (r.nouns && !matches(cmd.obj, r.nouns)) return false;
  if (r.with && !matches(cmd.obj2, r.with)) return false;
  if (r.either && !r.either.every((g) => matches(cmd.obj, g) || matches(cmd.obj2, g))) return false;
  if (r.answers && !matches(cmd.obj, r.answers)) return false;
  if (r.dir && !(cmd.verb === 'go' && r.dir.includes(cmd.obj))) return false;
  if (r.code !== undefined && digitsOf(cmd.obj) !== r.code) return false;
  if (r.digits !== undefined && digitsOf(cmd.obj).length !== r.digits) return false;
  return holds(r.cond, s);
}

function runRules(ctx: Ctx, entries: RuleEntry[]): boolean {
  for (const e of entries) {
    if ('include' in e) {
      const rs = ctx.ch.rulesets[e.include];
      if (rs && runRuleset(ctx, rs)) return true;
    } else if (ruleMatches(e, ctx)) {
      ctx.run(e.actions);
      return true;
    }
  }
  return false;
}

function runRuleset(ctx: Ctx, rs: Ruleset): boolean {
  if (halted.has(ctx.out)) return true;
  if (depth >= MAX_DEPTH) { overflow(ctx.out); return true; }
  depth++;
  try {
    return holds(rs.cond, ctx.s) && runRules(ctx, rs.rules);
  } finally {
    depth--;
  }
}

/** GO <direction>: walk through an exit, or say why not. */
function tryExits(ctx: Ctx, room: Room): boolean {
  const { s, cmd, out } = ctx;
  if (cmd.verb !== 'go') return false;
  const exit = Object.hasOwn(room.exits, cmd.obj) ? room.exits[cmd.obj] : undefined;
  if (exit) {
    if (holds(exit.cond, s)) goTo(ctx, exit.to);
    else out.say(exit.otherwise ?? room.blocked ?? "You can't go that way.");
    return true;
  }
  if (DIRECTIONS.includes(cmd.obj)) {
    out.say(room.blocked ?? "You can't go that way.");
    return true;
  }
  return false;
}

/** Let the current room try to understand the command. True if something did. */
export function handleRoom(ctx: Ctx): boolean {
  const { s, cmd, ch } = ctx;
  const from = s.room;
  const room = roomOf(ch, s);
  let done = false;
  for (const name of room.include) {
    const rs = ch.rulesets[name];
    if (rs && runRuleset(ctx, rs)) { done = true; break; }
  }
  if (!done && cmd.verb === 'look') { describeRoom(ctx); done = true; }
  if (!done) done = runRules(ctx, room.rules);
  if (!done) done = tryExits(ctx, room);
  if (done) for (const p of patrolsOf(ch)) patrolTick(ctx, p, from);
  return done;
}

// ── Visual puzzles ────────────────────────────────────────────────────────

/** Called by the screen when the player finishes a slide or wires puzzle. */
export function solveVisual(s: State, ch: Chapter, id: string, hint: () => void): Line[] {
  const out = new Out();
  const p = Object.hasOwn(ch.puzzles, id) ? ch.puzzles[id] : undefined;
  if (!p || (p.type !== 'slide' && p.type !== 'wires')) return out.lines;
  if (!holds(p.if as never, s)) return out.lines;
  runActions(makeCtx(s, parse(''), out, ch, hint), p.onSolved as Action[]);
  return out.lines;
}
