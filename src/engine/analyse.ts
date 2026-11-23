// Questions about a whole chapter that a play-through test (or an author's
// tool) wants answered without playing it: can the player get to every room,
// and can they get every item the chapter mentions?
//
// It ignores conditions on purpose ("if" lines): it answers "could the chapter
// ever send the player here?", not "will it, with these flags?".

import type { Action, Chapter } from './types';

type Any = Record<string, unknown>;

/** Every action reachable from these starting points, following `run`, `puzzle`, `reset`, `show` and rulesets. */
function collect(ch: Chapter, roots: unknown[]): Action[] {
  const found: Action[] = [];
  const seen = new Set<unknown>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    const n = node as Any;
    if (typeof n.include === 'string' && ch.rulesets[n.include]) visit(ch.rulesets[n.include]);
    if (typeof n.op === 'string' && 'arg' in n) {
      const a = n as unknown as Action;
      found.push(a);
      if (a.op === 'run' && ch.snippets[a.arg as string]) visit(ch.snippets[a.arg as string]);
      if (['puzzle', 'reset', 'show'].includes(a.op) && ch.puzzles[a.arg as string]) visit(ch.puzzles[a.arg as string]);
    }
    for (const v of Object.values(n)) visit(v);
  };
  roots.forEach(visit);
  return found;
}

/** Everything one room can do. */
function roomActions(ch: Chapter, id: string): Action[] {
  const r = ch.rooms[id];
  const patrols = Object.values(ch.puzzles).filter((p) => p.type === 'patrol' && (p.area as string[]).includes(id));
  return collect(ch, [r.look, r.onEnter, r.rules, r.include.map((n) => ch.rulesets[n]), patrols]);
}

/** The rooms the player could ever get to, starting from the chapter's first room. */
export function reachableRooms(ch: Chapter): Set<string> {
  const seen = new Set<string>([ch.start.room]);
  const queue = [ch.start.room];
  while (queue.length) {
    const id = queue.shift()!;
    const next = [
      ...Object.values(ch.rooms[id].exits).map((e) => e.to),
      ...roomActions(ch, id).filter((a) => a.op === 'go' || a.op === 'move').map((a) => a.arg as string),
    ];
    for (const to of next) if (!seen.has(to)) { seen.add(to); queue.push(to); }
  }
  return seen;
}

/** Items the player can end up holding: what they start with, and everything a `give` hands out in a reachable room. */
export function obtainableItems(ch: Chapter): Set<string> {
  const have = new Set<string>(ch.start.inv);
  for (const id of reachableRooms(ch)) {
    for (const a of roomActions(ch, id)) if (a.op === 'give') for (const item of a.arg as string[]) have.add(item);
  }
  return have;
}

/** Items the chapter mentions anywhere: defined, tested for with `has:`, or dropped. */
export function referencedItems(ch: Chapter): Set<string> {
  const used = new Set<string>(Object.keys(ch.items));
  const seen = new Set<unknown>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    const n = node as Any;
    if (n.kind === 'has' && 'not' in n && typeof n.value === 'string') used.add(n.value);
    if (n.op === 'drop' && Array.isArray(n.arg)) for (const i of n.arg) used.add(i as string);
    for (const v of Object.values(n)) visit(v);
  };
  visit(ch.rooms); visit(ch.snippets); visit(ch.rulesets); visit(ch.puzzles); visit(ch.hints);
  return used;
}
