# How to write a chapter

A chapter is one text file in the `chapters/` folder: `ch01.yaml`, `ch02.yaml`, `ch03.yaml` and so on. You do not need to write any code. You describe the rooms, the things in them, what the player's words do, the puzzles and the hints. The game reads the file and plays it.

Chapters are sold in disks of ten (`ch01`-`ch10` is disk 1). The same file format works for all of them, including chapters downloaded later.

Secret levels, which are never in the menus, use the same format but live in the `secret/` folder with a high chapter number of their own (Disk 0's levels: `secret/disk0.yaml` is chapter 99998, `secret/disk0-night.yaml` is 99997; see `src/disk0.ts`). They are checked, stripped and tested exactly like the others.

- [The rules of the road](#the-rules-of-the-road)
- [Testing your chapter](#testing-your-chapter)
- [A little about the file format (YAML)](#a-little-about-the-file-format-yaml)
- [The shape of a chapter file](#the-shape-of-a-chapter-file)
- [Items](#items)
- [Word lists](#word-lists)
- [Rooms](#rooms)
- [Rules: what the player's words do](#rules-what-the-players-words-do)
- [Conditions: the `if` language](#conditions-the-if-language)
- [Actions: what a rule can do](#actions-what-a-rule-can-do)
- [Messages and placeholders](#messages-and-placeholders)
- [Snippets and rulesets: say it once](#snippets-and-rulesets-say-it-once)
- [Hints](#hints)
- [Puzzles](#puzzles)
- [Keypads and spoken answers (just rules)](#keypads-and-spoken-answers-just-rules)
- [The ending and the solution](#the-ending-and-the-solution)
- [Variants: more than one layout](#variants-more-than-one-layout)
- [Glyphs and seals](#glyphs-and-seals)
- [What the checker tells you](#what-the-checker-tells-you)
- [Limits and reserved names](#limits-and-reserved-names)
- [Recipes](#recipes)
- [For programmers: adding a new feature](#for-programmers-adding-a-new-feature)

---

## The rules of the road

1. **A chapter file holds data only. No code.** No JavaScript, no formulas, no scripts, no "eval". The game refuses a file that has anything it does not recognise, and it never runs text as code. This matters: the app stores are happy for the game to download new *content*, but not new *code*.
2. **If you need something the format cannot say, ask for a new feature in the game, not a trick in the chapter.** New abilities (a new kind of action, condition or puzzle) are added to the game itself, in a general way that every chapter can use. Nothing in the game may mention a particular chapter, room, flag or item.
3. **Once a chapter is released, never rename its ids.** Players' saved games remember the **room ids**, **flag names**, **item ids**, **hint ids** and the **puzzle ids** of a chapter. Change the *text* as much as you like, but if you rename `cell_bunk` to `bunk_room`, anyone in the middle of the chapter is lost. Add new ids instead of renaming old ones.
4. **Every answer must be findable in the game.** No guessing, no Googling. (This is the design rule of the whole game; the checker cannot test it for you.)
5. **Every chapter needs a `solution:`** - the list of commands that finishes it. The tests play it. It proves the chapter can be finished.

## Testing your chapter

```
npm test
```

This checks every file in `chapters/`:

- the file is valid: right keys, every room, item, flag, puzzle and word list that you mention exists, every `if` is well formed, every puzzle is set up properly;
- the `solution:` really finishes the chapter;
- every room can be reached, and every item that is mentioned can be picked up;
- there are hints for every moment of the solution;
- nothing in the file can run as code.

Building the game (`npm run build`) runs the same file check, and **a broken chapter stops the build** with a message like this one:

```
chapters/ch01.yaml: snippets.enter_duct[1].go: unknown room "ducct". Did you mean "duct"?
chapters/ch01.yaml: rooms.cell_bunk.rules[6].if: flag "ventOpn" is used here but never set anywhere in this chapter. Did you mean "ventOpen"?
```

Each message is `file: where in the file: what is wrong`. `rooms.cell_bunk.rules[6].if` means: in `rooms`, in `cell_bunk`, the seventh rule (counting from 0), its `if`.

To try a chapter by hand, run `npm run dev` and play it from the CHAPTERS menu.

## A little about the file format (YAML)

YAML is a plain-text way of writing lists and labelled values. The only things you need:

- **Indentation matters.** Use spaces (two per level), never tabs.
- `key: value` gives something a value. `key:` followed by indented lines gives it several values.
- A **list** is lines that start with `- `, or square brackets: `[north, east]`.
- A line starting with `#` is a note to yourself. The game ignores it.
- **Put text in quotes when it needs it.** Plain text is fine for most messages, but use `"double quotes"` when the text:
  - contains a colon followed by a space (`"Stencilled on it: RELEASE"`),
  - starts with a symbol (`"> CORRECT."`, `"!lit"`, `"[_ _ _ _] is the display"`),
  - starts or ends with a space (`" BZZT. "`).

  Inside double quotes write `\"` for a quote mark and `\\` for a backslash. Single quotes `'like this'` are handy for text full of backslashes: `'C:\> SECURITY.EXE'`.
- **Numbers that are really text need quotes.** A code is text: `code: "4369"`, not `code: 4369`. Quiz answers too: `a: ["4", four]`. The checker tells you if you forget.
- Long text with several lines: write `say:` and then a list of lines, one per item:
  ```yaml
  say:
    - Hundreds of tally marks. Someone was here a long time.
    - Where the riddle was carved, a brick is missing.
  ```
- Special characters (`■ ○ · ═ ║`) are fine. Save the file as UTF-8.
- Don't write the same key twice in one place; the game reports it as an error.

## The shape of a chapter file

```yaml
chapter: 3                    # the chapter number (1, 2, 3, ... with no gaps)
title: THE LIBRARY            # shown on the chapter menu and at the start
blurb: Quiet, please.         # one line under the title in the menu
par: 80                       # moves a careful player beats for the top rank (GHOST)

start:                        # where the player begins
  room: lobby
  flags: [badge]              # flags that are already set (optional)
  inv: [torch]                # items already carried (optional)

intro:                        # shown after "CHAPTER 3: THE LIBRARY", before the first room
  - The doors lock behind you.

items:      { ... }           # things the player can carry (optional)
words:      { ... }           # named lists of words, to reuse in rules (optional)
extra_verbs: [kick, push]     # words the game does not know that your rules react to (optional)
snippets:   { ... }           # reusable bits of story (optional)
rulesets:   { ... }           # reusable groups of rules (optional)
puzzles:    { ... }           # puzzle settings (optional)
rooms:      { ... }           # the places (required)
hints:      [ ... ]           # the hint stages (required)
win:        { ... }           # change the end-of-chapter screen (optional)
glyph:      { ... }           # a mark and a letter hidden in the chapter (optional, see Glyphs and seals)
solution:   [ ... ]           # commands that finish the chapter (required by the tests)
variants:   { ... }           # 2-4 layouts of the same chapter, for replays (optional)
```

Keys, in the order a chapter usually lists them. Any key not on this list is an error (that is how typos get caught).

## Items

```yaml
items:
  spoon:                                  # the item's id (keep it forever)
    name: a bent teaspoon                 # how INVENTORY lists it
    aliases: [spoon, teaspoon]            # the words the player can use for it
    desc: A bent teaspoon. Someone has filed the end of the handle flat.   # EXAMINE SPOON
```

- Items are put in the player's pockets by the action `give: spoon` and taken away by `drop: spoon`.
- EXAMINE on a carried item shows its `desc` anywhere, without any rule.
- `desc` can be a list of lines, or a block of text:
  ```yaml
  desc: |-
    Cramped pencil handwriting:

      "The last door wants four numbers."
  ```
- Aliases are **lower case, letters and digits, single spaces** (the game lower-cases what the player types and drops punctuation). `steel door` as an alias matches when the player typed both words.

## Word lists

When several rules use the same words, name the list once and refer to it with `$name`:

```yaml
words:
  vent: [vent, grille, grill, screws, screw, duct, opening]

rooms:
  bunk_room:
    rules:
      - nouns: [$vent]            # means: any of those words
        say: An air vent.
```

You can mix: `nouns: [$vent, hatch]`.

## Rooms

A "room" is one **spot** the player can stand in. A big area (a cell, a yard) is split into several spots you walk between, so the player has to explore. A spot only describes what you can see from where you stand.

```yaml
rooms:
  cell_bunk:                          # the room's id (keep it forever)
    area: CELL                        # shown in the status bar (several spots can share it)
    look: [ ... ]                     # what the player sees (required)
    onEnter: [ ... ]                  # actions that happen when the player walks in (optional)
    include: [dark]                   # rulesets that get the first say (optional)
    rules: [ ... ]                    # what the player's words do here (optional)
    exits:                            # where the compass directions lead (optional)
      south: cell
      east: cell_corner
    blocked: Concrete. Cold, solid concrete.    # said for any other direction (optional)
```

### `look`: what the player sees

`look` is a list of lines. The game prints them when the player walks in, types LOOK, or comes back to a saved game. Each line is `say:` (normal text), `title:` (the bold room title), `dim:`, `sys:` or `alert:` (other looks; see [Actions](#actions-what-a-rule-can-do)).

Add `if:` to show a line only sometimes, and `stop: true` to skip the rest when it is shown:

```yaml
    look:
      - if: "!lit"                         # in the dark, show only this...
        say: It is pitch black. You can't see your own hands.
        stop: true                         # ...and nothing else
      - title: Cell, by the door
      - say: Candlelight flickers from a ledge beside a heavy steel door.
      - if: ventOpen
        say: Above the bunk, a dark square opening breathes cold air.
      - if: "!ventOpen"
        say: Something is set into the wall high above the bunk.
```

A look list can only describe; it cannot change anything or move the player (the checker enforces it). It may use `show:` to print a puzzle's current picture (see the maze).

### `onEnter`

Actions that happen as the player arrives, before the room is described. Usually used to remember that something was seen:

```yaml
    onEnter:
      - set: seenWall
```

`onEnter` may set flags, give and drop items, reset puzzles and say things. It may **not** move the player (`go`, `move`), describe (`look`), start a puzzle or change the mode. That includes anything it does through a `run:` snippet, however deep: if an `onEnter` could lead to another room, two rooms could send the player round in circles forever, so the checker refuses it. Do movement in a rule instead.

### `exits` and `blocked`

`exits` maps a direction (`north south east west up down back`) to a room id. The player types `N`, `GO NORTH`, `WALK NORTH`, `CLIMB UP`...

An exit can depend on a condition, with a message for when it is closed:

```yaml
    exits:
      east:
        to: corridor
        if: doorOpen
        else: The blast door is in the way.
      west: control
```

For a direction that is not listed, the game says the room's `blocked` text (or "You can't go that way."). Directions only count when the player types a direction word; `GO DOOR` is not a direction and is handled by your rules.

### What happens with a command in a room

1. The rulesets in `include`, in order.
2. LOOK describes the room (built in).
3. The room's own `rules`, top to bottom. **The first rule that matches wins** and the rest are skipped.
4. `exits`.
5. If nothing understood it, the game answers for the verb (see [When nothing understood the command](#when-nothing-understood-the-command)). A chapter can always say better with a catch-all rule, but it does not have to.

#### When nothing understood the command

The reply depends only on the verb the player used and whether they named something. It is always the same for the same command (nothing is random), and it never claims more than the game knows: it does not say that something "doesn't work" about a thing it has not looked at.

| The player typed | The game says |
| --- | --- |
| `EXAMINE glow` / `EXAMINE` | You see nothing special about the glow. / Examine what? |
| `SEARCH floor` / `SEARCH` | You search the floor and find nothing. / You search around and find nothing. |
| `TAKE wall` / `TAKE` | You can't take that. / Take what? ("You already have that." for something the player is carrying) |
| `OPEN`, `USE`, `LIGHT` with a thing / alone | You can't see how to do that. / Use what? (the word the player typed: "Turn on what?") |
| `GO` + something that is not a direction / alone | You can't go there. / Go where? |
| `SAY words` / `SAY` | You say it aloud. Nobody answers. / Say what? |
| `ENTER digits` / `ENTER` | There is nothing here to type that into. / Enter what? |
| a verb some rule in the chapter uses (an `extra_verbs` word, or any other) | You can't see how to do that. (alone: "Kick what?") |
| any other word (`DANCE`) | I don't know how to dance. |

`WAIT` with nothing to say keeps its own line. The wording lives in `src/engine/replies.ts`; `isFallbackReply(text)` (exported from `game.ts`) tells a test whether a line is one of these, which is how the checker's solution test notices a step the game did not understand.

Some words are understood **before** any room sees them: `HELP`, `HINT`, `INVENTORY`, `QUIT`, `XYZZY`, `DIR`, `RESTART`, `SOUND`, `CLS`, `CREDITS`, and `EXAMINE` of something the player is carrying. You cannot override these.

## Rules: what the player's words do

A rule says: "when the player's command looks like this (and the situation is like this), do that."

```yaml
    rules:
      - nouns: [door, steel door]             # the player named the door...
        verbs: [open, use, go, take]          # ...and used one of these verbs
        say: You push. You pry. You kick. It does not care.

      - nouns: [door, steel door]             # a second rule for any other verb
        say: Solid steel. No handle, no keyhole, nothing on this side.
```

The rule order is the whole logic. Put the specific rules first and the "anything else" rules last.

### What a rule can match on

All the keys you write must hold at the same time. A rule with no match keys at all matches any command (a catch-all, put last).

| Key | Matches when... |
| --- | --- |
| `verbs: [take, search]` | the player's verb is one of these (see the verb list below) |
| `nouns: [door, vent]` | the first thing they named contains one of these words |
| `with: [spoon]` | the second thing (`USE X **ON/WITH** Y` -> Y) contains one of these words |
| `either: [vent, grille]` | the first **or** the second thing contains one of these words |
| `either: [[vent], [spoon]]` | a list of lists: **each** group must be found in the first or the second thing. Use it for "a tool on a target, in either order" |
| `answers: [footsteps]` | like `nouns`, but reads better for `SAY`: the words after SAY |
| `dir: [north, up]` | the player is walking (`GO` or just `N`) and the direction is one of these |
| `code: "4369"` | the digits the player typed make exactly this code (`ENTER 4 3 6 9` counts) |
| `digits: 4` | the player typed exactly this many digits |
| `noObj: true` | the player named nothing (`LIGHT` on its own) |
| `if: "lit & has:match"` | the [condition](#conditions-the-if-language) holds |

How "contains" works: the player's words are split up, and a word list matches if **all the words of one entry** are present, in any order. `nouns: [steel door]` matches "steel door" and "door steel"; `nouns: [door]` also matches "steel door".

### What the game does with what the player types

The game lowers the case, drops punctuation and little words (`the a an some my please with at to into in on onto using of`), turns synonyms into one **verb**, and splits `USE X ON Y` into a first and second thing.

Verbs your rules can use (the player may type many synonyms):

| Verb | Also understood: |
| --- | --- |
| `examine` | x, inspect, check, read, study, view, look at, look in |
| `take` | get, grab, collect, pick up |
| `search` | feel, grope, rummage, lift, feel around, look under, look inside, look behind, look beneath |
| `light` | ignite, strike, burn |
| `use` | operate, activate, boot, turn on, switch on, log on, log in |
| `open` | unscrew, remove, pry, unlock |
| `go` | walk, crawl, climb, move, head, climb into, crawl into, go into, get in; **a bare direction** (`N`, `UP`) |
| `answer` | say, speak, solve, guess, shout, whisper, yell |
| `enter` | type, input, punch, press, dial, code, type in, punch in; **a bare number** (`4369`) |
| `wait` | z, sleep, rest |
| `look` | l, look around (the game already handles LOOK for you) |

Write the verb on the left in `verbs:`, in lower case. The checker only accepts verbs the game can produce, and tells you what it thinks you meant (`examin` -> "Did you mean examine?"). It also refuses:

- a **synonym** (`unlock`, `move`, `read`): the game turns it into another verb before the rules see it, so the rule could never fire. The message says which verb to use;
- an **upper case** verb (`Take`): what the player types is lower-cased, so it could never match;
- one of the game's **own commands** (`hint`, `help`, `inventory`, `quit`, `xyzzy`, `dir`, `restart`, `sound`, `cls`, `credits`): the game answers those before any room sees them.

If your chapter should react to a word the game does not know (`kick`, `push`, `dance`), **declare it** once at the top of the file:

```yaml
extra_verbs: [kick, push]      # one lower case word each

rooms:
  cell:
    rules:
      - verbs: [kick]
        nouns: [door]
        say: Ouch.
```

The player's KICK DOOR then reaches that rule. (A typo in `verbs:` is caught because it matches neither the game's verbs nor your `extra_verbs`.)

**Two-word verbs for words the game does not define.** Some phrases a player naturally types turn into a verb you catch with `extra_verbs`, and keep the verb they always used as a second reading, so a chapter written before this still works:

| The player types | Verb your rule can use | Also reaches rules on |
| --- | --- | --- |
| `put out`, `blow out`, `snuff out`, `turn off`, `switch off` | `extinguish` | `put`, `blow`, `snuff`, `turn` (the word that was typed) |
| `put on` | `wear` | `put` |

So `put out candle` reaches a rule on `extinguish`, `put` or (as ever) nothing at all if no rule matches; `put on coat` reaches `wear` or `put`, never `use` (so `put on winch` cannot work a machine). `take off` is not a phrase: it stays TAKE, as it always was. `look inside`, `look behind` and `look beneath` mean SEARCH only when a thing follows; on their own they are LOOK. Declare the verbs you use under `extra_verbs` as usual (`wear`, `put`, `extinguish`...). `PUT X ON Y`, `WEAR X` and one-word commands are unchanged. The engine records the words as typed in `said` and the other verbs in `alts` on the command; a rule's `verbs:` matches when it holds the verb or any of the `alts`.

`SAY` and `ENTER` keep **everything** the player typed in `{obj}` ("say foot steps" -> `foot steps`).

### Actions in a rule

Either write one action directly on the rule:

```yaml
      - nouns: [clock]
        say: The clock has stopped. Its hands are frozen at 3:15.
```

or several under `do:`:

```yaml
      - verbs: [answer]
        answers: [footsteps, steps]
        do:
          - set: brick
          - give: note
          - say: '"Footsteps," you say aloud.'
          - say: A click inside the wall. A brick grinds outward and drops to the floor.
```

(Not both on the same rule.)

## Conditions: the `if` language

A condition is a short piece of text, checked against the game state. It is **never run as code**; it is split into plain tests.

| Write | Means |
| --- | --- |
| `lit` | the flag `lit` is set |
| `!lit` | the flag `lit` is **not** set |
| `has:spoon` | the player carries the item `spoon` |
| `!has:spoon` | the player does not |
| `room:yard_gate` | the player is in that room |
| `room:yard*` | the player is in any room whose id **starts with** `yard` |
| `mode:quiz` | the game is in this mode: `play`, `quiz` or `won` |
| `maze:0` | the maze counter is exactly 0 (for rooms that use a maze) |

Join tests with `&` (and) or `|` (or). `&` binds tighter than `|`; there are no brackets.

```yaml
if: "room:cell* & !lit & has:matches"
if: "!powerOn & seenFuse"
if: "room:corridor | room:control_door"
```

Always put a condition in quotes if it starts with `!`.

**Flags** are on/off switches the chapter makes up as it goes: `set: lit`, `clear: lit`. You never declare them. The checker only insists that a flag you test is set somewhere (it catches typos like `ventOpn`).

`if:` can go on a rule, on a look line, on an action, on a ruleset, on an exit, on a hint stage, and on the visual puzzles.

## Actions: what a rule can do

An action is a single key and a value. The same actions work in rules, snippets, `onEnter` and puzzle settings (a look list is more limited, see above).

### Saying things

| Action | Prints |
| --- | --- |
| `say: text` | normal text |
| `dim: text` | dim, grey text (side remarks) |
| `sys: text` | system-style text (the computer's voice) |
| `alert: text` | alarm-style text (for failures) |
| `title: text` | bold title text (room names, carved words, notes) |
| `big: text` | big text |
| `gap: true` | a blank line (`gap: 2` for two) |

`text` can be one line or a list of lines. Each line keeps its kind.

### Changing the game

| Action | Does |
| --- | --- |
| `set: flag` | turn a flag on (or a list: `set: [a, b]`) |
| `clear: flag` | turn a flag off |
| `give: item` | put an item in the player's pockets (does nothing if they already have it) |
| `drop: item` | take an item away |
| `go: room` | walk the player there: runs that room's `onEnter`, then prints a blank line and the room |
| `move: room` | put the player there **without** describing it (for "you are thrown back out") |
| `mode: won` | the chapter is finished: the win screen appears (other modes: `play`, `quiz`) |
| `look: true` | describe the room the player is in again |
| `run: name` | do a [snippet](#snippets-and-rulesets-say-it-once) |
| `glyph: true` | the player finds the chapter's [glyph](#glyphs-and-seals): its `found` lines, then `GLYPH FOUND: <mark> = <letter>` (the first time in a run) |
| `puzzle: id` | start / advance a [puzzle](#puzzles) (what that means depends on the puzzle type) |
| `reset: id` | put a puzzle back to its start |
| `show: id` | print a puzzle's current description (used by the maze, inside `look`) |

Actions run top to bottom. Each action can have its own `if:`, and `stop: true` ends the list after it:

```yaml
    do:
      - say: You grab the cover. It is scorching! You snatch your hand back.
      - if: has:rag
        say: (Maybe wrap something round your hand?)
      - if: "!has:rag"
        say: You need something to protect your hand.
```

Careful: actions run one after another, so an `if` sees the effects of the actions above it. If you test a flag, do the `say` first and the `set` after it.

## Messages and placeholders

Inside `say`-type actions (and a few puzzle messages) you can use:

| Write | Becomes |
| --- | --- |
| `{obj}` | what the player typed after the verb (`...` if nothing) |
| `{obj2}` | the second thing, after ON/WITH |
| `{dir}` | the same as `{obj}`; reads better in movement messages |
| `{digits}` | only the digits that were typed: `4 3 6 9` -> `4369` |
| `{digits\|1}` | the digits with one space between: `4 3 6 9` |
| `{digits\|3}` | the digits with three spaces between (any number from 1 to 20; only `{digits}` takes a spacing) |

```yaml
      - verbs: [answer]
        say: '"{obj}," you say. The wall says nothing back.'
```

If you need a real `{` in a message, the checker will complain; reword it.

## Snippets and rulesets: say it once

**Snippets** are named lists of actions you can run from anywhere with `run:`:

```yaml
snippets:
  strike_match:
    - set: lit
    - say: You strike a match. It flares, blinding after the dark.
    - gap: true
    - look: true

rooms:
  cell:
    rules:
      - verbs: [light]
        run: strike_match
```

A snippet may run another snippet, but not itself, directly or through others (the checker finds loops). A snippet that is used inside a `look` list may only describe, and one that is run from `onEnter` may not move the player (see [`onEnter`](#onenter)).

**Rulesets** are named groups of rules, optionally switched on by a condition. A room names them in `include:` (they get the first say), or you can drop one at a chosen place among the rules with `- include: name`:

```yaml
rulesets:
  dark:                          # the whole ruleset is off once `lit` is set
    if: "!lit"
    rules:
      - verbs: [look]
        say: It is pitch black.
      - verbs: [go]
        say: You shuffle forward and walk straight into something hard. Ow.
      - say: It's too dark to see anything.

rooms:
  cell:
    include: [dark]              # every spot of the cell shares it
    ...
  yard_crates:
    rules:
      - nouns: [crates]
        say: Stamped: PROPERTY OF THE STATE.
      - include: yard_wait       # this ruleset's rules go exactly here
```

## Hints

When the player types HINT the game picks the **first stage whose `if` holds** and gives the next hint of that stage, gentlest first. Each hint costs rank. Once a stage's hints run out, HINT repeats the last one for free.

**Hint tokens.** In the shipped game the **last line of every stage** costs the player 1 hint token the first time it is shown (every earlier line is free of tokens; a line already shown can be read again for free). Players get 3 free tokens a day, can buy more, and LOCKNET members have unlimited ones. This is why the last line should be the one that says exactly what to type, and why a stage with a single line makes that line cost a token: give a stage two or more lines when the first is a real nudge. The gate is a callback the app passes to `step` (`StepOptions.hintGate`, built in `src/entitlements.ts`); the engine, the tests and the golden files run without it, so hints there are free.

```yaml
hints:
  - id: dark-light
    if: "room:cell* & !lit & has:matches"
    lines:
      - You found something that makes light.
      - "Type: LIGHT MATCH"
  - id: dark
    if: "room:cell* & !lit"
    lines:
      - You can't see, but you can still touch. Try SEARCH.
      - "Type: SEARCH FLOOR"
  - id: anything-else         # no "if": always true; put it last
    lines:
      - Look around. Examine everything.
```

- **Order matters.** More specific stages go first.
- **Ids are remembered in saved games. Never rename a hint id after release.** (Each id may be used only once per chapter.)
- A hint id is made of **lower case letters, digits and hyphens** (`fuse-hot`), at most 64 characters. `won` and `none` are used by the game and cannot be used; neither can the [reserved names](#limits-and-reserved-names).
- The last hint of a stage should say exactly what to type.
- The tests check that every moment of your `solution` has a stage with hints.

## Puzzles

Puzzles live under `puzzles:`. Each has a **name** you choose (keep it forever) and a `type`. A rule then starts it with `puzzle: name`. There are six types, all general: any chapter can use any of them, any number of times (a chapter may have only one `terminal-quiz`).

### `maze`: a string of exact moves (the air duct)

The right direction moves the player one step on; any wrong direction throws them back to the start. The step is saved in the game as `mazeStep`. (A chapter may have several mazes, but they share that one counter, so `reset` each maze when the player enters it.)

```yaml
puzzles:
  duct:
    type: maze
    route: [north, east, east, south]          # the right moves, in order
    junctions:                                 # what the player sees at each step (step 0, 1, 2, ...)
      - The duct runs off in every direction.
      - Another junction. Dust coats your tongue.
      - The metal creaks. The duct splits again.
      - Something skitters away in the dark.
    step: You crawl {dir}. A cold draft brushes your face.      # after a right move
    lost:                                                       # after a wrong move
      - You crawl {dir} for what feels like an age...
      - ...and find yourself back where you started.
    done:                                      # when the route is finished
      - say: You drop into the room underneath.
      - go: control_room

rooms:
  duct:
    area: AIR DUCT
    onEnter:
      - reset: duct                            # start from the beginning each time
    look:
      - title: Air duct
      - show: duct                             # the junction text for the current step
      - if: "maze:0"
        say: The way back down is just below you.
    rules:
      - verbs: [go]
        dir: [north, south, east, west]
        puzzle: duct                           # try that direction
      - verbs: [go]
        say: Crawl which way?
```

### `terminal-quiz`: a computer that asks questions

While it runs, everything the player types is an answer (the game is in `quiz` mode and the prompt and status bar change). A reply is right if it equals an accepted answer, or contains one as a whole word (`there are four` is right for `four`). One quiz per chapter. When the last answer is accepted the quiz itself puts the game back into normal play, then runs `done`, so a quiz can never be left stuck. (`done` may change the mode again: `mode: won` ends the chapter.)

```yaml
puzzles:
  security:
    type: terminal-quiz
    status: SECURITY.EXE               # status bar while it runs
    prompt: "SECURITY>"                # the prompt while it runs
    start:                             # shown when the player logs on (the first question follows)
      - sys: 'C:\> SECURITY.EXE'
      - sys: PROVE YOU WERE PAYING ATTENTION. 3 QUESTIONS.
      - gap: true
    questions:
      - q: Q1/3  HOW MANY SCREWS HELD THE VENT IN YOUR CELL?
        a: ["4", four]                 # lower case; numbers in quotes
      - q: Q2/3  WHAT HOUR DOES THE STOPPED CLOCK SHOW?
        a: ["3", three]
    quit: [quit, exit, logoff, log off, bye, leave]    # typing one of these logs off (the answers already given are kept)
    logoff: LOGGED OFF.
    correct: "> CORRECT."
    denied: "> ACCESS DENIED. TRY AGAIN.  (Type QUIT to log off.)"
    done:                              # after the last answer (the game is already back in normal play)
      - set: quizDone
      - sys: ALL ANSWERS ACCEPTED.

rooms:
  desk:
    rules:
      - nouns: [computer]
        verbs: [use]
        if: quizDone
        say: Already done.
      - nouns: [computer]
        verbs: [use]
        puzzle: security               # log on
```

HINT works while the quiz runs (and repeats the question). Questions should only ask about things the player has already seen.

**Logging off keeps the player's place.** `quizIndex` (the saved question number) is not touched by QUIT, so a player can go and look something up and log on again at the question they were on; the game says `(Your earlier answers were kept.)` after the `start` lines and asks that question. The quiz starts again from question 1 when nothing has been answered yet, when it was finished, or when `reset:` puts it back. Because `start` is shown again, write it so it makes sense the second time.

Add `shuffle: true` and runs that have a [layout seed](#variants-more-than-one-layout) ask the questions in a different order (a question that starts `Q1/3` is renumbered to match). Runs without a seed (old saves, CLASSIC) ask them as written.

### `lamps`: a code lock with a lamp under each digit

The player types `ENTER 135`; a lamp under each digit says how close they are, like Wordle.

```yaml
puzzles:
  safe:
    type: lamps
    code: "915"                                  # in quotes
    symbols: { right: "■", near: "○", none: "·" }   # optional. right = right digit, right place; near = right digit, wrong place; none = not in the code
    bad_length: The safe has three digits.       # if they type the wrong number of digits
    right:                                       # when the code is right
      - set: safeOpen
      - say: All three lamps glow solid. The safe swings open.
    wrong:
      - say: The handle will not turn.

rooms:
  desk:
    rules:
      - verbs: [enter]
        if: "safeSeen & safeOpen"
        say: The safe is already open.
      - verbs: [enter]
        if: safeSeen
        puzzle: safe
```

The two lines it prints look like this (the code is 915, the player typed 951):

```
   9   5   1
   ■   ○   ○
```

### `patrol`: a searchlight or guard

It moves one step along a loop every time the player does something in the patrolled area. (One patrol per chapter.) If it lands on the spot the player is standing in, they are spotted. The position is saved in the game as `beam`.

```yaml
puzzles:
  light:
    type: patrol
    cycle: [crates, truck, gate, tower, tower]    # where it points, one place per step, then it starts again
    start: 4                                      # where it points when the player enters the area (0 = first place)
    says:                                         # what the player sees when it points somewhere
      crates: The searchlight beam lands on the crates.
      truck: The searchlight beam slides onto the truck.
      gate: The searchlight beam sweeps across the gate.
      tower: The searchlight beam swings up and rests on the tower.
    area: [yard_door, yard_crates, yard_truck, yard_gate]   # rooms where it keeps moving
    watch:                                        # which room is in danger when it points at which place
      yard_crates: crates
      yard_truck: truck
      yard_gate: gate
    spotted:                                      # what happens when it lands on the player
      - alert: " SPOTTED! A SIREN WHOOPS. "
      - say: Blinded, you sprint back to the shadow of the doorway.
      - move: yard_door                           # move, not go: no description follows
```

`show: light` (in a rule, a snippet or a look list) prints the `says` line for where it points right now, without moving it. Use it where the player first steps into the area so they know where the beam is before their first move: `reset: light`, `go: yard_door`, `show: light`. Do not put it in a `look` that is shown by LOOK inside the area: LOOK itself moves the beam, so the player would see two lines.

The exact rule: after any command that something in the room understood, if the player started the command in the area and is **still** in the area and the chapter is not finished, the light moves one step and its `says` line is shown; then, if the player's room is `watch`ed for that place, `spotted` runs. Commands nobody understood, and the game's own commands (HINT, INVENTORY, HELP...), do not move it. Walking out of the area stops it.

Reset it when the player enters the area, usually from the door they come through:

```yaml
snippets:
  step_outside:
    - say: Cold night air. You step out.
    - reset: light            # the light goes back to its `start`
    - go: yard_door
```

### `slide`: a sliding picture

A 3 x 3 sliding-tile picture drawn in characters. The bottom-right tile is the gap. The game's screen draws it; the picture and texts come from your file. When the player finishes it, `onSolved` runs.

```yaml
puzzles:
  slide:
    type: slide
    title: " BRASS PLATE "           # the window's title bar
    tile_w: 7                        # width and height of one tile in characters
    tile_h: 4
    art:                             # the finished picture: 3 x tile_h rows, each 3 x tile_w characters wide
      - "╔═══════════════════╗"
      - "║     .-\"\"\"\"\"-.     ║"
      - "║   .'  _____  '.   ║"
      # ... 12 rows in all ...
      - "╚═══════════════════╝"
    done_text: CLICK.                # shown when it is solved
    step_back: plate                 # "You step back from the plate." when the player gives up
    if: "room:corridor & !plateSolved"      # only counts as solved if this holds (optional)
    onSolved:
      - set: plateSolved
      - say: The last tile clicks home. The brass picture is whole.

rooms:
  corridor:
    rules:
      - nouns: [plate]
        if: plateSolved
        say: The finished picture: an old coin, a smiling face over the year 1989.
      - nouns: [plate]
        do:
          - say: The brass plate is a picture cut into sliding tiles, all jumbled up.
          - puzzle: slide            # opens the puzzle window
```

The checker counts the rows and the width of your art for you.

### `wires`: a wiring puzzle

A grid of wire pieces. The player taps a piece to turn it a quarter. Power comes in at the left of the top row and has to reach the lock at the right of the bottom row. `I` is a straight piece, `L` is a corner.

```yaml
puzzles:
  wires:
    type: wires
    title: " FUSE BOX - LOCK SUPPLY "
    tiles:               # one row per line; any width and height
      - LLIL
      - LLII
      - LILL
    done_text: POWER RESTORED.
    step_back: fuse box
    if: "room:boiler_fuse & !powerOn"
    onSolved:
      - set: powerOn
      - gap: true
      - say: The last wire turns into place. Far above, something goes CLUNK.
```

The checker tells you if your grid **cannot** be solved with any turns.

Both visual puzzles open when a rule runs `puzzle: name`, and report back to the game through `onSolved`. They are named by you; the screen finds a puzzle by its id, so keep ids stable.

## Keypads and spoken answers (just rules)

There is no special puzzle type for these. They are ordinary rules.

**A spoken answer** (SAY FOOTSTEPS):

```yaml
      - verbs: [answer]
        if: brick                                   # already solved
        say: Your voice echoes off the concrete. Nothing else happens.
      - verbs: [answer]
        answers: [footsteps, footstep, steps, foot steps]    # any of these words
        do:
          - set: brick
          - say: A click inside the wall. A brick grinds outward.
      - verbs: [answer]                             # any other answer
        say: '"{obj}," you say. The wall says nothing back.'
```

**A keypad** (ENTER 4369). `code` compares only the digits, so `ENTER 4 3 6 9` works too:

```yaml
      - verbs: [enter]
        if: doorOpen
        say: The door is already open.
      - verbs: [enter]
        code: "4369"
        do:
          - set: doorOpen
          - say: You punch in {digits|1}. The display flashes.
          - say: Deep in the wall, bolts slam back. The blast door swings open.
      - verbs: [enter]
        digits: 4                                   # four digits, but the wrong ones
        alert: " BZZT. {digits|1} - ACCESS DENIED "
      - verbs: [enter]
        say: The display shows four blank slots.    # any other number of digits
```

## The ending and the solution

**Ending the chapter.** Use `mode: won` in a rule, in a quiz's `done`, or in a visual puzzle's `onSolved`. However the chapter is won, the game does the same thing: it records the finish time and moves, shows the win screen with the rank, saves the win to the player's profile, and offers the next chapter. The default screen says `*** CHAPTER n COMPLETE ***` (or `*** YOU ESCAPED ***` on the last chapter of the game). To change it:

```yaml
win:
  title: "*** SILENCE AT LAST ***"      # replaces the heading
  lines:                                # printed right after it
    - The doors unlock behind you.
  area: THE STREET                      # the status bar text after winning (default OUTSIDE)
```

All three keys are optional.

**Ranks** are GHOST (no hints and at most `par` moves), then LOCKSMITH (up to 2 hints), SURVIVOR (up to 5), LUCKY (more). Set `par` to the move count a careful player can beat: your own solution's length plus some wandering.

**The solution** is the list of commands the tests play from the start of the chapter. It is only used by the tests: the released game (`npm run build`) leaves it out, so players can't read the answers in the game's files. A visual puzzle is finished with `solve: puzzle_name`, and so is a `terminal-quiz` (it answers every question, in whatever order that run asks them):

```yaml
solution:
  - look
  - search
  - light match
  - examine plate
  - solve: slide
  - say coin
```

The test plays them, expects the chapter to be won, and complains about any command the game does not understand.

**A chapter that continues from another.** A later chapter starts where the player's story left off. Use `start:` to give it the right room, flags and items. If the player can walk back into rooms of the earlier chapter, write those rooms into the new file too (only the parts that can still happen). Keep the room ids the same as the earlier chapter used.

## Variants: more than one layout

A chapter can come in **2 to 4 layouts** (called A, B, C and D) so a replay is not the same game. The player is given one at random when they start the chapter (or A, the classic one, if they pick CLASSIC). The same chapter file holds all of them. In a layout you can change:

- **where an item is found** (the spoon is in the pillow, or under the bucket, or behind a brick),
- **codes, passwords and answers** (the safe code, the keypad code, a quiz answer, a maze route),
- **the scramble** of the picture puzzles, wiring grids and quizzes.

The golden rule is still rule 4: **every answer must be findable in the game.** Whatever a layout changes, the clues in that layout must change with it. That is what *values* are for.

**Layout A is today's chapter, word for word.** If a player has no layout (an old save, or CLASSIC), they get A, so write A first and make it exactly what the chapter was before you added variants.

### Values: write the clue once

Give each thing that changes a **name**, and write the name in curly brackets wherever it is used:

```yaml
variants:
  A:
    values:
      safe_code: "915"
      note_hint: A sticky note says odd numbers only.
  B:
    values:
      safe_code: "357"
      note_hint: A sticky note says no number twice.

puzzles:
  safe:
    type: lamps
    code: "{safe_code}"                    # the code itself

hints:
  - id: safe
    lines:
      - "{note_hint}"
      - The code is {safe_code}.           # a clue, always right for the layout
```

Layout A plays as `code: "915"` and "The code is 915.", layout B plays as `code: "357"` and "The code is 357." You write the sentence once.

- Value names use **lower case letters, digits and `_`**, starting with a letter: `safe_code`, `screws`. The game's own placeholders (`{obj}`, `{obj2}`, `{dir}`, `{digits}`) cannot be used as names.
- A value is **text** (put codes in quotes, like `"915"`), a **whole number** (`beam_start: 4`), or a **list** (see below).
- **Every layout must give every value.** If B forgets one that A has, the checker says so. A value that is never used is also an error, so a typo cannot hide.
- Put a line that starts with a placeholder in quotes (`- "{note_hint}"`), like any text that starts with a symbol.
- Values work **anywhere in the chapter**: messages, descriptions, hints, `code:`, quiz answers, a maze `route`, a wires `tiles` grid, a patrol `cycle`, and the `solution`.

### Lists as values

A value can be a whole list. Write it as the **only text** of a line, and the list takes that line's place:

```yaml
variants:
  A:
    values:
      tiles: [LLIL, LLII, LILL]
      fetch_rag: [e, open fuse box, n, take rag, e]
  B:
    values:
      tiles: [IIIL, LLLI, LLLL]
      fetch_rag: [take rag, e]

puzzles:
  wires:
    type: wires
    tiles: "{tiles}"              # the whole grid comes from the layout

solution:
  - down
  - "{fetch_rag}"                 # these commands are put in right here
  - open fuse box
```

(A list value cannot sit inside a sentence. The checker tells you.)

### Flags: switches that start on

For a change in *what the rooms do* (an item in a different room), use **flags**. A layout can list flags that are switched on from the very first move. Then ordinary rules and descriptions use them with `if:`, exactly as you already do:

```yaml
variants:
  A:
    values: { spoon_hint: SEARCH the pillow. }
  B:
    flags: [spoonInBucket]                   # on from the start in layout B only
    values: { spoon_hint: SEARCH the bucket. }

rooms:
  cell_corner:
    rules:
      - verbs: [search]
        if: "spoonInBucket & !spoonTaken"    # only layout B reaches this rule
        run: take_spoon_bucket
```

Because layout A has no flags, a rule that says `if: spoonInBucket` never fires in A, and a rule for the old behaviour (`if: "!spoonInBucket"`, or no `if` at all) is just what A always did. **Add the new rule above the old one, and leave the old one alone.** That is how you keep A exactly as it was. You do not need to declare these flags anywhere else: a flag some layout switches on counts as set.

### A chapter that continues from another keeps its layout

When a player carries on from chapter 1 to chapter 2, the game gives chapter 2 the same layout letter (it derives a new seed with the same `seed % count`). So a fact chapter 1 showed (the clock time, the override digits, a code) must be the same in chapter 2's same layout: give chapter 2 the same value names and values as chapter 1 for each letter, and use `{placeholders}` in the carried-over rooms and hints. Give both chapters the same number of layouts. Starting chapter 2 fresh from the menu still works: every layout is complete on its own.

### The solution proves every layout

The checker plays the chapter's `solution:` once **per layout**, with that layout's values filled in, and the chapter has to be won each time. So write the solution with values where it changes:

```yaml
solution:
  - "{fetch_spoon}"
  - enter {safe_code}
```

If one layout needs commands that the others do not, give that layout its own `solution:` inside its section. It replaces the main one for that layout only:

```yaml
variants:
  B:
    values: { ... }
    solution:
      - look
      - ...
```

The hints are checked the same way: there must be a hint stage for every moment of every layout's solution. A quiz that has `shuffle: true` asks its questions in a different order in runs that have a seed (a question that starts `Q1/3` is renumbered to fit), so answer it in the solution with `solve: security`, not by typing the answers.

### What the game does with layouts

- A run remembers which layout it plays (as a number, its *seed*) and saves it. A saved game always carries on in the layout it started in.
- The seed also scrambles the sliding picture and the wiring puzzle, the same way every time that run.
- When the chapter is won, the win screen says `LAYOUT ....... B`, and the player's record remembers which layouts they have cleared (`LAYOUTS SEEN 2/3`).
- Never rename a flag or room id in a layout: saves remember them (rule 3).

## Glyphs and seals

Every chapter can hide one **glyph**: a small mark and a letter, found by exploring and never needed to finish the chapter. The ten glyphs of a disk, read in the order the sealed file shows their marks, spell a word. Typing that word at the DOS prompt (`UNSEAL <word>`) opens the sealed file and plays the true ending. The glyph is the player's reward for looking everywhere, so it must be somewhere a curious player can find without a guide (rule 4 still holds: no guessing, no Googling).

### The `glyph:` key

```yaml
glyph:
  mark: "☼"                  # one character, not a space; unique among the glyphs of a disk
  letter: R                  # one capital letter, A to Z
  found:                     # the lines printed when the player finds it (text lines, like `say`)
    - Scratched into the brick under the bunk, a small mark and a letter beside it.
  steps: [look under bunk]   # tests only: the commands that find it (may use {values}, or { solve: id })
  after: 3                   # tests only: play `steps` after this many commands of the solution (0 = at the very start)
```

- **`mark`** is one character the screen font draws. Use the CP437-style signs (`☺ ☻ ♥ ♦ ♣ ♠ • ◘ ○ ◙ ♂ ♀ ♪ ♫ ☼ ► ◄ ↕ ‼ ¶ § ▬ ↨ ↑ ↓ → ← ∟ ↔ ▲ ▼ ⌂` and the like), which the PC font in the game shows. Put it in quotes.
- **`letter`** is one capital letter.
- **`found`** is a text or a list of lines. It is printed every time the player finds the glyph again; the award line below only the first time in a run.
- **`steps`** and **`after`** are for the tests, like `solution`: the released game leaves them out so the answer does not ship. `mark`, `letter` and `found` do ship. `after` is a whole number from 0 up to the number of commands in the (layout's) `solution`. `steps` must leave the player where the next `solution` command expects them (walk to the hiding place and back).

### The action `glyph: true`

Use it anywhere an action goes (a rule, a snippet, `onEnter`, a puzzle's `onSolved`; not in a `look` list):

```yaml
rooms:
  cell_corner:
    rules:
      - nouns: [corner]
        verbs: [examine, search]
        glyph: true            # prints the `found` lines, then: GLYPH FOUND: ☼ = R   (see C:\SEALED)
```

The run remembers that it found the glyph (`glyph: true` in the saved run), so finding it again in the same run prints the `found` lines but not a second award line. The screen copies it into the player's profile after every turn, and the profile keeps it for good, even if the player restarts the chapter. Finishing a chapter whose glyph the player never found adds a dim line under the win screen: `Something in this chapter was marked. You did not find it.`

The checker rejects `glyph: true` in a chapter with no `glyph:` key, and a `glyph:` key with no `glyph: true` that can happen (an action in a snippet that nothing runs does not count). The glyph is optional: it never counts for the hints, and the chapter must never need it to be won.

### What the tests prove

For every chapter that has a glyph, and for every layout, `tests/chapters.test.ts` plays `solution[0..after]`, then `steps`, then the rest of the `solution`, and checks the glyph was awarded **and** the chapter was still won. It also checks that the plain `solution` wins without the glyph (so the glyph really is off the way out), and that no step is a command the game did not understand. Add `steps` and `after` to your chapter; the tests insist on them.

### Seals: one file per disk

`seals/disk1.yaml` describes the sealed file of disk 1. The build checks it like a chapter or a mail file, and a broken one stops the build.

```yaml
disk: 1
chapters: [1, 10]                          # the chapters (inclusive) whose glyphs form this seal
order: [7, 2, 9, 1, 5, 10, 3, 8, 4, 6]     # chapter numbers, in the order the sealed file shows their marks
word: SOMETHINGX                           # the letters of those glyphs, in `order`
sealed:                                    # the text of the sealed file before the row of marks
  - THIS FILE IS SEALED.
ending:                                    # the true ending, shown when the seal is opened
  - The seal opens.
```

- `order` lists each chapter of `chapters` exactly once. `word` has one capital letter per chapter.
- Once **every** chapter of `chapters` has a `glyph:`, the build also checks that the marks are all different and that `word` is exactly the glyphs' letters in `order`. Until then it checks nothing against the chapters, and the seal is not shown on the DOS drive.
- Each text is a list of lines, up to 76 characters each.

### On the DOS drive

Everything lives in `C:\SEALED` and is made from the player's profile:

| File | When it is there | What it holds |
| --- | --- | --- |
| `GLYPHS.LOG` | as soon as any chapter has a glyph | each glyph the player has found, as `☼ = R   (CHAPTER 1: THE CELL)`, and `3 OF 10 FOUND` for each disk. Glyphs not found are never listed. |
| `DISK1.SEA` | once the disk's seal is complete (see above) | the `sealed` lines, the row of marks in `order`, and a line telling the player to type `UNSEAL` and the word |
| `DISK1.END` | once the player has opened that seal | the `ending`, to read again |

`UNSEAL <word>` at the `C:\>` prompt compares only the letters, in any case. A wrong word gets a short refusal and costs nothing. The right word plays the `ending` a line at a time (any key or tap prints the rest), remembers the disk in the profile (`unsealed`) and adds `DISK1.END`. It works however many glyphs the player found: someone who works the word out from eight letters has earned it. `UNSEAL` is not in `HELP`, so the command itself is a discovery; until a seal is complete the drive does not know it.

### Never change a released glyph

Players' profiles remember **which chapters** they found a glyph in, and players write down the marks and letters. After release, never change a chapter's `mark` or `letter`, and never change a seal's `order` or `word` (unless the glyphs changed, which they must not). Rewording `found` is fine. Do not move a glyph to a different chapter.

## What the checker tells you

| Message (shortened) | What to do |
| --- | --- |
| `unknown key. Did you mean "exits"?` | A key is misspelt, or does not exist. The allowed keys are listed. |
| `unknown room "celar". Did you mean "cellar"?` | A room id you wrote does not exist. (Same for items, snippets, rulesets, puzzles, word lists.) |
| `flag "x" is used here but never set anywhere` | You test a flag nothing ever sets. Usually a typo. |
| `"unlock" is understood as "open"` | Use the verb on the right: the game turns the synonym into it before the rules see it. |
| `can never match what a player types` | Words in `nouns`, `answers` and aliases must be lower case letters, digits and single spaces. |
| `put the code in quotes` | Write `code: "4369"`, not `code: 4369`. |
| `has 2 actions (say, set); write one per list item` | An action is one key and one value. Put several in a `do:` list. |
| `"go" is not allowed in a look list` | A `look` may only describe. Move the action into a rule or `onEnter`. |
| `runs itself in a loop: a -> b -> a` | Two snippets run each other. |
| `includes itself in a loop: a -> b -> a` | Two rulesets include each other (a ruleset may not include itself, directly or through others). |
| `snippet "x" is run from onEnter but contains "go"` | `onEnter` (and every snippet it runs) may not move the player. |
| `unknown verb "examin". Did you mean "examine"?` | A verb in a rule is not one the game knows. For a word of your own, list it under `extra_verbs`. |
| `"Take" must be lower case` | Verbs, words and hint ids are lower case. |
| `"hint" is handled by the game itself` | The game's own commands never reach your rules. |
| `is a reserved word of the language` | An id (or flag) was named `constructor`, `toString`, `__proto__`... See [reserved names](#limits-and-reserved-names). |
| `... the limit is N` | A list, text, grid or the whole chapter is over a [limit](#limits-and-reserved-names). |
| `chapter 3 is already installed` | (When loading a chapter from outside.) A chapter number may be installed once; see the programmers' section. |
| `it cannot be solved` | The wiring grid has no solution. (In a chapter with variants: it says which layout.) |
| `"x" is never used: write {x} where ...` | A value in `variants` is not used anywhere in the chapter. |
| `is missing "x" (every layout needs the same values as A)` | Layout B or C forgot one of A's values. |
| `... (in layout B)` | The problem is only in that layout. |
| `no hints for stage ...` (from the tests) | A moment of your solution has no hint stage; add one or widen an `if`. |
| `the game did not understand "..."` (from the tests) | A command in your `solution` is not handled where the player is at that moment. |
| `rooms the player can never get to` | A room has no exit, `go` or `move` leading to it. |
| `this chapter has no glyph: key` | You wrote `glyph: true` in a chapter without a [`glyph:`](#glyphs-and-seals) section. |
| `the chapter has a glyph but nothing awards it` | Add `glyph: true` to a rule (or to a snippet a rule runs). |

## Limits and reserved names

Chapters can arrive from outside the app, so the checker refuses anything oversized or odd, with a message that names the place and the limit. The limits are generous: chapters 1 and 2 use a tenth of each or less.

| What | Limit |
| --- | --- |
| The whole chapter, written out as data | 1,000,000 characters (the chapter file itself: 2,000,000) |
| One message, description or hint line | 2,000 characters |
| An id (room, item, flag, puzzle, snippet, ruleset, word list) | 64 characters |
| One word a player might type, or a puzzle name such as a `cycle` place | 40 characters |
| One `if` condition | 500 characters |
| One command in `solution` | 200 characters |
| Rooms | 500 |
| Items | 500 |
| Snippets | 500 |
| Rulesets | 100 |
| Puzzles | 100 |
| Word lists | 200 |
| Rules in one room or ruleset | 500 |
| Rules in the whole chapter | 5,000 |
| Actions in one list | 200 |
| Lines in one `say` or description | 200 |
| Words in a word list, `nouns`, `with`, `answers`, `either` group | 200 |
| Aliases of one item | 50 |
| Verbs in one rule | 20 |
| `extra_verbs` | 50 |
| `either` groups in one rule | 5 |
| Hint stages | 200 |
| Hints in one stage | 30 |
| `intro` lines | 50 |
| `solution` commands | 5,000 |
| `start.flags` / `start.inv` | 500 / 100 |
| Blank lines in one `gap` | 20 |
| Spaces in `{digits\|N}` | 20 |
| Digits in a `code`, `digits` or `lamps` code | 12 |
| `slide` tile size | up to 40 x 20 characters (a slide picture is always 3 x 3 tiles) |
| `wires` grid | up to 8 x 8 pieces. (The checker proves a grid can be solved; it gives up on a grid too tangled to prove within a fixed number of steps, and says so.) |
| `maze` route / `lost` lines | 100 / 20 |
| Layouts (`variants`) / values in one layout | 4 / 100 |
| `terminal-quiz` questions / answers per question / quit words | 50 / 20 / 20 |
| `patrol` cycle / rooms in `area` and `watch` | 100 / 100 |

**Reserved names.** The words the programming language itself uses (`constructor`, `prototype`, `__proto__`, `toString`, `valueOf`, `hasOwnProperty` and the other built-in names) cannot be used as a room, item, flag, snippet, ruleset, puzzle, word list or hint id. Looking one of them up would find something the language built in instead of what you wrote. The checker tells you if you try. Real ids like `lamp` or `cell_bunk` are never affected.

## Recipes

**A locked door that needs an item**

```yaml
    rules:
      - nouns: [door]
        verbs: [open, use, go]
        if: "!has:key"
        say: Locked. You need a key.
      - nouns: [door]
        verbs: [open, use, go]
        do:
          - say: The key turns. The door swings open.
          - go: hallway
```

**Pick something up once**

```yaml
      - nouns: [lamp]
        verbs: [take]
        if: lampTaken
        say: You already have it.
      - nouns: [lamp]
        verbs: [take]
        do:
          - set: lampTaken
          - give: lamp
          - say: You take the lamp. (Taken.)
```

**A tool used on a target, in either order** (`USE SPOON ON VENT` and `USE VENT WITH SPOON`)

```yaml
      - either: [[vent, grille], [spoon, teaspoon]]
        verbs: [use, open]
        if: has:spoon
        say: You work the screws loose with the spoon.
```

**A switch that changes the room's description**

```yaml
    look:
      - title: Cellar
      - if: lightOn
        say: A bare bulb shows damp walls and a door.
      - if: "!lightOn"
        say: It is too dark to see.
```

**An exit that opens later**

```yaml
    exits:
      north:
        to: vault
        if: vaultOpen
        else: The vault door is shut.
```

**Something that should only be said the first time:** say it before you set the flag that remembers it.

```yaml
        do:
          - if: "!alarmHeard"
            say: A siren howls somewhere above you.
          - set: alarmHeard
```

## For programmers: adding a new feature

The engine lives in `src/engine/`:

| File | What it does |
| --- | --- |
| `chapters.ts` | the registry: loads `chapters/*.yaml`, `registerChapter(json)`, `startChapter(n)`, `CHAPTER_META`, `LAST_CHAPTER` |
| `validate.ts` | `validateChapter(data, file)`: the checker (also used by `vite.config.ts` at build time) |
| `prepare.ts` | turns a checked file into the shapes the interpreter runs |
| `interp.ts` | the interpreter: rooms, rules, exits, actions |
| `conditions.ts` | the `if` language |
| `limits.ts` | the size limits and reserved names the checker enforces |
| `game.ts` | what every chapter shares: HELP, HINT, INVENTORY, the quiz prompt, the win screen, RESTART... |
| `replies.ts` | what the game says when no rule understood a command (by verb; see [When nothing understood the command](#when-nothing-understood-the-command)) |
| `kinds/` | one file per puzzle type |
| `analyse.ts` | reachability and item checks used by the tests |
| `variants.ts` | the layouts (`variants:`): checks them and turns the file into one plain chapter per layout |
| `glyphs.ts`, `sealcheck.ts`, `sealbook.ts`, `glyphtext.ts` | the glyph hunt: profile logic, the `C:\SEALED` files and `UNSEAL`; the seal checker; the loaded seals; the few words it shows |
| `rng.ts` | the small seeded random number generator (the engine never uses `Math.random`) |

The `chapters/*.yaml` files are turned into JSON by a small Vite plugin in `vite.config.ts` (for dev, build and tests), and the same checker runs on every chapter at build time and again when the game loads a chapter.

**Rules for engine changes**

- Never write a chapter's room id, flag name, item id, number or text in `src/`. If a chapter needs something, add a **generic** action, condition or puzzle type that any chapter can use. (`tests/chapters.test.ts` fails if `src/` mentions the ids of chapters 1 and 2.)
- Keep every saved field (`room`, `flags`, `inv`, `mazeStep`, `quizIndex`, `beam`, `hintLevel`, `chapter`, `seed`...) exactly as it is. A run with no `seed` is layout A and must play exactly as it did before layouts existed.
- Never call `Math.random` in the engine. Anything that needs chance takes a seed and uses `src/engine/rng.ts`; only the screen may pick the seed.
- The checker must reject anything it does not understand, and it must stay free of browser and Node code.
- Add a test, and document the feature in this file.

**To add a puzzle type:** write `src/engine/kinds/yourtype.ts` exporting a `Kind` (see `kinds/kind.ts`): the settings it understands (`keys`, `actionKeys`, `condKeys`), a `check` function that reports mistakes, and optionally `act` (the rule action `puzzle: id`), `show` and `reset`. List it in `kinds/index.ts`. Chapters can then use `type: yourtype`.

**To add an action:** add its name to the lists in `validate.ts`, the argument check in `Validator.op`, the shaping in `prepare.ts` if its value is a list, and its behaviour in `exec` in `interp.ts`.

**Chapters that arrive later (disks):** call `registerChapter(json, { source: 'disk2/ch11.json' })` with the chapter as plain JSON. It runs the same checker and throws a `ChapterError` listing every problem if the data is not valid (nothing changes). Otherwise it adds the chapter, so the menus (`CHAPTER_META`, `LAST_CHAPTER`) and `startChapter(n)` see it straight away. The JSON has exactly the same shape as the YAML.

A chapter number can be installed **once**: registering a number that is already installed throws (so a wrong or hostile download cannot silently replace chapter 1). To replace a chapter on purpose, say so: `registerChapter(json, { source, replace: true })`. The chapters bundled with the game are registered at start-up and are unaffected.

**Safety the engine keeps even for data that got past the checker**

- Chapter tables (`rooms`, `items`, `snippets`, `rulesets`, `puzzles`, `KINDS`) have no prototype, and flag/hint lookups use own properties only, so a name like `constructor` can never read as an inherited value.
- Nested actions, rulesets and room entries are bounded in depth. Past the limit the command stops, prints one `CHAPTER ERROR` line and leaves the run usable; nothing is thrown to the screen.
- `repairRun(state)` (called when a save is loaded, and by `step`/`intro`) puts a run that points at a room its chapter does not have back at the chapter's first room, once, in the state itself.
- A chapter is won in exactly one place (`finishIfWon` in `game.ts`) whether a command, a quiz or a visual puzzle ended it, and the screen records the win in the profile through `noteWin` in `src/session.ts` for every one of them.

**Golden transcripts.** `tests/golden/*.json` were recorded from the original hand-written engine and must not change. One change is expected and allowed: when a chapter stops being the last one (the next chapter is added), its win screen's last lines change from "YOU ESCAPED ... More chapters are coming" to "CHAPTER n COMPLETE ... Press ENTER for CHAPTER n+1". Re-record only that, check the diff touches nothing else, and update the hashes on purpose (done for chapter 2 when Disk 1's chapters 3-10 were added). The first-impressions pass changed them on purpose a second time: the replies to commands nothing understood, HELP's WAIT line, two-word verbs (`look inside/behind`), chapter 1's bunk and win text, chapter 2's yard doorway, its new hint stages and its new `noteSeen` flag, and a quiz that keeps its place after QUIT. Each of those was checked line by line in the diff before the hashes were updated. `tests/golden/MANIFEST.json` holds their sha256 hashes and `tests/golden-manifest.test.ts` fails if any differs. `GOLDEN=overwrite` never updates the manifest, so overwriting a golden file is always visible and needs a deliberate manifest edit.
