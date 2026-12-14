# DOSCAPE: cheat codes, secret levels, the shop's phone line and more retro

**A plan only. Nothing here is built.** It waits until the current testing is done.

The aim is the feel of the old days: codes passed around the playground that open
secret levels and make the game do silly things. DOSCAPE comes first, then the
website and TardiGeddon.

This repo is public, so do not write real codes in this file.

## What is already hidden

| Where | Secrets |
|---|---|
| DOSCAPE | PANES desktop, BIOS setup, KEYHOLE BBS, Patience of the Ghost, `LEAVES.COM` (the five counted in "Secrets found") |
| DOSCAPE, not counted there | Screensaver hints, `XYZZY` in rooms, two decoy phone numbers, ten glyphs and the sealed true ending on disk 1 |
| Website | Ten lost clusters (see "The hidden layer" in `WEBSITE.md`) |
| TardiGeddon | Seven eggs with a riddles page, plus promo codes for looks |

None of the games has cheats. Most secrets lead nowhere else, so cheat codes can be
the reward that links them.

## The trainer

Players find `TRAINER.COM` in `C:\GAMES`, which is nearly empty today. They type
`TRAINER <code>` at the DOS prompt, and each cheat found stays in a list they can
switch on and off. It works with the phone's on-screen keyboard.

| Type | Ideas | Does the run still count? |
|---|---|---|
| Toys | Upside-down screen, melting text, rude narrator, silly boot sounds | Yes |
| Helpers | Jump to any chapter on a disk you own, see in the dark, freeze the patrol | No |
| Secret levels | "Disk 0": Unit 7's storage room, the night shift's office, an unfinished test room | They have their own achievement |

Keep a separate "Cheats found n/N" count, so "Secrets found" does not change.

## Where the codes could hide

- The BIOS supervisor password box, which only says PASSWORD DISABLED today
- A second BBS phone number
- Winning Patience
- The `LEAVES.COM` message
- The sealed true ending
- A GHOST rank
- The PANES About box
- `XYZZY`, which does nothing today

Every clue must be inside the game. No code may need a web search. Players can share
codes with each other, as they did with magazine cheats.

## Rules

1. **Runs with a helper do not count.** No ranks, records, glyphs, achievements,
   streaks or mail challenges. Switching the helper off mid-run does not clear the mark.
2. **No cheats in the daily disk or the weekly challenge.** The server replays weekly
   runs with the game engine, so cheats stay outside the engine.
3. **Cheats never unlock anything that is sold.** No paid disks, packs, screens, sounds
   or hint tokens, and no unlimited-hints cheat.
4. **Tell Apple.** List every cheat and secret level in the App Review notes. Leave the
   codes readable in the source, not scrambled. Check Apple's current rules before
   submitting.
5. **Never remove or change a released code.** Each code gets a test.

## Dialling the shop by modem

The shop is the "Mail order" page in the main menu. The modem is already in the game
(`ATDT <number>` reaches the KEYHOLE BBS), so the shop can have a number too.

- The player types `ATDT` and the shop's number at the DOS prompt. The modem dials,
  rings and connects, then the existing Mail order page opens.
- **The number is not a secret.** Print it in `C:\DOS\MODEM.TXT`, on the Mail order page
  and in an early mail. Use a 555-01xx number, which is set aside for fiction.
- **Keep the menu entry.** The modem is a second way in. Nobody should have to type a
  command, or wait for a dial tone, to buy something or restore a purchase.
- Links from a locked chapter or a locked screen colour still go straight to the product.
- Any key skips the call, and it is instant with reduced motion or instant text speed,
  as the BBS call is now.
- The dialling is pretend. The real payment is unchanged: Apple, Google or Stripe. With
  no connection, the shop behaves as it does today.
- The Steam and itch.io builds sell nothing in the game, so the call opens the same page,
  which says where to buy.
- Leaving the shop could print `NO CARRIER` at the DOS prompt.

Extra ideas: a shop welcome line that changes with the season, or a "catalogue
hotline" with a recorded message. Calling the shop must not count as a secret or give a
cheat code, so that buying and cheating stay apart.

**Where it fits in the code:** `atStep` in `src/eggs/bbs.ts` needs to say which number
answered, because `connect` always means the BBS today. `runModem` in `src/main.ts` then
opens either the board or `storePage` (`src/ui/storePages.ts`). Add tests beside
`tests/eggs/bbs.test.ts`.

