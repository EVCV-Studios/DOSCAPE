# DOSCAPE: keeping people playing

A plan for more reasons to start the PC each day. It comes from four research
passes: best-selling escape-room and puzzle games, daily return loops, fake
computer desktops and 1990s easter eggs, and platform features and paid add-ons.
The figures in it are press-reported or company-reported. Check them before
quoting any of them in public.

## Where we stand against the best sellers

| What the hits do | Who does it | DOSCAPE today |
|---|---|---|
| A reason to come back every day | Wordle, NYT Games, Duolingo, Spelunky daily | **Missing** |
| A result you can share without spoilers | Wordle's emoji grid | **Missing** |
| Optional secrets with a "found x/y" count | Tunic, Baba Is You, Rusty Lake Paradise | Two secrets (Windows, BIOS), no count |
| A meta-puzzle that runs across chapters | Rusty Lake Paradise symbols, Baba "Meta" levels | **Missing** |
| A true ending behind optional steps | Rusty Lake Paradise | **Missing** |
| A computer that rewards poking around | Hypnospace Outlaw, Pony Island, Her Story | Strong start (DOS, BIOS, Windows) |
| Achievements | All of them on Steam | Ranks per chapter only |
| Free updates that bring lapsed players back | Inscryption's free mini-expansion, Escape Simulator | Not planned yet |
| Players making rooms | Escape Simulator (4,000+ community rooms) | YAML chapters could allow it later |
| A free demo at a Steam festival | The best-evidenced sales lever found | Free chapters already exist |

The puzzles are not the problem. What's missing is the layer *between*
chapters: something new today, something to collect, and something that ties
the 100+ chapters into one mystery.

## The core idea: the PC gets mail

**Tested against the research, your inbox idea is the right centre for all
of this.** In 1993 that was the point of starting the PC: *"You have new
mail."*

- At boot, after DOS, the PC beeps: `You have 1 new message.` Typing `MAIL`
  (or opening the mail icon on the Windows desktop) shows the inbox.
- **One new message a day.** Opening it marks it read. The message holds the
  day's thing (see the next table).
- Senders are in-world characters: the sysop, a stranger, a colleague who
  isn't who they seem. Over weeks, the mail tells its own side story.
- **Calm, not guilt.** Show "1 new", never a red "37 unread". Missed days
  wait in the inbox and can still be played. Nothing expires; the Hitman
  limited-time targets show what happens when content can be missed for good.
- **Same message for everyone on the same day**, as Wordle does, so people can
  talk about it. The first 60 days are written by hand. After that, a seed made
  from the date picks from pools of riddles, challenges and mini-game setups.
  This works offline with no server.

### What a day's message can be

| Type | Example | Built from |
|---|---|---|
| Riddle | A four-line riddle; type the answer in reply | Text only |
| Chapter challenge | "Escape THE CELL in under 60 moves, no hints" | Existing ranks and records |
| Mini-game run | Today's wires, lamps or slide setup, seeded | Existing puzzle types (`src/engine/kinds`) |
| Hidden file hunt | "I left something in C:\TEMP. Find it." | The DOS filesystem |
| Lore | A message, a photo described in text, a phone log | Text only; feeds the meta-mystery |
| Code fragment | A piece of the season's big lock (see below) | Meta-puzzle |
| New program | "Attached: GHOST.EXE". Installs a hidden program | Easter eggs |

Every day ends with a **share line** to copy:
`DOSCAPE 08 DEC  ▓▓▓░  4 moves · 0 hints · 12-day log-on`
That line is how Wordle spread, and it costs us nothing.

### Log-on streak, done kindly

- Count the "days logged on" in the boot screen: `LAST LOGON: 07-DEC-93 (12 DAYS RUNNING)`.
- **One streak, not two.** Opening the day's mail or finishing the daily disk
  keeps the same streak going (built: `src/streak.ts`).
- **Streak freezes.** Every 7 days in a row earns one, held up to 2. Missing a
  day uses one, so you don't lose the run.
  (Duolingo found that holding streak freezes helped people return, with no
  rise in skipped lessons.)
- Streaks give cosmetics and bragging rights only. Never chapters, hints or
  progress.

## Things to collect

1. **A secrets count per chapter.** For example: `SECRETS 2/5` on the chapter
   card and the results screen. The `secrets` list in `src/profile.ts`
   already exists; it needs per-chapter ids and a total.
2. **An achievements log.** `ACHIEVE.LOG` on drive C:, written as a 1993 text
   file. The same ids later map to Steam, Google Play Games and Game Center.
   Make chapter completion visible; hide only optional secrets, never story
   steps.
3. **Cosmetics earned by playing, never sold.** More phosphor colours,
   keyboard skins, Windows wallpapers and screensavers, boot beeps, and case
   colours. The phone layout (monitor plus keyboard) makes keyboard skins a
   natural reward.
