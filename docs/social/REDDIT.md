# Reddit: r/DOSCAPE

Shared names, bios and rules are in [README.md](README.md); pictures are in
`art/social/`. **Not created yet.** Community name to try: `r/DOSCAPE`. If it's
taken (check: reddit.com/r/DOSCAPE), try `r/PlayDOSCAPE`. Reddit's screens move
about: the steps name what to look for, not exact clicks.

Reddit is 13+. Like Discord, link it from the website and other socials, **never
from inside the game** (README, "Sign-up rules").

---

## 1. Lock it down first

1. **Who owns it:** make the top moderator a Reddit account signed up with
   `developer@playdoscape.com`, username `EVCV_Studios` (then `PlayDOSCAPE`), with
   **two-step sign-in** on and backup codes kept somewhere other than that inbox.
   Reddit is a company account here: if you start from a personal one, add the
   company account as a moderator with full permissions and move it to the top.
2. **Type:** keep it **Restricted** (anyone can see, only approved users post) until
   sections 2 and 3 are done, then switch to **Public**.
3. **Mature (18+):** **off**. **Content tag:** Gaming, Video games.

## 2. Look

- **Community icon:** `art/social/avatar-800.png`
- **Banner:** `art/social/reddit-banner-1920x384.png` (phones crop the sides; the logo is in the middle)
- **Theme colours:** primary `#4fdc6c` (the game's green), highlight `#b9ffc4`, background `#0a120c`.
- **Display name / title:** DOSCAPE
- **Description** (500 characters at most):
  > The official community for DOSCAPE, a retro text escape room on a 1993 PC. Type your way out. Share your screen, ask for help (spoiler-tagged, please), suggest chapters and report bugs. Play free in your browser: playdoscape.com/play. Android and iPhone are on the way.

  (269)
- **Sidebar links** (Community widgets, Button or Link widget):
  Play: playdoscape.com/play · News: playdoscape.com/news ·
  Discord: playdoscape.com/discord (when it exists) · How to play: playdoscape.com/how-to-play

## 3. Rules (Mod tools, Rules)

All apply to posts and comments. "Auto Enforce" is Reddit's AI check (posts only).

| # | Rule | Description | Auto Enforce |
|---|---|---|---|
| 1 | Be kind | No insults, harassment or hate. | Report |
| 2 | Spoilers: mark them, and never in titles | Use the **spoiler** tag on any post or image that gives away a puzzle. Titles name the chapter number only ("Ch 7: the yard"), never the answer. Comments with answers go in spoiler bars (`>!like this!<`). | Report |
| 3 | No cheat codes or unreleased content | Don't post the cheat-trainer's codes or anything from chapters that aren't out yet, even marked as a spoiler. | Report |
| 4 | No spam or self-promotion | Apart from your own DOSCAPE screens, clips and art. | Remove for review |
| 5 | Keep it about DOSCAPE | Other games are fine for comparison, not for promotion. | Report |
| 6 | No cheating, exploits or piracy | Report exploits privately to support@playdoscape.com. | Report |
| 7 | Bug reports need details | Say what happened, on which device and browser, in which chapter, and how to make it happen again. Use the Bug flair. | off |
| 8 | No personal information | Don't share your own or anyone else's email, address or real name. | Report |

"Remove for review" hides a post until a mod approves it in **Queues**: check
Queues every day or two. Reddit's filters catch even our own posts while the
account is new (they show red in mod view only; approve them).

## 4. Post flairs (search tools for "flair"; Require post flair is on)

| Flair | Colour | For |
|---|---|---|
| News | green | updates from us (mods only) |
| Screenshot | amber | your screen, a room, a funny reply |
| Help (spoilers inside) | red | stuck on a puzzle: chapter number in the title, answers spoiler-tagged |
| Suggestion | blue | ideas for chapters, features |
| Bug | grey | problems (see rule 7) |
| Question | white | how do I...? (not a puzzle) |
| Daily | purple | the daily puzzle: no help without spoilers |
| Fan art | pink | drawings, edits |

For "Help" and "Daily" posts, turn on Reddit's **spoiler** toggle by default (a mod
reminder in the removal reasons: "Please mark this post as a spoiler").