## Going fully retro

The game already has the memory count, AUTOEXEC and CONFIG.SYS, floppy swaps and drive
noise, "Abort, Retry, Fail", the modem handshake, a BBS, shareware nags, falling letters
and a screensaver. These are the things people remember that are still missing.

| Memory | What it could be in DOSCAPE | Size |
|---|---|---|
| Degauss button | Thunk, wobble and a colour swirl on the monitor | Small |
| TURBO button | A case button and a MHz display; off makes text crawl | Small |
| "It's now safe to turn off your computer" | The quit screen | Small |
| `DEFRAG` | Coloured blocks shuffling round the screen; strangely calming | Small |
| `SCANDISK` after a bad shutdown | A joke check the next time you start, skippable | Small |
| Sound card setup | Pick an IRQ and DMA, then "Your sound card works perfectly" | Small |
| Boss key | One key shows a dull fake spreadsheet | Small |
| Someone picks up the phone | The BBS call fills with junk, then `NO CARRIER` | Small |
| Cracktro | Scroller, starfield and chiptune before a secret level, with made-up crew names | Medium |
| Dot-matrix printer | `PRINT` screeches out a chapter result on striped paper, to share as a picture | Medium |
| Code wheel | "Turn to page 7": a puzzle whose manual is **in the game** | Medium |
| Magazine cheats page | An in-game magazine file; some codes are real, some are playground rumours | Medium |
| Four-colour mode | Cyan, magenta and white graphics as a trainer toy | Medium |
| BBS door game | A small turn-a-day text game on the KEYHOLE board | Large |
| Music tracker | Already in `GAMIFICATION-PLAN.md` | Large |
| Homepage circa 1996 | A hidden website page: guestbook, hit counter, "under construction", web ring | Medium |

**How to keep it good:**

- **Retro to look at, modern to use.** Waits can be skipped, and flashing and shaking
  follow reduced motion. No real data is ever at risk.
- **Our own versions only.** Invent every name, logo, tune and crew, as PANES does. No
  real brands, and no sounds or pictures copied from old software.
- **Jokes must look like jokes.** No fake virus or crash that could scare someone into
  thinking their real device is broken.
- **A few at a time.** One or two with each new disk gives players a reason to come back,
  and keeps the escape rooms the main event.
- The homepage guestbook holds made-up messages. A real one would need moderating.

**Best first five:** degauss, TURBO, `DEFRAG`, the boss key, and the phone being picked up.
They are small, instantly recognised, and good in a short video.

## Website

- Finding all ten clusters gives one code for a **toy**. Nothing needed to finish the
  game may live only on the site.
- Change the Konami message, which says "There are no cheats in the game."
- Add a make-believe LOCKNET mainframe to break into, with made-up staff files. It sends
  nothing and never looks like a real login.
- Hide extra clues in `robots.txt`, the page source and the 404 page.

## TardiGeddon and other games

- **TardiGeddon:** moon gravity, big heads, endless ammo and a secret arena, built as
  secret match styles. Only against the CPU or on one device. Never online, and no Slime,
  coins or leaderboard places. Gravity is a fixed number today, so it must become a match
  setting first.
- **Shared style:** the same rules and the same "cheats found" counter in every game. One
  code could work in all of them as a studio signature.
- **Evenfall:** no cheats. It is a mindfulness app.

## Build order, after testing

1. The shop's phone number (small, and separate from the cheats)
2. The trainer, the "does not count" rule and four toys
3. The first five retro touches
4. Helpers, and codes hidden in the existing secrets
5. The first Disk 0 level, with its cracktro
6. The website mainframe and its code
7. TardiGeddon

The other retro touches arrive one or two at a time with new disks.

## Where the cheats fit in the code

| Piece | Place |
|---|---|
| The `TRAINER` command | `runDos` in `src/main.ts`, before `dosStep`; add the name to `RESERVED_COMMANDS` in `src/engine/dos.ts` |
| Keeping helper runs out of records | `noteWin`, `glyphTurn` and `finishTurn` in `src/session.ts` |
| Jumping only to owned chapters | `canPlay` in `src/diskgate.ts` |
| Cheats off in the weekly and daily games | `beginWeekly` and `beginDaily` in `src/main.ts` |
| Secret levels outside the menus | `setTransientChapter`, as `src/daily.ts` uses it |