4. **A meta-puzzle that runs across disks.** Each chapter hides one glyph or
   code fragment, as Rusty Lake Paradise does. Every 10 chapters, the
   fragments open a sealed file that leads to a **true ending** for that
   "season". You don't need it for the credits; completionists will chase it.
   With 100+ chapters planned, this gives the series a spine.

## More easter eggs on the PC

The Windows desktop shows what players love: the machine is part of the game.
Below are some original hidden programs, picked from the research list. Each
is our own, not a copy of a real product.

| Program | What it is | Unlock |
|---|---|---|
| A card game of our own (for example "Patience of the Ghost") | Shareware patience with a nag screen; the "register" code is a clue | Mail attachment |
| `BBS.EXE` | Dial a fictional board with a modem screech. The sysop posts hints; other characters leave replies | `ATDT` plus a number found in a chapter |
| A screensaver | Kicks in when idle; now and then shows one hint line | Idle for 2 minutes |
| A music tracker | Plays chiptunes; one tune spells a code in its note names | Found in `C:\SOUND` |
| A falling-letters "virus" | Text drops to the bottom of the screen and leaves a message in the gap. Harmless, and original | Run a file you shouldn't |
| Hidden credits | A key combo in the About box of our Windows desktop | A combo hinted at in a README |
| A BIOS cave crawler | A tiny ASCII crawler behind a "Hidden Memory" option in BIOS SETUP | BIOS password from a chapter |
| `README.TXT` from a former employee | Its version history contradicts the main story | Directory listing |
| `FIND` with capped results | Searches the case files but shows only five hits, so the search itself is the puzzle | A later chapter |

Each one adds to the secrets count. Some feed the meta-puzzle.

All of these follow the puzzle rules: **every clue is inside the game**,
with no Googling. Anything that later spills outside the game (a BBS page, a
Discord riddle) must be optional, extra flavour, never needed to finish.

## Platform and business

1. **A Steam Next Fest demo made from the free chapters.** This had the best
   sales evidence in the research: Valve said post-festival wishlists convert
   to sales far better. Plan the release date around a festival.
2. **A published release schedule for chapter disks** (for example one disk a
   month), with no content that expires.
3. **Free bonus disks** now and then, to bring lapsed players back
   (Inscryption's free mini-expansion, Escape Simulator's milestone drops).
4. **Daily leaderboards and cross-device progress through LOCKNET**
   (Cloudflare Workers plus D1). The server keeps the scores; the offline
   daily mail still works without it.
5. **An itch.io bundle** with a free chapter, and a weekly free mini-riddle on
   Discord or social media as marketing.
6. **Later: player-made rooms.** Chapters are already plain YAML. A safe,
   checked subset could become a room editor, and later Steam Workshop.

### Avoid

- **Paid hints, or puzzles you can pay to skip.** This drew the clearest
  backlash in the research (Move the Box, Lost Yeti).
- **Content that expires** or can be missed for good.
- **Push notifications by default.** Apple guideline 4.5.4 says push must not
  be required for the app to work, and promotional push needs explicit opt-in.
  The in-game inbox is not a push notification. Offer an opt-in daily reminder
  only.
- **Paid random rewards.** Keep daily rewards free and fixed, so the stores'
  odds-disclosure rules never apply.
- **Hidden achievements on story steps**, and big unread counts that feel like
  a debt.
- **Wiping streaks or saves in an update or a move to another platform.** It
  happened to Wordle's streaks when the game moved to the New York Times site.

## Build order

**Phase 1: the daily loop (works offline)**
- The `MAIL` program and inbox screen; "You have new mail" at boot; read and
  unread state in the profile.
- The daily message calendar format (YAML, next to `chapters/`), plus 60
  hand-written days and a seeded fallback built from the date.
- Daily types: riddle, chapter challenge, seeded mini-game run, lore.
- The share line, the log-on streak with a weekly catch-up, and
  `ACHIEVE.LOG` with secrets counts.
- Tests: every calendar day validates and can be solved, in the same way
  `npm test` already plays every chapter.

**Phase 2: depth**
- Four hidden programs first: the BBS, the screensaver, the card game and the
  falling-letters "virus".
- Cosmetic unlocks, the cross-chapter glyph meta-puzzle, and the first true
  ending for chapters 1–10.

**Phase 3: online and storefronts**
- Daily leaderboards and cross-device sync through LOCKNET.
- Steam, Google Play Games and Game Center achievements, mapped from
  `ACHIEVE.LOG`.
- The Next Fest demo build and the published disk schedule.

**Measure from day one:** day-1, day-7 and day-30 return rates; how many open
today's mail; how many copy the share line; and the secrets found per chapter.