## 5. Spam and safety

**AutoModerator** (Mod tools, Automod) adds the bug-report tip and the spoiler
reminder:

```yaml
# Bug reports get a reminder of what helps.
type: submission
flair_text (includes): ["Bug"]
comment: |
    Thanks for the report. If you haven't already, tell us **which device** (and browser or app), **which chapter and room**, **what happened**, and **how to make it happen again**. You can also email support@playdoscape.com.
comment_stickied: true
---
# Help posts: spoilers and titles.
type: submission
flair_text (includes): ["Help"]
comment: |
    Reminder: put the **chapter number** in the title, mark this post as a **spoiler**, and wrap anything that helps in spoiler bars (`>!like this!<`). Helpers: start with a nudge or a question before the answer.
comment_stickied: true
```

**Automations** (Comment Guidance): *Scam Phrases* blocks comments containing
`free nitro`, `nitro gift`, `steam gift`, `steamcommunity.gift`, `discord.gift`,
`airdrop`, `onlyfans`; Reddit's own *link shorteners* and *PII email* templates
are on too.

**Safety Filters:** Ban evasion, Reputation, Adult content promoters, Harassment
and Mature content on; Crowd control **off** (it would hold back every new fan).
Hide untrusted reports on.

**Settings:** AMAs mods only; Community guide on with a welcome message and three
Resources (Play, Discord, How to play).

## 6. First posts

1. **Welcome (pinned, News flair):**
   > **Welcome to r/DOSCAPE.**
   >
   > DOSCAPE is a retro text escape room on a 1993 PC. You type what you do; the screen tells you what happens; every code and riddle is solved inside the game. Disk 1 is free: playdoscape.com/play. Android and iPhone are on the way.
   >
   > Post your screen, ask for help, suggest chapters and report bugs here. The rules are short: be kind, mark your spoilers, and put the chapter number (never the answer) in a help post's title. The Discord (playdoscape.com/discord) is the quickest place for help.
   >
   > Abort, Retry, Escape? The DOSCAPE team (EVCV Studios)
2. **"What should we build next?" (pinned, Suggestion flair):** ask what kind of
   chapter or place people want; reply to the best ones.
3. **A real screen** (Screenshot flair): the boot screen or a first room.

## 7. Keeping it alive (about 15 minutes, twice a week)

- **Every update or new disk:** a News post (title, the 3 best changes, link).
- **Weekly:** one real screen or short clip; a "Daily" thread each day or week if
  people use it.
- **Reply to every question and bug** in the first months, even with "we're on it".
  Reddit rewards communities where the developers answer.
- Once a few regulars appear, invite one or two as moderators (with 2FA).

## 8. Getting people there (be careful: Reddit dislikes adverts)

Reddit expects people to take part, not just advertise: mostly genuine comments, a
little of our own (the 9:1 spirit). **Read each subreddit's rules first**, and post
from the company account saying plainly "I'm the developer". **I have not checked
these communities' current names or rules**: confirm each one exists and what it
allows before posting.

| Community to check | What probably fits |
|---|---|
| r/interactivefiction, r/textadventures | text-game fans: the game itself, honestly described, if their rules allow self-promotion (many allow it only on set days or threads) |
| r/WebGames | the game itself, once ("A retro text escape room on a 1993 PC, plays in your browser") |
| r/playmygame | the game, asking for feedback |
| r/IndieGaming, r/indiegames | a good screen or clip, not a link-only post |
| r/gamedev, r/IndieDev | Screenshot Saturday threads, and how something was made (the fake 1993 PC; the boot screen) |
| r/iosgaming, r/AndroidGaming | only once the apps are live, one post each, following their promotion rules |
| r/retrogaming | only something genuinely of interest, and only if self-promotion is allowed |

**Never** ask for upvotes, post from other accounts to boost a post, or name other
games to borrow their audience (README, "Rules").

## 9. Linked from

`ACCOUNTS` in `site/src/social.ts` (the website footer's Follow links, the press
kit and `sameAs`, once `live: true`).
