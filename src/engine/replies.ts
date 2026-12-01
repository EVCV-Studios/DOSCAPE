// What the game says when no rule understood a command.
//
// The reply depends only on the verb the player used and whether they named something, so it is
// always the same for the same command (no chance involved) and it never claims more than the game
// knows: it does not say "that doesn't work" about something the game has not looked at.

import { matches, type Command } from './parser';
import type { Chapter, RuleEntry, State } from './types';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Every verb that some rule of the chapter uses (cached per chapter). */
const used = new WeakMap<Chapter, Set<string>>();
function verbsUsedBy(ch: Chapter): Set<string> {
  let set = used.get(ch);
  if (set) return set;
  const found = new Set<string>();
  const scan = (rules: RuleEntry[]) => {
    for (const r of rules) if (!('include' in r) && r.verbs) for (const v of r.verbs) found.add(v);
  };
  for (const room of Object.values(ch.rooms)) scan(room.rules);
  for (const rs of Object.values(ch.rulesets)) scan(rs.rules);
  used.set(ch, found);
  set = found;
  return set;
}

/** The line for a command that nothing in the chapter understood. */
export function fallbackReply(ch: Chapter, cmd: Command, s?: State): string {
  const { verb, obj } = cmd;
  const said = cmd.said || verb;
  switch (verb) {
    case 'take':
      if (obj && s?.inv.some((id) => ch.items[id] && matches(obj, ch.items[id].aliases))) return 'You already have that.';
      return obj ? "You can't take that." : 'Take what?';
    case 'examine': return obj ? `You see nothing special about the ${obj}.` : 'Examine what?';
    case 'search': return obj ? `You search the ${obj} and find nothing.` : 'You search around and find nothing.';
    case 'open': case 'use': case 'light': return obj ? "You can't see how to do that." : `${cap(said)} what?`;
    case 'go': return obj ? "You can't go there." : 'Go where?';
    case 'answer': return obj ? 'You say it aloud. Nobody answers.' : 'Say what?';
    case 'enter': return obj ? 'There is nothing here to type that into.' : 'Enter what?';
  }
  // A verb some rule of this chapter uses, just not here: the player is not wrong that it exists.
  const known = verbsUsedBy(ch);
  if (known.has(verb) || cmd.alts?.some((v) => known.has(v))) return obj ? "You can't see how to do that." : `${cap(said)} what?`;
  return `I don't know how to ${said}.`;
}

/** True for a line `fallbackReply` can print (the tests use it to catch a solution step the game did not understand). */
export function isFallbackReply(text: string): boolean {
  return /^(You can't take that\.|You already have that\.|Take what\?|You see nothing special about the .+\.|Examine what\?|You search the .+ and find nothing\.|You search around and find nothing\.|You can't see how to do that\.|[A-Z][A-Za-z' ]* what\?|You can't go there\.|Go where\?|You say it aloud\. Nobody answers\.|Say what\?|There is nothing here to type that into\.|Enter what\?|I don't know how to .+\.)$/.test(text);
}
