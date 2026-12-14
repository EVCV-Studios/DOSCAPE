# Writing the mail

The mail comes in two streams. The files are YAML in `mail/`, checked by the
build (`src/engine/mailcheck.ts`): a bad file stops the build and says which
file, where in it, and what is wrong.

- STORY (`mail/story.yaml`, `kind: story`): the hand-written days 1, 2, 3 ... with
  no gaps, at least 30. It is personal. Story day 1 arrives on the player's first
  log-on day (local date) and story day k on their k-th calendar day since. Days
  count by calendar, not by visits, so a missed one waits in the inbox. Nothing
  arrives after the last day until a future season file is added. Messages are
  keyed `s1`, `s2` ... in the save.
- DAILY (`mail/pools.yaml`, `kind: pools`): one message per calendar day, the same
  for every player on the same date, drawn from the pools with the global day
  number as the seed (`senders` per type, and `riddles`, `challenges`, `hunts`,
  `lore`: at least 40, 6, 10, 10). Day 1 is `MAIL_EPOCH` in `src/engine/mail.ts`,
  which is the game's one launch date (`src/epoch.ts`, set with `VITE_DAILY_EPOCH`).
  It is the same day 1 as the daily disk, so MAIL #n and DAILY #n are the same date. A player's daily stream starts on their first
  day: there is no backlog. Keyed `d1`, `d2` ... (the global day) in the save.

The share line differs: a daily message shares as `DOSCAPE MAIL #<global day> ...`;
a story message as `DOSCAPE STORY <k>/<total> ...`, with no global number and no
spoilers. The game keeps one daily streak (`profile.streak`, in `src/streak.ts`),
counted in UTC days. A day counts when ANY of that day's new messages (either
stream) is opened, or when that day's daily disk is finished. Doing both counts
the day once. Every 7 days in a row earns a streak freeze, which covers one missed
day, and a player can hold at most 2. The mail itself stores no streak.

## A message

| Key | Meaning |
|---|---|
| `day`, `type` | Story only. Type is `riddle`, `challenge`, `hunt` or `lore` |
| `from`, `subject`, `text` | Sender, subject (44 characters), body lines (76 characters each) |
| `reply` | What the sender says back once it is solved |
| `saver` | One line (60 characters) for the idle-screen screensaver. A nudge, never the answer; the checker refuses a line that holds an accepted answer |
| `answers`, `hint` | riddle and hunt. Case, spaces and punctuation do not matter. The hint shows after 3 wrong replies |
| `chapter`, `goal` | challenge. Goal keys: `moves`, `no_hints: true`, `seconds`, `rank` (GHOST, LOCKSMITH, SURVIVOR). Must be possible: moves at least the chapter's own solution |
| `file` | hunt. `dir`, `name` (8.3) and `text` (story), or `base`, `ext`, `text` (pools: the day number is added to `base`; the message must say `<FILE>`). The text must hold an answer |
| `file.run: fall`, `file.fall` | A program (`.COM`/`.EXE`) with no text. Running it leaves up to 3 lines (40 characters) on a cleared screen, and they hold the answer |

Never type a name: use `<NET>`, `<COMPANY>`, `<PC>`, `<GUI>`, `<EXE>`, `<GAME>`, `<BBS>`, `<SHOP>`
(the board's phone number), `<PATIENCE>` (the card game's code), `<DAY>`. Every riddle must be
solvable in the game or from common knowledge: nothing that needs a search.

A challenge is met by winning the chapter, any time after opening the message. Nothing expires.
A hunt file appears on drive C: only after its message is opened (dated the day it arrived),
from either stream, and stays. Hunt paths must be unique across both streams: generated
files are `base` plus the 4-digit day.

## Pools are append-only (read before editing `pools.yaml`)

Every entry in `riddles`, `challenges`, `hunts` and `lore` has a stable `id`
(`r001`, `c001`, `h001`, `l001` ...; lower case, 2 to 24 characters). The checker
requires it, requires it to be unique across all four pools, and it must never be
reused, even for an entry you delete.

- Add new entries at the END of a pool with a new id. Never reorder, never delete,
  never change an id. Fix a typo in place if you must, but never change what an entry
  means (a stored message resolves to its text).
- Never change `MAIL_EPOCH` (that is, `VITE_DAILY_EPOCH`) after release. It fixes what "day 1" is for every player.
- Each daily day is chosen by `mulberry32(day)` over the pools. Appending shifts the
  choice for days nobody has seen yet. To keep a player's past stable, the pick (entry id)
  and sender are copied into their save the first time a day is shown or opened, and a
  stored day always resolves from that copy. An id that no longer exists falls back to
  the generator's choice rather than breaking.
- `tests/fixtures/daily-ids.txt` records the day to entry table for days 1 to 400. A
  change to it is a tripwire. If you appended on purpose, regenerate it with
  `npx vitest -u` and review the diff.
- Unlocked achievements are also kept in the profile (`achieved`), so they only ever
  go up.

## The clock

The inbox day is `max(today, seenDay)`, where `seenDay` is the highest day the game
has believed. A clock set back never hides mail or repeats a log-on.
A reading more than 2 days past `seenDay` is provisional: it is shown for the session,
moves `seenDay` by at most 1, counts no streak day and stores nothing. A second reading
that agrees with it (the next day) confirms it, so a long honest absence still works.
A save with an impossible `lastDay` or `firstDay` is clamped to `seenDay`.
A challenge is met whenever the chapter is won after the message was opened, whatever
the clock says at that moment.

## Layout and limits

Message bodies are re-flowed when shown: the lines of a paragraph are joined (a blank
line ends a paragraph) and wrapped to the menu's real width (58 columns at most, less
on a narrow screen). Lines that are indented, hold a run of 2 or more spaces, or start
a list item (`- ` or `1. `) are kept as written. So write prose freely up to 76
characters per line, but keep any such preformatted line to 58 (the checker enforces
both). The inbox drops its dot leader and shows the date as MM-DD on a narrow screen.

Reserved hunt file names: a hunt file the player could never find or run is a build
error. Names the prompt would take as a command (`AT*` modem commands, `MAIL`, `MENU`,
the game's own program, DOS commands) and files already on the fixed drive (including
`ACHIEVE.LOG` in the root) are refused. Pool names are checked as `base` + `0001.` + `ext`.

## Known limits

- Save-code size: every daily day shown gets a small record in the save, so the
  shareable save code grows slowly with days played. Not addressed yet.
- The Patience solver (used for hints and the stuck check) runs on the main thread.
  It is fast on normal deals but is not moved to a worker.
