# TikTok: @playdoscape

Everything to set up the account and keep it going. Shared names, bios and rules
are in [README.md](README.md); pictures are in `art/social/`.

**Live since 19 December 2026:** https://www.tiktok.com/@playdoscape (the handle
set at sign-up). Signed up with the EVCV Limited Google account (email sign-up
demanded a phone number already used elsewhere). Done: name, photo, bio, DMs
closed to everyone. Still to do in the phone app: Switch to Business Account,
2-step verification, comment keyword filters (section 3), website link.

TikTok is where a short clip has the best chance of reaching people who've never
heard of us. A text game is an odd fit for video, and that's the angle: the
keyboard sounds, the typing, the replies, a locked door, a cliffhanger that stops
before the answer. It gets the same Shorts as YouTube, posted natively (never a
YouTube link or a watermarked download).

## 1. The account

1. Install TikTok on the phone you'll post from, then **Sign up, Use phone or
   email, Email**: `developer@playdoscape.com` (README, "Sign-up rules"). Birthday:
   the account holder's real one (18+).
2. **Username:** `doscape`. If taken, `playdoscape`.
3. **Profile, Menu, Settings and privacy, Account, Switch to Business Account.**
   Category: **Games** (or Entertainment). A company account must be a business
   one under TikTok's terms. The catch: business accounts only get the **Commercial
   Music Library**, not chart songs, which is what our rules want anyway.
4. **Settings and privacy, Security, 2-step verification:** on, with an
   authenticator app plus email. Keep the backup codes offline.

## 2. Profile

Profile, **Edit profile**:

- **Photo:** `art/social/avatar-800.png` (TikTok shows it round; the whole mark sits in the middle)
- **Name:** `DOSCAPE`
- **Bio** (80 characters at most):
  > A retro text escape room on a 1993 PC. Type your way out.

  (57)
- **Website:** `https://playdoscape.com/play`. If TikTok doesn't offer the field yet,
  it appears with the business account or at 1,000 followers; until then, don't
  point at a link that isn't there.
- **Instagram / YouTube:** link YouTube (@PlayDOSCAPE) and Instagram when they exist.

## 3. Settings

Settings and privacy:

- **Privacy:** Private account **off**. Suggest your account to others: **on**. Downloads:
  **on**. Duet and Stitch: **Everyone** (they make good reaction posts, but see
  "Spoilers" below for what to delete).
- **Comments:** allow from **Everyone**. **Filter spam and offensive comments: on**,
  and **Filter keywords: on** with `free nitro, robux, giveaway, telegram, whatsapp,
  bitcoin, airdrop, onlyfans`. Add the spoiler words below.
- **Direct messages:** **No one**, or "Suggested friends" at most. Bug reports and
  business go to support@playdoscape.com.
- **Mentions and tags:** Everyone.

## 4. Posting

Post the same vertical clips as YouTube Shorts, but **upload the original file**,
not a download from YouTube: TikTok hides videos with another platform's watermark.

Each post, in the TikTok app:

1. **+, Upload**, the clip.
2. **Sound:** the game's own keyboard clicks and bleeps are the sound. Add nothing,
   or a quiet bed from the Commercial Music Library.
3. **Text on screen** for the first second, the hook: *"you wake up in a locked
   room"*, *"you can only type"*, *"it's 1993 and this is your whole screen"*.
4. **Caption:** one line, then 3–5 hashtags:
   ```
   Type your way out. Disk 1 is free in your browser, link in bio
   #DOSCAPE #indiegame #textadventure #escaperoom #retrogaming
   ```
5. **More options, AI-generated content: off.** It's for realistic AI footage; a
   recording of a game doesn't need it (README, "AI").
6. **Who can watch:** Everyone. Allow comments, Duet, Stitch.
7. Post in the evening UK time (6–9 pm) to start with; Analytics shows when
   followers are online once there are some.

**First post:** boot it up (YOUTUBE.md Short #1), with the caption above.

## 5. What works here

- **The first second decides everything.** Start on the screen already doing
  something: a typed command appearing, a reply, the cursor. Never a menu or a logo.
- **7–20 seconds** for most posts. One moment per video.
- **Post often:** 3–5 a week beats one polished video. One recording session gives a
  boot clip, a "wrong answer" clip, a "walking around a room" clip and a phone-keyboard clip.
- **Series people follow:** *Type your way out* (a new room's first line, ending
  unsolved); *Things the computer says when you get it wrong*; *The fake 1993 PC*
  (a tour of the files on the drive); *Daily disk: can you do it?* (the first
  line of today's puzzle, no answer).
- **Reply to comments with a video** ("Reply with video"): the most-asked questions
  make easy posts, *except* "what's the answer": answer those with "Discord, spoiler
  bars, link in bio".
- **Trends:** use a trending format when it fits a game moment; don't force it.

## 6. Spoilers

The never-give-away rule applies on TikTok as everywhere ([README](README.md#rules-for-every-post)):

- Every clip ends **before** the solution. Check each frame that shows a lock or riddle.
- Delete comments (and Duets/Stitches of ours) that post an answer. Reply once:
  "Help without spoilers is in our Discord (link in bio)."
- Add these to **Filter keywords** as soon as a disk is live: `the answer is`,
  `the code is`, `walkthrough`, `solution`, `spoiler`. (They hold comments for
  review rather than showing them.)
- Nothing aimed at young children: TikTok is 13+ and the account is for teens and
  adults.

## Done when

- [ ] Business account, username `doscape` (or the fallback), 2-step on
- [ ] Photo, name, bio, website (or noted for later), YouTube linked
- [ ] Privacy, comment filters and DMs set
- [ ] First clip posted
- [ ] README table: TikTok "Live"; `live: true` in `site/src/social.ts` (README, "After each platform goes live")
