# Social accounts

DOSCAPE's social accounts, planned one platform at a time. **Nothing here has
been created yet**: every status below is "Not created", and every handle is the
one to *try first*, not one we own. Each platform has its own guide with every
piece of text to paste; this page holds what they share: the account table,
names, bios, the voice and the rules.

The website already knows the planned accounts (`ACCOUNTS` in
`site/src/social.ts`, all `live: false`). It shows none of them until each is
flipped live: see "After each platform goes live" below.

## The accounts

Create them in this order (the order matters: Discord and Bluesky first, they
are the ones other posts link to; Reddit and itch.io last, they want a game to
point at). "Check" means **we haven't looked**: type the handle into the sign-up
box and see. Never assume it's free.

| # | Platform | Handle to try first, then | Status | Guide |
|---|---|---|---|---|
| 1 | Discord | server `DOSCAPE`; owner account `doscape` (then `playdoscape`) | Not created, check | [DISCORD.md](DISCORD.md) |
| 2 | Bluesky | `@playdoscape.com` (our own domain: a DNS record proves it, so nobody else can have it) | Not created | [BLUESKY.md](BLUESKY.md) |
| 3 | YouTube | `@DOSCAPE`, then `@PlayDOSCAPE` | Not created, check | [YOUTUBE.md](YOUTUBE.md) |
| 4 | TikTok | `@doscape`, then `@playdoscape` | Not created, check | [TIKTOK.md](TIKTOK.md) |
| 5 | Instagram | `@doscape`, then `@playdoscape` | Not created, check | [PROFILES.md](PROFILES.md#instagram) |
| 6 | Threads | comes from Instagram: same handle | Not created | [PROFILES.md](PROFILES.md#threads) |
| 7 | Facebook page | page URL `facebook.com/doscape`, then `/playdoscape` | Not created, check | [PROFILES.md](PROFILES.md#facebook-page) |
| 8 | X | `@DOSCAPE`, then `@PlayDOSCAPE` | Not created, check | [PROFILES.md](PROFILES.md#x) |
| 9 | Reddit | community `r/DOSCAPE`; the account that owns it `u/EVCV_Studios` (then `u/PlayDOSCAPE`) | Not created, check | [REDDIT.md](REDDIT.md) |
| 10 | itch.io | account `evcv-studios`, game page `/doscape` | Not created, check | [PROFILES.md](PROFILES.md#itchio) |
| 11 | IGDB | game entry `DOSCAPE` (needs a free Twitch account to submit; entries are reviewed by IGDB's moderators) | Not submitted | [PROFILES.md](PROFILES.md#igdb) |
| 12 | LinkedIn | company page `EVCV Studios`, URL `linkedin.com/company/evcv-studios` | Not created, check | [PROFILES.md](PROFILES.md#linkedin-company-page) |
| 13 | Twitch (optional) | `doscape`, then `playdoscape` | Optional; only if you want to stream | [PROFILES.md](PROFILES.md#twitch-optional) |

When a handle is taken, use the first fallback that is free **and then use that
same handle on every platform you create afterwards** (where the platform allows
it), so the brand is findable. Write the real handle into the table above and
into `ACCOUNTS` in `site/src/social.ts`.

Not for now: Pinterest, Patreon, Mastodon, Steam (that is a store page, not a
social account: `docs/STORE-LISTING.md` and the launch checklist cover it).

**Where the game is listed** (indie directories and storefronts: itch.io,
IGDB, the subreddits, Game Jolt, the roundup sites and so on) is the launch
checklist's job, not this folder's; this folder is the studio's own channels.

## Sign-up rules

- **Sign up with a playdoscape.com address, never a personal one**, so the
  accounts belong to the company: `developer@playdoscape.com` for everything
  that owns something (Discord, YouTube, Reddit, itch.io, Facebook, LinkedIn,
  Bluesky...), and `support@playdoscape.com` for the contact field. *Check
  `developer@` exists first*: if the domain's email routing has only `support@`,
  add `developer@` as another address that forwards to the owner (in
  Cloudflare: Email, Email Routing, Custom addresses), before signing up
  anywhere. Verification emails go there.
- **Two-step sign-in on every account, with an authenticator app** (a password
  manager's built-in codes are fine), not SMS alone. Save each account's
  **backup codes** somewhere that is not the same email inbox (the password
  manager's secure notes, or printed).
- **Owner plus a second admin.** Where a platform has roles (Discord, Facebook
  page, YouTube brand account, LinkedIn page, Reddit mod list), add the owner's
  personal account as a second admin, with two-step sign-in on that too, so
  one lost login can't lose the channel. Never hand ownership to anyone else.
- **Passwords:** a password manager, a different long password per site. They
  are never written in this repository or in any chat.
- **Business accounts where offered** (TikTok, Instagram, Facebook): the game is
  sold, so the accounts are a company's. Business accounts get analytics and a
  website link; the cost is only chart-music licensing, which our rules avoid
  anyway.
- **Age:** Discord, Reddit, TikTok and the rest are 13+. Link them from the
  website and from each other; **don't link them from inside the game**.

## Names

- **Name everywhere:** DOSCAPE, in capitals, one word. The studio is **EVCV
  Studios** (company: EVCV Limited, UK).
- **Handle:** `@DOSCAPE` where capitals are allowed, `doscape` where they
  aren't. If taken: `PlayDOSCAPE` / `playdoscape`. Bluesky is `@playdoscape.com`
  (it's our domain).
- **Domain in bios:** `playdoscape.com` (the plain `doscape.com` isn't ours:
  never use it). The game itself is `playdoscape.com/play`.
- **Contact:** support@playdoscape.com

## Bios (copy as is)

Use the longest one that fits. They never name another game.

**30 characters** (21):

```
Abort, Retry, Escape?
```

(The slogan. Use it wherever a field is very short.)

**80 characters** (the line the app stores use, and the launch checklist's
bio line):

```
A retro text escape room on a 1993 PC. Type your way out.
```

(57 characters. It fits every 80-character field, with room to add ` Free.` if you
want: 63.)

**160 characters** (157):

```
A retro text escape room on a 1993 PC. Type your way out. Disk 1 is free: ten chapters of locked rooms and riddles. No ads, no timers. Plays in your browser.
```

**One paragraph** (the same as the press kit, `site/src/pages/Press.tsx`, so they
always agree; if the press kit changes, change this):

> DOSCAPE is a text escape room played on a made-up 1993 computer, the LOCK-PC.
> There's no mouse and no pictures: the screen tells you where you are, and you
> type what you do. LOOK. EXAMINE. GO NORTH. Each chapter is a locked place to get
> out of, from a prison cell to the sewers under it. Rooms are bigger than they
> first look, so players walk them to find what's hidden, and every code and
> riddle is answered inside the game: no looking things up. It comes on "disks"
> of ten chapters, like shareware used to. Disk 1 is free; more disks are
> one-off purchases. It plays in a web browser, with Android and iPhone apps on
> the way.

**Studio line** (for "about the people behind it" fields):

> DOSCAPE is made by EVCV Studios, a small independent games studio in the UK
> (EVCV Limited). We make the kind of game we wanted to play: a locked room, a
> blinking cursor, and no one telling you the answer. No ads, no timers, no
> tracking cookies.

**Links, in this order:** `playdoscape.com/play` (the game), then
`playdoscape.com`, then Discord (`playdoscape.com/discord`).

**Hashtags:** `#DOSCAPE` always; then two or three of `#indiegame`
`#textadventure` `#interactivefiction` `#escaperoom` `#retrogaming` `#puzzlegame`
`#indiedev` `#screenshotsaturday` (Saturdays) `#DOS`.

## Voice

Short, plain and a little dry, like the game: a DOS prompt with a sense of
humour. Lower-case jokes are fine; exclamation marks are not. Say less than you
could. British spelling. Real DOS words are a gift: *Abort, Retry, Escape?*, `Bad
command or file name`, `C:\>`, 640K, "Press any key".

- Posts are one thought. A sentence, a screenshot, a link. Not a paragraph with
  emoji.
- No emoji walls. One 🔒 or ▮ is plenty, and none is fine.
- Show the real game: the actual screen, captured from the game (the site's
  capture tool: `site/capture/`). No mock-ups, no stock pictures.
- Answer people. A thank-you or a straight answer to a bug report does more
  than another advert.

## Rules for every post

- **Never give away a puzzle.** No answers, codes, solutions or "the trick is…",
  in a post, a caption, a screenshot, a reply or a video. A screenshot of a room
  is fine; a screenshot with the solved keypad is not. Hints beyond what the game
  itself prints belong only in Discord's spoiler channels (see
  [DISCORD.md](DISCORD.md), "Spoilers"), never on public feeds. That includes the
  cheat-trainer codes and the hidden desktop's secrets.
- **Don't name other games or brands to borrow their audience**, in titles,
  tags, hashtags or bios. Say "text escape room", "text adventure". Players
  will make the comparison themselves; we don't. (The made-up company is
  LOCK SYSTEMS; the game's own words are fine.)
- **Say what's true:** 20 chapters out now (Disks 1 and 2), the game plays in a
  browser, Android and iPhone are *coming*. Keep the numbers in step with the
  website (`/disks`, `/press`) and update them here when a disk ships. Don't
  promise dates the game doesn't have.
- **Money:** Disk 1 is free; further disks are one-off purchases. Never suggest
  anything is pay-to-win or time-limited. No fake urgency.
- **Hints and the daily:** a free daily puzzle exists; hint tokens are for the
  last line of a hint only. Say so plainly if asked.
- **Music and clips:** only the game's own footage and sound, a platform's
  licensed sounds, or royalty-free music. No chart music.
- **AI:** the site and game were made with AI tools, checked by people (the AI
  Policy at `playdoscape.com/legal/ai-policy` says so). Game footage is a real
  screen recording: answer "No" to a platform's "realistic AI content" question.
- **Kids:** the game has no chat and is safe for all; the social platforms are
  13+. Don't aim anything at young children.
- **Reply** to people. Bug reports get "thanks, we're on it", then a note when
  fixed.

## After each platform goes live

1. Fix the handle in the table above and in `ACCOUNTS` (`site/src/social.ts`),
   set `live: true`, and follow `docs/WEBSITE.md` ("Social"): footer "Follow",
   the press kit's Follow list and the search-engine `sameAs` then show it.
2. Add it to the other platforms' link lists.
3. Change its status in this table to "Live" with the date.

## Pictures (`art/social/`)

Made by `python scripts/social-images.py` (needs Pillow, same as
`scripts/make-art.py`; run it again after any logo change). They are drawn from
the game's own screen font and padlock, in the green phosphor look, with a
faint boot screen in the corner that is only decoration (every picture keeps its
logo in the middle, inside the platform's safe area).

| File | Size | Where |
|---|---|---|
| `avatar-800.png` | 800×800 | Profile picture on every platform (round crops keep the whole mark) |
| `youtube-banner-2560x1440.png` | 2560×1440 | YouTube banner (logo inside the middle 1546×423 "visible on all devices" box) |
| `x-header-1500x500.png` | 1500×500 | X header (the profile picture covers the bottom-left; phones crop the top and bottom) |
| `bluesky-banner-3000x1000.png` | 3000×1000 | Bluesky banner (the profile picture covers the bottom-left) |
| `facebook-cover-1640x924.png` | 1640×924 | Facebook page cover. Desktop shows only the middle band (about 1640×624), phones show it all: the logo is in the middle band |
| `discord-banner-960x540.png` | 960×540 | Discord server banner (needs Boost level 2) |
| `discord-server-icon-512.png` | 512×512 | Discord server icon |
| `twitch-banner-1200x480.png` | 1200×480 | Twitch profile banner (optional) |
| `linkedin-banner-1128x191.png` | 1128×191 | LinkedIn company page banner |
| `reddit-banner-1920x384.png` | 1920×384 | r/DOSCAPE banner (phones crop the sides) |

Already in `art/`: the app icon `art/icon/doscape-icon-1024.png` (also fine as an
avatar), the logo files `art/logo/`, the share card `art/store/social-card-1200x630.png`,
the itch.io cover `art/store/itch-cover-630x500.png`, and the store screenshots
`art/store/screens/`. Not made yet: video thumbnails, Shorts, Reddit icon (use
the avatar), Twitch panels.
