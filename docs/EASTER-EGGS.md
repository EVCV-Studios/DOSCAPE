# Easter eggs, phase 2: wiring notes

Four hidden programs, built as self-contained modules. **All four are now wired
into the game** (see "Wiring status" below). The integration notes further down
are kept as the design record; where the code differs, the status section wins.

## Wiring status

- **One source of truth.** `BBS_NUMBER` and `PATIENCE_CODE` live in `src/engine/mail.ts`
  (the mail's `<BBS>` and `<PATIENCE>` tags). `src/eggs/bbs.ts` and `src/eggs/patience.ts`
  import and re-export them. `tests/eggs/wiring.test.ts` checks that day 5 holds the number
  and day 12 holds the code.
- **BBS.** `runDos` in `src/main.ts`: `atStep` first; a connect plays the paced sequence, then
  the board owns the prompt (`bbsPrompt`) until `G` hangs up. Secret `bbs` on CONNECT.
  Modem sounds `dial-connect`, `dial-busy`, `dial-fail` are in `src/sound.ts` (`modem()`),
  and follow the sound setting. The long connect sound is skipped when the speed is `instant`
  or reduced motion is on, because the text then prints at once. `C:\DOS\MODEM.TXT` explains
  `ATDT <number>` without giving the number.
- **Screensaver.** Started from a 2 s poll in `main.ts`. Only in `dos` and `game` modes, and not
  with a puzzle open or while printing (`busy`); otherwise the idle clock restarts. The hint is
  `saverLine(profile, new Date())` (the mail's line), else the next of `GENERIC_HINTS` in
  `src/eggs/hints.ts` (rotates; each 60 characters or fewer). Not a secret, no achievement.
- **Patience.** The PANES icon always opens the game. It reports `onSecret` (adds `patience` to
  the profile), `registered` (read from the profile each time it opens), `onWin` and the deal
  count. The count is stored as `Profile.patienceDeals` (filled in by `fixProfile`, 0 for old
  saves and save codes).
- **LEAVES.COM.** `runDos` awaits `runFall` when `dosStep` returns launch `fall`, with `busy`
  set so the prompt is blocked; afterwards the input is cleared and the prompt and focus come
  back. Secret `leaves`. An empty message falls back to a short default.
- **Secrets and achievements.** `SECRETS` is now `panes, setup, bbs, patience, leaves`.
  New hidden achievements: `bbs-connect` (ONLINE), `patience-register` (PAID IN FULL),
  `leaves-run` (AUTUMN) and `patience-win` (THE GHOST BOWS). `patience-win` is stored as a
  flag in `profile.secrets` (`'patience-win'`) but is **not** in `SECRETS`, so "Secrets found"
  does not count it. Not added: `bbs-read-all`, `saver-wake`.

| Egg | Pure logic | DOM | Tests |
|---|---|---|---|
| BBS dial-up | `src/eggs/bbs.ts` | `src/ui/eggs/bbs.ts` (pacing only) | `tests/eggs/bbs.test.ts` |
| BBS door game | `src/eggs/door.ts` | none (runs inside the board) | `tests/eggs/door.test.ts` |
| Screensaver | `src/eggs/idle.ts`, `src/eggs/starfield.ts` | `src/ui/eggs/saver.ts` | `idle.test.ts`, `starfield.test.ts` |
| Patience of the Ghost | `src/eggs/patience.ts` | `src/ui/eggs/patience.ts` | `patience.test.ts` |
| LEAVES.COM (falling letters) | `src/eggs/fall.ts` | `src/ui/eggs/fall.ts` | `fall.test.ts` |
| Retro touches (6) | `src/eggs/retro.ts`, `src/eggs/defrag.ts`, `src/eggs/power.ts`, `src/eggs/sndsetup.ts` | `src/ui/eggs/defrag.ts`, `src/ui/eggs/boss.ts` | `retro.test.ts`, `power.test.ts` |

All styling is in `src/ui/eggs/eggs.css`. Each UI module imports it itself, so
no change to `style.css` is needed. It uses `--fg`, `--fg-hi`, `--fg-lo` and
`--bg-edge`, so green, amber and white phosphor all work. Only `transform` and
`opacity` are animated. Run the tests with `npx vitest run tests/eggs`.

## New secret ids (`SECRETS` in `src/profile.ts`)

Added: `'bbs'`, `'patience'`, `'leaves'` (done). The screensaver is not a secret (it just
starts), so it has none.

## Proposed achievements (for ACHIEVE.LOG)

| id | Name | When |
|---|---|---|
| `bbs-connect` | `ONLINE` | First CONNECT to the board |
| `bbs-read-all` | `LURKER` | (optional) read every post: needs a small set in the profile; skip for now |
| `patience-register` | `PAID IN FULL` | Registration code accepted (secret `patience`) |
| `patience-win` | `THE GHOST BOWS` | Won a deal (add an `onWin` option if wanted) |
| `leaves-run` | `AUTUMN` | Ran LEAVES.COM (secret `leaves`) |
| `saver-wake` | `AFK` | (optional) the screensaver started once |

## 1. BBS dial-up

**What it is.** The player types `ATDT 555-0193` at the DOS prompt. A modem
sequence (DIALING, RING, RING, `CONNECT 2400`) runs, then THE KEYHOLE BBS
opens as a text menu: three message boards (GENERAL, TECH SUPPORT, AFTER HOURS),
three bulletins, a who's-online list, and Goodbye (`G`) which hangs up. Sysop is
TUMBLER. Posts are dry and mysterious; a few nudge chapters 1 and 2 (matchbook,
fuse box, searchlight, wall safe, "the computer asks questions") without
spoiling them. The sysop's first post says he only gives the number to people
who read their mail, which fits the mail on day 5.

**How the player finds it.** The sysop's daily mail on **day 5** gives the number.
Wrong numbers answer `BUSY` or `NO CARRIER` (always the same for the same
number). Two decoy numbers answer with flavour (`555-0100`, `555-0123`).

**The shop's number is not an egg.** `SHOP_NUMBER` (`555-0150`, in `src/engine/mail.ts`)
opens the Mail order page. It is printed in `MODEM.TXT`, on the Mail order page and in
story day 5, adds no secret, and the menu entry stays. Leaving the shop prints
`NO CARRIER` and returns to the DOS prompt.

**One shared constant.** `BBS_NUMBER = '555-0193'` in `src/eggs/bbs.ts`. When
wiring up, make the mail module import it (the mail text for day 5 should
read `` `${BBS_NUMBER}` ``) so the mail and the BBS can never disagree. The
modem accepts `ATDT5550193`, `ATDT 5550193`, `ATDT 555-0193`, `atdt`, and `ATDP`;
spaces, dashes and dots are ignored.

**Integration.**

1. `src/main.ts`, `runDos(text)`: before calling `dosStep`, try the modem:
   ```ts
   import { atStep, bbsStart, bbsStep, bbsPrompt, type BbsState } from './eggs/bbs';
   import { playTimed } from './ui/eggs/bbs';
   let bbs: BbsState | null = null;           // module state, next to `cwd`
   ```
   - If `bbs` is set, the whole prompt belongs to the board: echo the input with
     `bbsPrompt(bbs)` as its prompt, run `const r = bbsStep(bbs, text)`, print
     `r.lines`, set `bbs = r.hangup ? null : r.state`, then `refreshPrompt()`.
   - Otherwise `const at = atStep(text); if (at)` echo the line as usual, then:
     - not connected: `await print(at.lines, 0)`, play the matching sound (below), return.
     - `at.connect`: `await playTimed(at.seq!, { print: (l) => addLine(l.kind, l.text), instant: reduced || profile.settings.speed === 'instant', aborted: () => false })`,
       then `const s = bbsStart(profile.name); await print(s.lines, 0); bbs = s.state;`
       and add the secret `bbs` (like `toPanes()` does for `panes`).
   - `refreshPrompt()` (where the prompt text is chosen) should use
     `bbs ? bbsPrompt(bbs) : promptOf(cwd)`.
   - `atStep` returns `null` for anything that is not an AT command (`ATTRIB`,
     `ATHENS`, `DIR` ...), so `dosStep` still answers those.
2. `src/engine/dos.ts` `HELP` does not need an entry: the BBS is meant to be
   found. Optionally add `MODEM.TXT` somewhere on the drive saying "AT = attention,
   DT = dial tone, `ATDT <number>`" so the command is discoverable in game.
3. The pause lines are only the `ms` values in `TimedLine`; the player can skip
   them with the speed setting `instant`.

**Optional modem sound** (nothing was added to `src/sound.ts`). Add a function
that plays, with the shared `audio()` context: DTMF dial tones (two sine
oscillators per digit, 70 ms each: rows 697/770/852/941 Hz, columns 1209/1336/1477 Hz;
digit 5 = 770+1336), 1.2 s of silence, two ring bursts (440+480 Hz, 0.4 s on), then
a ~2.5 s handshake of a square wave sweeping 2100 Hz to 1200 Hz to 2400 Hz at low
volume with filtered noise. The `AtResult.sound` field says which to play:
`'dial-connect'`, `'dial-busy'` (480+620 Hz, 0.5 s on, 0.5 s off, x3) or
`'dial-fail'` (the error beep). Respect `profile.settings.sound`.

**Clue the owner still needs to place:** the day-5 mail from the sysop containing
`555-0193`, and ideally one line in an earlier chapter or file that mentions a
"board" or a modem, so players know `ATDT` exists. (Nothing else is needed.)

### The door game: THE MERIDIAN

`D` on the board's main menu lists the doors; `1` opens THE MERIDIAN, a turn-a-day text game.
The player is the night porter of a hotel nobody stays at, climbing 13 floors to Room 4.

- **Turns.** 10 a night. The night turns over at UTC midnight (the same clock as the daily
  disk), whatever the phone's clock says. Out of turns, the door says how long until the next shift.
- **A floor.** Four doors, then a locked stairwell. `O` opens the next door (1 turn), `U` climbs
  (1 turn and a key). Behind a door: an empty room, a key, lamp oil (+3 turns) or a guest.
  Every floor has exactly one way to a key; on floor 13 the last door is Room 4 and needs it.
- **Guests.** Bow (`B`) if the guest has noticed you, slip past (`S`) if not. Wrong costs 2 turns
  (a key guest still hands the key over). The rule is in TUMBLER's post "new door: THE MERIDIAN"
  in AFTER HOURS, so it is found by exploring, not by Googling.
- **The hotel is the same for everyone** (a fixed hash of floor and door), so players can compare notes.
  A full climb takes about a week of nights. Room 4 starts a new shift on floor 1 and counts on
  `T`, TOP PORTERS, next to four made-up callers.
- **The save.** `profile.door` (`fixDoor` repairs it). The game is pure: `bbsStep(state, input,
  { door, now })` returns the new `door`, and `runBbs` in `src/main.ts` saves it. It does not
  touch ranks, records, achievements or cheats, and works in every mode.

## 2. Screensaver

**What it is.** After 2 minutes of no input on the DOS or game screen, a drifting
field of characters streams from the middle of the CRT. About every 20 seconds
one hint line appears in the middle for 5 seconds. Any key or tap wakes it; that
key or tap is swallowed, so it does not type. With reduced motion it is one still
frame, with no movement.

**How the player finds it.** By leaving the PC alone. The plan lists it as an
unlockable cosmetic; the whole thing is ordinary, so it needs no unlock.

**Integration.** `src/main.ts`, once at start-up:
```ts
import { idleTracker, SAVER_IDLE_MS } from './eggs/idle';
import { startSaver } from './ui/eggs/saver';
const idle = idleTracker(SAVER_IDLE_MS, Date.now());
let saver: { stop(): void } | null = null;
for (const ev of ['keydown', 'pointerdown', 'touchstart'] as const)
  window.addEventListener(ev, () => idle.touch(Date.now()), { passive: true });
setInterval(() => {
  // Not while a puzzle, PANES, the BIOS, or the boot sequence is up.
  if (saver || puzzleOpen || mode === 'panes' /* or booting */) return;
  if (idle.fire(Date.now())) saver = startSaver(crt, {
    reduced,
    hintLine: nextHint(),                 // see below
    onStop: () => { saver = null; idle.touch(Date.now()); },
  });
}, 2000);
```
- `crt` is `#crt` (`position: relative`; the saver is `inset: 0` inside it).
- The `idle.touch` listeners must be registered before the saver's, and the
  saver's own capture-phase listener swallows the waking event, so it never
  reaches the touch handler: that is why `onStop` calls `idle.touch` itself.
- Pause it while the game is not at a prompt (`mode`, puzzle overlays, boot, menus
  that are playing a sound). When `fire` returns true while one of those is up,
  call `idle.touch(Date.now())` to try again after another full period.
- `hintLine`: the caller decides. Suggestion: a small list in code, one line each,
  e.g. a hint for the chapter in progress, or a line like `HAVE YOU TRIED ATDT?`.
  `nextHint()` can rotate through them. Keep every line under ~60 characters.
  Optional `hintEveryMs` overrides the 20 s.

**Clue to place:** none needed. The owner writes the hint lines.

## 3. Patience of the Ghost (shareware card game)

**What it is.** A PANES program by an invented shareware author (E. THRIPP, THRIPP
SHAREWARE, P.O. BOX 40, LOWER MARLOW). Original rules, not Klondike or Pyramid:
7 columns of 4 cards, only the top of each face up, plus a one-pass stock and
waste. Remove two face-up cards that add to 13 (A=1, J=11, Q=12) or a King alone.
One "ghost cell" holds a single card. **Every deal handed out is solvable** (a
solver in `patience.ts` checks; the HINT button follows its winning line).
Touch or mouse: tap a card to pick it, tap a second to pair them, tap a King to
remove it, tap the empty ghost cell to park the picked card. Keys: 1-7 columns,
W waste, C ghost cell, D or SPACE draw, H hint, N new deal.

**The nag.** It shows when the program opens and after every 30th new deal.
It counts down 5 seconds before "Continue" works, then shows
"UNREGISTERED COPY ... send $15 to THRIPP SHAREWARE, P.O. BOX 40, LOWER MARLOW".
It has a Registration code field. A correct code removes the nag, never shows it
again (pass `registered: true` next time), and calls `onSecret('patience')`.

**The code.** `PATIENCE_CODE = 'GHOST-4417'` in `src/eggs/patience.ts`. It is
accepted in any case, with or without the dash, with spaces ignored
(`isPatienceCode`). The player finds it in the **day-12 mail**. When wiring up,
make the mail module import this constant for that day's text so they cannot
drift apart.

**How the player finds it.** The icon is already on the PANES shelf as
`Patience` (it currently says "Cannot find PATIENCE.EXE. Please insert Disk 2").
The plan says it unlocks from a mail attachment.

**Integration.** `src/ui/panes.ts`:
1. Import `openPatience` from `./eggs/patience`, and add to `Opts`:
   `onSecret(id: string): void;` and `registered?: () => boolean` (or just pass
   the profile's secrets list).
2. In `shelf()`, change `add('cards', 'Patience', () => disk2(desk, 'PATIENCE.EXE'))`
   to open a window, once unlocked (a profile flag set by the day when the
   mail attaches it; until then keep the Disk 2 box):
   ```ts
   function patience(desk: HTMLElement) {
     if (desk.querySelector('.eg-pc')) return;
     const w = win(desk, 'Patience of the Ghost', { w: 40, h: 28, y: 6,
       menus: { File: [['Exit', () => { pc.close(); w.close(); }]] },
       onClose: () => pc.close() });
     const pc = openPatience(w.body, { sound: opts.sound, onClose: () => w.close(),
       onSecret: opts.onSecret, registered: opts.registered?.() });
   }
   ```
   (`h: 28` is in em: the nag is about 20 lines tall; do not go much smaller.)
3. `src/main.ts` `toPanes()`: pass `onSecret: (id) => { if (!profile.secrets.includes(id)) { profile.secrets.push(id); saveProfile(); } }`
   and `registered: () => profile.secrets.includes('patience')`.
4. Optional: `openPatience` accepts `deals: { get, set }` if the deal count should
   survive between sessions (store it in the profile). Without it the count lives
   for the page session.

**Clue to place:** the registration code `GHOST-4417` in the day-12 mail, and the
mail attachment that unlocks the icon. The nag's address is a good clue too:
the mail could be a receipt from THRIPP SHAREWARE.

## 4. LEAVES.COM (falling letters)

**What it is.** The player runs a file they should not. Every character on the
text screen comes loose and falls to the bottom, one by one, with gravity,
piling up. A message appears in the cleared space (about 3 to 5 seconds), then
the screen comes back exactly as it was. Nothing is changed or deleted. Any key
or tap ends it early. With reduced motion there is no falling: just the message.

**How the player finds it.** A file the player is told not to run, e.g.
`C:\TEMP\LEAVES.COM` or one planted by a mail ("Attached: LEAVES.COM. Do not
run this."). `FALL_FILE` in `src/eggs/fall.ts` holds the name.

**Integration.**
1. `src/engine/dos.ts`: add `'leaves'` to `type Launch`; add an `exe(..., 'leaves')`
   file in a folder (a `TEMP` dir that has a README, or via `ExtraFile` from the
   mail); `src/main.ts` `runDos`: `if (res.launch === 'leaves') await leaves();`
2. `src/main.ts`:
   ```ts
   import { runFall } from './ui/eggs/fall';
   async function leaves() {
     busy = true;
     await runFall(screen, { message: `THE LEAVES FALL EVERY AUTUMN.\nNOTHING IS BROKEN.\n- ${BRAND.company}`, reduced });
     busy = false;
     // add the 'leaves' secret, then refreshPrompt()
   }
   ```
   `runFall` takes the `#screen` element and covers it with a layer, hides the
   original while it runs, and puts it back in a `finally`. It reads the last
   screenful of lines (`.line` children, hard-wrapped at the screen width).
   The prompt row under the screen is left alone. The message should be short
   (4 lines or fewer); it is what carries the clue (see below).
3. The message text should use `BRAND` names, never hard-coded ones.

**Clue to place:** a message that is worth the trip, e.g. a code or a hint line
for a later chapter; `README.TXT` or an earlier mail should say something
about `C:\TEMP` so that the file is findable.

## 5. TRAINER.COM (cheat codes)

**What it is.** `TRAINER <code>` at the DOS prompt, from any folder. Each code found stays in
a numbered list: `TRAINER` shows it, `TRAINER <number>` switches one, `TRAINER OFF` switches
them all off. The program and its notes are in `C:\GAMES`.

| Toy | What it does | Where its code is |
|---|---|---|
| Upside down | Turns the DOS and game screen over. Menus, puzzles and PANES stay upright | `TRAINER.TXT` |
| Melting text | Old words sag when the next command is typed; the newest text stays crisp | KEYHOLE board, AFTER HOURS |
| Rude narrator | Remarks about the player in story chapters, never about the room | PANES About box |
| Silly boot | A kazoo, a boing and a slide whistle at power on | BIOS supervisor password |
| Four colours | The old four-colour graphics card: cyan text, white bright text, magenta dim text, on black, whatever the phosphor setting (`body.ch-cga`) | The magazine `C:\MAGS\FLOPPY37.TXT`, the one tip that works |
| Reverse video | Dark text on a light screen in the phosphor's own colour, no glow (`body.ch-inv`) | `C:\BADGER\BADGER.EXE`: the slip in the box, once the code wheel question is answered |
| Piano keys | Each key typed plays a note instead of the click: A to G play their own note, anything else a note of C major | `C:\SOUND\VEGPATCH.BLP` in BLIPTRAK: the lead line's note names, with the sample names saying "read the lead, then TRAINER it" |
| Greenbar paper | Dark ink on striped continuous paper: pale green and cream bands three lines deep that scroll with the text, no glow (`body.ch-bar`) | **On the website**, the one code that is not in the game: the vault of the LOCKNET mainframe at `/mainframe` (see `WEBSITE.md`) |

| Helper | What it does | Where its code is |
|---|---|---|
| Chapter skip | The CHAPTERS menu opens every chapter, to play only. A chapter on a disk not owned still asks for the disk | THE MERIDIAN's Room 4 ending: the line above yours in the register |
| Night vision | Dark places are lit, as lighting the match would (`nightVision` in `src/engine/game.ts`: a ruleset called `dark` that switches off with a flag gets that flag) | The Patience of the Ghost win screen: the ghost whispers it |
| Frozen patrol | Searchlights and guards stay where they point (`Ctx.frozen`, read by `patrolTick`) | One of the screensaver's lines (`src/eggs/hints.ts`) |

The codes are in `CHEATS` in `src/eggs/cheats.ts`. **Never remove or change one**:
`tests/eggs/cheats.test.ts` holds them all. For App Review, copy that list into the notes.

- **Playground rumours.** The magazine also prints codes that were never real (`RUMOURS` in
  `src/eggs/cheats.ts`). TRAINER gives each its own answer but finds and switches nothing. GOLDFISH
  says "Try again on a Tuesday", and on a Tuesday, "Still no fish". A rumour must never be a real code.
- **Toys are off in the daily disk and the weekly challenge.** `cheating(id)` in `src/main.ts` decides.
- **Helper rule.** A turn taken with a helper on sets `helped` on the run for good, and
  `src/session.ts` then records nothing for it. The win screen says TRAINED RUN, and if the next
  chapter was not already unlocked by real progress, ENTER (and Continue in the menu) stops and
  says it stays locked (`lockedAfterHelp`). CHAPTER SKIP still reaches it from the CHAPTERS menu.
- **Helpers reach the engine only as step options** (`StepOptions.helpers`), passed by `src/main.ts`
  through `cheating()`, so never in the daily disk or the weekly challenge. The LOCKNET replay never
  passes them, so a replayed run is always played without help.
- **Saved** as `Profile.cheats` (`found` and `on`). It is not a secret and earns no achievement;
  PROGRESS shows "Cheats found" once there is one.

## 6. Retro touches

Small things people remember from real PCs. None is a secret or a cheat: they work in every
mode, change nothing in a game, and never touch a save. Sounds are in `src/eggs/retrosound.ts`.

| Touch | How to get it | What it does |
|---|---|---|
| TURBO | The button on the phone's chin, or `TURBO`, `TURBO ON`, `TURBO OFF` | The red display shows 66 or 8 MHz. Off, text crawls (`printMs`). For this session only |
| Degauss | The button on the phone's chin, or `DEGAUSS` | Click, thunk and hum; the picture wobbles and a rainbow swirls over it. Again within 8 seconds and the relay only clicks |
| `DEFRAG` | `DEFRAG` from any folder (`C:\DOS\DEFRAG.EXE`) | A text-mode optimiser tidies a made-up drive in about 20 seconds, with drive chatter. Any key or tap stops it |
| Boss key | F9, or tap the LOCK-PC badge on a phone | A dull spreadsheet (LOCKCALC) fills the monitor at once. Any key or tap puts everything back |
| The phone is picked up | Type on THE KEYHOLE | After 4 lines in a call, a 12% chance each line, once a session at most: junk, `+++`, `NO CARRIER`, and why |
| `SHUTDOWN` | `SHUTDOWN` from any folder | Saves, parks the heads, then "It's now safe to turn off your computer" in orange. Any key or tap switches off, back to the power button and a fresh start at `C:\` |
| `SCANDISK` | Close the game without `SHUTDOWN`, or type `SCANDISK` (`C:\DOS\SCANDISK.EXE`) | A joke drive check: no problems, one odd sock. At start-up only with the full start-up on, and at most once every 3 days. Any key or tap prints the rest |
| Printer | `PRINT` (a progress report) or `PRINT <file>`, from any folder | A 9-pin dot-matrix printer screeches a sheet out of its slot a line at a time, on green-bar tractor-feed paper. SHARE sends it as a PNG; TEAR OFF closes it. Programs are refused; past one sheet the paper jams. Any key or tap prints the rest |
| Sound card setup | `C:\SOUND\SNDSETUP.EXE` | Asks for an IRQ (2, 5, 7, 10) and a DMA (0, 1, 3), plays a test chord, and the card always works perfectly. It owns the prompt while it asks; Q gives up |
| Music tracker | `C:\SOUND\BLIPTRAK.EXE` (`src/eggs/tracker.ts`, `src/ui/eggs/tracker.ts`) | BLIPTRAK 1.3 plays three of our own four-channel tunes (`.BLP` files) on square, triangle, saw and noise voices, the pattern scrolling past the playing row. Arrows pick a song, SPACE plays or stops, ESC leaves; stopped, UP and DOWN (or a swipe) move through the rows. With the sound off the rows still scroll, so the notes can be read |

- `C:\DOS\MONITOR.TXT` explains DEGAUSS and TURBO, and HELP lists DEFRAG. A saver hint
  gives the boss key. `TURBO`, `DEGAUSS` and `DEFRAG` are reserved names, so no hunt can use them.
- With reduced motion, degauss only fades the colour, and DEFRAG shows the tidy drive at once.
- The chin is only drawn on a phone or tablet, so a desktop uses the commands and F9.
- Whether the PC was shut down is kept under `doscape.power.v1`, apart from the profile:
  `{ on, scan }`. A missing or damaged log counts as switched off, so the first start is never
  scolded. ScanDisk's dirty message ends "Your real device is fine", so nobody worries.
- **Sharing the printout** (`src/ui/share.ts`): in the apps the PNG is written to the cache with
  `@capacitor/filesystem` and handed to `@capacitor/share`; in a browser it uses the Web Share API
  when that takes files, and otherwise downloads the PNG. The report has times, moves, hints and ranks,
  never a room or an answer. The iOS app's `PrivacyInfo.xcprivacy` gives Apple the reasons for the
  file-timestamp (Filesystem) and UserDefaults (Preferences) calls.
- HELP lists SCANDISK and SHUTDOWN, which are reserved names. SNDSETUP is only in `C:\SOUND`, to be found.

**The code wheel** (`src/eggs/codewheel.ts`, picture in `src/ui/eggs/codewheel.ts`). `C:\BADGER` holds
BADGER'S CASTLE, a made-up 1993 game by LANTERN SOFT, with `CODEWHL.EXE` (the wheel from its box) and
a README. The game asks which number shows in window 1, 2 or 3 when an animal on the inner disc sits
under a thing on the outer ring. WHEEL at its prompt, or CODEWHL at DOS, brings out the wheel: arrow
buttons, arrow keys or a swipe turn it a notch. The question stays the same until it is answered, so
leaving to find the wheel is fair. Three wrong numbers go back to DOS. The right one "runs" the game
(the rest is on Disk 2) and prints the reverse video code. The numbers on the base (`BASE`) must never
change. Screen readers hear every pairing and all three windows after each turn.

## 7. Disk 0: secret levels

The magazine `C:\MAGS\FLOPPY37.TXT` ends with a note about its cover disk, DISK 0, "a level they left off
the release": lost cover disks are in drive A:, and this one never came out. At the DOS prompt `A:` (or
`DIR A:`) lists it and stays on C:, `TYPE A:NFO.TXT` reads the crew's notes, and `A:UNIT7` runs it.
`B:` is not ready. All of it is answered by `driveAStep` in `src/disk0.ts`, before DOS is asked.

**The crack intro** (`src/eggs/cracktro.ts`, on screen `src/ui/eggs/cracktro.ts`): THE NIGHT SHIFT's logo
over moving raster bars, a starfield, a sine-wave scroller with made-up credits and greetings (MOTHBALL,
LANTERN, DOT and NIGHTJAR, the same night shift as the website's mainframe), and a looping three-channel
chiptune played with BLIPTRAK's note maths. ENTER, any key or a tap starts the level; ESC goes back to
DOS. Reduced motion stills the bars and stars and sets the scroller's words out in full. Sound off: silent.

**UNIT 7** (`secret/disk0.yaml`, chapter 99998): the storage room at LOCK SYSTEMS, where Unit 7 was boxed
up for not staying switched off. The empty slots on the back shelf (4, 7, 9) open the cage's lock, the
night shift's log says the power lead is in the desk drawer, and plugging Unit 7 in and switching it on
wins: its screen shows a C:\> prompt. Some walls are labelled unfinished. Par 25.

How it plays, compared with a chapter in the menus:

- It is a side chapter like the daily disk (`isSideChapter` in `src/engine/chapters.ts`): the story run
  is set aside and comes back after, nothing is recorded in `p.chapters`, no rank is shown, and there is
  no glyph. Its hints are free.
- It is never saved: closing the game or typing MENU leaves it, and `A:UNIT7` starts it again.
- Escaping it adds `disk0` to `p.secrets` (not one of the five counted in `SECRETS`) and earns the hidden
  achievement `disk0-escape`, UNIT 7 IS ON. A helped run earns neither. ENTER goes back to DOS.
- Its file lives in `secret/`, not `chapters/`, so it is not numbered with the menus. The chapter plugin
  checks it and strips its solution exactly like the others, and `tests/chapters.test.ts` plays it through.
- Rule 4 of `CHEATS-PLAN.md`: it must be listed in the App Review notes with how to reach it.

**NIGHT SHIFT** (`secret/disk0-night.yaml`, chapter 99997): the second level. UNIT 7's win says a file has
turned up on the disk, and from then on `A:` lists `NIGHT.EXE` too (before that, `A:NIGHT` is a bad
command). The night shift's office at 3:12 in the morning: the phone is dead until DOT's switchboard is
rewired (a `wires` puzzle), the extension list says the gatehouse number is the same as the stopped
clock (312), the porter unlocks the night door but only after clocking off, and the blank clock card is
in the locker room. Par 30. It plays exactly like UNIT 7, earns `disk0-night` and the hidden achievement
CLOCKED OFF. The levels are listed in `DISK0_LEVELS` (`src/disk0.ts`), each with the level before it,
and their numbers and secrets in `DISK0_SECRETS` (`src/engine/chapters.ts`).

## Open questions for the designer

- Where is `LEAVES.COM` hidden, and what does its message say?
- Which day unlocks the Patience icon (a day 12 mail "attachment")? The code is
  decided, the unlocking flag is not.
- Do you want `patience-win` / `bbs-read-all` achievements? They need small extra
  hooks (`onWin` callback, a profile set of read posts).
- The BBS content is placeholder-level writing (dry and spooky). Review the tone
  and the chapter hints in `BOARDS` in `src/eggs/bbs.ts` against later chapters.
- Modem sound is added (`modem()` in `src/sound.ts`); tune the recipe by ear.
