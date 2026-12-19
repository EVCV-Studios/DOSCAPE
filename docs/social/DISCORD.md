# Discord

The plan for DOSCAPE's Discord: the account, the server, the **spoiler
policy**, and every piece of text to paste in. Shared names, bios and rules are in
[README.md](README.md).

**Live since 19 December 2026:** the server exists (owner account `playdoscape`),
built from the TardiGeddon community template and adapted to this plan.
Sections 3 to 10 are done, Onboarding included, and playdoscape.com/discord
points at the permanent invite. One change from the template: only the
Content Creator role can post in #creator-videos. Still to do: turn on two-step
sign-in for the owner account, then "Require 2FA for moderator actions"; add a
server icon and banner.

Work through it top to bottom. Each step says where the setting is in Discord, but
Discord moves things around; if a menu has changed, search the setting's name in
Discord's help centre.

For a game made of puzzles, the Discord's main job is **help without spoilers**:
it's where stuck players go instead of searching the web (the game's rule is
that every puzzle is solved inside the game), so it has to be safe to read.
That is section 7.

## 1. The account (developer@playdoscape.com)

This account will **own** the server, so look after it like a bank login. (Make
sure `developer@playdoscape.com` exists first: README, "Sign-up rules".)

1. **Verify the email** (Discord sends a link).
2. **Two-step sign-in:** User Settings, My Account, Enable Authenticator App. Use
   an authenticator app (or a password manager's), not SMS alone. Download the
   **backup codes** and keep them offline.
3. **Profile** (User Settings, Profiles):
   - Username: `doscape` (Discord usernames are lower case; if taken, `playdoscape`).
   - Display name: `DOSCAPE Dev`
   - Avatar: `art/social/avatar-800.png`
   - Banner: needs Nitro; without it, pick banner colour `#0a120c` (the game's screen).
   - Bio (190 characters at most):
     ```
     Official DOSCAPE dev team. A retro text escape room on a 1993 PC.
     playdoscape.com/play
     support@playdoscape.com
     We never DM first asking for passwords, codes or payments.
     ```
     (169)
   - Status: `C:\>DOSCAPE`
4. **Privacy** (User Settings, Content & Social, and Data & Privacy):
   - Sensitive content filters: DMs from friends **Blur**, DMs from others **Block**.
   - Spam filters: **Filter all spam**.
   - DM permissions (All servers): **Direct Messages off**. Players reach us in
     `#help-general` or at support@playdoscape.com, never by DM; scammers DM server
     owners constantly.
   - Friend requests: **Everyone, Friends of friends and Server members all off.**
     Send requests *from* this account when needed.
   - Age confirmation isn't needed; unconfirmed accounts get stricter filters, which
     suits us. Confirm only if a setting you need is locked.
5. **A second admin.** Make your personal Discord account an Admin (section 5), with
   two-step sign-in on that too. Never transfer ownership to anyone else.

## 2. Create the server

1. In the left bar, **+**, Create My Own, For a club or community.
2. Name: `DOSCAPE`. Icon: `art/social/discord-server-icon-512.png`.
3. Delete the default channels; you'll make your own in section 6.

## 3. Safety settings (before anyone joins)

Server Settings, **Safety Setup**:

- **Verification level: Medium** (account older than 5 minutes and a verified
  email). Raise to High if raids happen.
- **Require 2FA for moderator actions:** on.
- **Restrict member prune to admins:** on.
- **Sensitive content filters:** filter messages from **all members**.
- **Activity Alerts:** on, Safety Notifications Channel `#mod-log` (make the channels
  first, then come back).
- If Safety Setup or AutoMod shows extra raid, CAPTCHA or DM-spam options, turn
  them on.

Server Settings, **AutoMod**:

| Rule | Setting |
|---|---|
| Block mention spam | On, 5 mentions, block and time out for 10 minutes |
| Block suspected spam content | On |
| Block commonly flagged words | All three lists on (profanity, insults and slurs, sexual content) |
| Custom: scams | Block, alert in `#mod-log`: `free nitro`, `nitro gift`, `steam gift`, `steamcommunity.gift`, `discord.gift`, `@everyone free`, `airdrop`, `onlyfans` |
| Custom: invites | Block `discord.gg/*` and `discord.com/invite/*` (exempt the Dev Team and Moderator roles) |
| Custom: spoiler alert | **Alert only** (don't block), to `#mod-log`, in every channel *except* the `#disk-N-help` forums: `the answer is`, `the code is`, `the solution`, `walkthrough`, `solution:`. A moderator then checks it isn't a puzzle given away outside a spoiler channel |
| Block words in member profiles | On, with the flagged-word lists |

## 4. Community features

Server Settings, **Enable Community**. When it asks:

- Rules channel: `#rules`. Updates channel: `#mod-log`.
- Default notifications: **only @mentions** (otherwise every message pings every member).
- Remove moderation permissions from @everyone: yes.

Then:

- **Server Settings, Overview:** banner `art/social/discord-banner-960x540.png`
  (needs Boost level 2; skip until then).
- **Rules Screening** (sometimes under Onboarding, Safety Check): new members accept
  the rules in section 8 before they can talk.
- **Server Tag / Discovery:** Discovery needs the server to be a few weeks old with
  enough members; Discord shows a checklist when it's close. Description in
  section 10.

## 5. Roles

Server Settings, Roles. Order matters: higher roles override lower ones. Colours
are the game's own phosphors.

| Role | Colour | Who | Permissions |
|---|---|---|---|
| **Dev Team** | `#b9ffc4` (bright green) | You (and the second admin account) | Administrator. Display separately |
| **Moderator** | `#e0a020` (amber) | Trusted volunteers, later | Manage Messages, Timeout Members, Kick, Ban, View Audit Log, Manage Threads. Display separately |
| **Tester** | `#4fdc6c` | People testing builds | Sees `#testing` |
| **Content Creator** | `#a46be0` | Video makers and streamers | Can post in `#creator-videos`. Display separately |
| **Played Disk 1**, **Played Disk 2** (one per disk, added as disks ship) | none | Picked by members in onboarding | Sees that disk's help forum (section 6). This is the spoiler policy's door: you only see the disks you say you've played |
| **Ping: News**, **Ping: Daily disk** | none | Picked in onboarding | None; these are what announcements @mention |

Give `@everyone` only: View Channels, Send Messages, Send Messages in Threads, Embed
Links, Attach Files, Add Reactions, Use External Emoji, Read Message History. Turn
**off** "Mention @everyone, @here and all roles" and "Create Invite" for @everyone.

## 6. Channels

Create these (Create Channel, choose the type). Set each **topic** to the text after
the dash.

**START HERE**
- `#welcome` (text, read-only): Welcome to the official DOSCAPE server. Start here.
- `#rules` (text, read-only): The rules. Breaking them gets a timeout or a ban.
- `#announcements` (announcement, read-only): News, new disks and updates from the dev team.
- `#faq` (text, read-only): Answers to the questions everyone asks.

**COMMUNITY**
- `#general`: Chat about DOSCAPE. No puzzle answers here (see #rules).
- `#screenshots`: Your screen, your rooms. Pictures of a room are fine; a solved keypad is not. Slowmode 10 s.
- `#retro-pc`: Old computers, floppies, bulletin boards and the sound a modem made.
- `#daily-disk`: The daily puzzle: chat and scores. Spoiler-tag anything that helps. (Mention @Ping: Daily disk for reminders.)
- `#fan-art`: Draw the cursor. Original art only; say if it's AI-made.
- `#creator-videos` (Content Creator role can post, everyone reads): Videos and streams of DOSCAPE by the community. Spoilers in a thumbnail or title are removed.

**HELP & FEEDBACK** (all three are **Forum** channels; set "Require tags")
- `#help-general`: Not a puzzle? Saves, purchases, accounts, the app. Tags: `Saves`, `Purchases`, `LOCKNET account`, `Phone`, `Browser`, `Solved`.
- `#bug-reports`: One post per bug. Use the template. Tags: `Browser`, `Phone`, `Fixed`, `Can't reproduce`.
- `#suggestions`: One post per idea. Tags: `Chapter idea`, `Feature`, `Look and feel`, `Planned`, `Done`.

**PUZZLE HELP: SPOILERS** (one **Forum** channel per disk, "Require tags", each visible only to its `Played Disk N` role, section 7)
- `#disk-1-help`, `#disk-2-help` (and `#disk-3-help`... as disks ship): Stuck? Ask here. Read the pinned guidelines first. Title posts by chapter number only.

**STAFF** (Dev Team and Moderator only)
- `#mod-chat`, `#mod-log`, `#testing` (Tester role can see `#testing`)

Make `#welcome`, `#rules`, `#announcements` and `#faq` read-only: channel, Edit,
Permissions, @everyone, Send Messages off, Create Threads off, Add Reactions on.

## 7. Spoilers: the policy

The rule underneath everything: **nobody gets a puzzle given away by accident.**
Someone who wants the answer can have it; someone who doesn't can't stumble on it.

1. **Spoilers live only in the Puzzle Help forums.** Everywhere else (public
   channels, social media, videos), answers, codes, solutions and "the trick is"
   are not allowed, spoiler-tagged or not. Mods delete them and point to the
   forum.
2. **One help forum per disk, hidden until you say you've played it.** Onboarding
   asks which disks you've played and gives the `Played Disk N` role; you only see
   forums for those disks. (A newcomer browsing the server sees none of it.)
3. **Titles never spoil.** A post is titled by **chapter number and room**, e.g.
   `Ch 7: the yard`, never by the puzzle (`how do I open the keypad`) or its answer.
   (Discord can't spoiler-tag a post title, so the rule is on us.)
4. **Everything useful is spoiler-tagged:** wrap text in `||double bars||` (or use
   `/spoiler`), and tick **Mark as spoiler** on pictures. A screenshot of a solved
   puzzle is a spoiler.
5. **A hint ladder, not a walkthrough.** Tag every post with what you want:
   `Nudge only` (point me in a direction), `A bigger hint`, or `Just tell me`. The
   person helping answers at *that* level, starting with a question ("Have you
   looked closely at everything on the desk?"). Please don't jump ahead of what was
   asked.
6. **Mark it `Solved`** when you're through, so the next person can find it.
7. **Staff don't leak, either.** The dev team gives nudges and, if you ask, full
   answers *only inside these forums, spoiler-tagged*, and never posts anything from
   unreleased chapters, the cheat-trainer's codes or the hidden desktop's secrets,
   even in a spoiler tag. (If you ask about those: "that one's for you to find".)
8. **The daily puzzle** has the same rule in `#daily-disk`: spoiler-tag any help
   until the day is over.

Forum post guidelines to paste in (each `#disk-N-help` channel, Edit, Post Guidelines):

> Stuck? You're in the right place. Everything here can contain spoilers for this disk, so only read posts for chapters you've already finished or given up on.
>
> **Title:** chapter number and room only (e.g. `Ch 7: the yard`). Never name the puzzle or its answer.
> **Tag:** `Nudge only`, `A bigger hint` or `Just tell me`: helpers answer at that level.
> **Tell us:** what you've tried, and what the game said.
> **Wrap anything that helps in spoiler bars:** `||like this||`, and mark screenshots as spoilers.
>
> Helping? Start small, ask a question first, and don't go past the tag. Mark the post `Solved` when you're through.

Plus a general line in `#faq` and `#welcome` pointing at this (section 9).

## 8. Text to paste

### `#rules` (also paste the numbered rules into Rules Screening)

> # Rules
>
> 1. **Be kind.** No harassment, hate, bullying or personal attacks.
> 2. **Keep it clean.** No sexual, violent, gory or shocking content, and nothing illegal. Keep names, avatars and statuses friendly too.
> 3. **No spoilers outside the help forums.** No puzzle answers, codes or solutions in any other channel, even spoiler-tagged. In the `#disk-N-help` forums, spoiler-tag everything (`||like this||`) and title posts by chapter number only. Never post codes for the cheat trainer or anything from unreleased chapters.
> 4. **No spam or ads.** No self-promotion, server invites or DM advertising. Videos go in `#creator-videos`.
> 5. **Stay safe.** Never share your real name, address, school, phone number, passwords or account codes, and never ask anyone else for theirs.
> 6. **No cheating talk or piracy.** No modified clients, exploits, shared purchase codes or cracked copies. Found a bug that gives an unfair advantage or unlocks paid content? Email support@playdoscape.com instead of posting it.
> 7. **The dev team will never DM you first** asking for passwords, codes or payments. Anyone who does is a scammer: report them.
> 8. **English, please,** so the mods can read everything.
> 9. **Follow the mods** and Discord's Terms of Service and Community Guidelines. **You must be 13 or older** to use Discord.
>
> The game's terms: https://playdoscape.com/legal/terms-of-service
>
> Problem with someone? Right-click their message, Apps, Report, or message a @Moderator. Worried about your safety or someone else's? Tell a trusted adult.

### `#welcome`

> # Welcome to DOSCAPE
>
> **DOSCAPE** is a retro text escape room on a 1993 PC. Type your way out.
>
> Play free in your browser, no download: https://playdoscape.com/play
> Website: https://playdoscape.com
>
> **Get started**
> Read `#rules`.
> Pick the disks you've played and the pings you want in **Channels & Roles** (top of the channel list). That's what opens the puzzle help for each disk.
> Stuck on a puzzle? Open your disk's help forum. Spoilers live there, behind spoiler bars, and nowhere else.
> Found a bug? `#bug-reports`. Got an idea? `#suggestions`.
>
> This server is for people aged 13+. The game itself has no chat.
> Abort, Retry, Escape?

### `#faq`

> # FAQ
>
> **Is it free?** Disk 1, ten chapters, is free. Further disks are one-off purchases; there are no ads and no timers. https://playdoscape.com/disks
>
> **Where can I play?** In a web browser now: https://playdoscape.com/play. Android and iPhone apps are on the way.
>
> **How do I save, and move my game to another device?** See Help: https://playdoscape.com/support (a free LOCKNET account moves your saves between your phone and the web).
>
> **I'm stuck!** Use the in-game hints first (they nudge before they tell). Still stuck? Open your disk's help forum (pick the disk in Channels & Roles). Everything there is spoiler-tagged. Please don't ask in `#general`.
>
> **Why won't anyone just post the answer?** In the help forums, they will, if you tag the post `Just tell me`. Outside them, we keep it spoiler-free so nobody has a puzzle ruined.
>
> **I found a bug.** Post it in `#bug-reports` with the template, or email support@playdoscape.com.
>
> **Something went wrong with a purchase.** Email support@playdoscape.com, not Discord: never post order numbers or account details here.
>
> **Can I make videos of the game?** Please do. Ask a @Dev Team member for the Content Creator role. Keep spoilers out of titles and thumbnails. Press kit: https://playdoscape.com/press

### `#bug-reports` post guidelines (forum channel, Edit, Post Guidelines)

> One bug per post. Search first; if it's already there, add a thumbs-up and any extra details.
>
> **Title:** what goes wrong, in a few words (don't name a puzzle's answer)
> **Device and browser:** e.g. Android phone with Chrome, a laptop with Firefox, iPhone with Safari
> **Chapter and room:** e.g. Ch 12, the pump room
> **What happened:**
> **What you expected:**
> **Steps to make it happen again:**
> **Screenshot:** really helps (spoiler-mark it if it shows a puzzle)
>
> Never post your email, password, save code or order details here.

### `#suggestions` post guidelines

> One idea per post, and check it isn't already here (thumbs-up it if it is). Tell us what you'd like and why it would make the game better. Please don't post puzzle ideas you want us to use as finished puzzles with answers: describe the idea and the feeling.

### First `#announcements` post

> @everyone **The DOSCAPE Discord is open.**
>
> This is the place for help without spoilers, bug reports, and telling us what to build next. The dev team reads everything.
>
> Play free: https://playdoscape.com/play
>
> Tell your friends: https://playdoscape.com/discord

(This is the only time to use @everyone; afterwards mention `@Ping: News`.)

## 9. Onboarding

Server Settings, **Onboarding** (needs Community on):

- **Default channels:** `#welcome`, `#rules`, `#announcements`, `#general`, `#screenshots`, `#help-general`.
- **Questions:**
  1. *Which disks have you played?* (multiple choice, optional) maps to
     `Played Disk 1`, `Played Disk 2`... Add the text: "This opens the puzzle help
     for that disk. Spoilers are inside: only pick disks you've finished or given up
     on."
  2. *What do you want to hear about?* (multiple choice) maps to News and updates
     (Ping: News), Daily disk reminders (Ping: Daily disk).
- **Server Guide, welcome message:** "Welcome to the DOSCAPE community. Read the
  rules, pick your disks, and mind the spoiler bars."
- **New member to-dos:** "Read the rules" (`#rules`); "Pick your disks" (Channels & Roles); "Say hi" (`#general`).
- **Resource pages:** FAQ (`#faq`); Report a bug (`#bug-reports`).

## 10. The invite link

1. Right-click `#welcome`, Invite People, Edit invite link: Expire after **Never**,
   Max uses **No limit**. Copy it.
2. It goes behind **playdoscape.com/discord**, a redirect on our own site
   (`site/public/_redirects`), so the link we print everywhere never changes: replace
   the `/support` placeholder on the `/discord` line with the invite, then set
   Discord `live: true` in `site/src/social.ts` (docs/WEBSITE.md, "Social"). A
   test fails if you do it the other way round.
3. Discovery / server description (Server Settings, Discovery, later):
   > The official community for DOSCAPE, a retro text escape room on a 1993 PC. Spoiler-safe puzzle help for every disk, bug reports and chat with the devs.

   Tags: `gaming`, `indie games`, `puzzle`, `text adventure`, `retro`.

A vanity link needs Boost level 3; the `/discord` redirect does the same job free.

**Where to share it:** the YouTube channel links, the website footer and press kit,
the other socials as they go live. **Not** inside the game or the apps (Discord is
13+; the game has no chat).

## 11. Bots

None to start with. AutoMod, Onboarding, Rules Screening, the Audit Log and forum
tags cover what bots used to do, and every bot is another account with power over
the server. If you want one later, add a single well-known moderation or logging
bot with only the permissions it asks for, never Administrator.

## 12. Running it

- **Every update or new disk:** a short post in `#announcements` (what's new, a
  screenshot of a room, the play link), mention `@Ping: News`. When a disk ships,
  add its `#disk-N-help` forum and `Played Disk N` role first (copy an existing one,
  including the permissions and guidelines) and add it to the onboarding question.
- **Daily disk:** post a reminder in `#daily-disk` mentioning `@Ping: Daily disk`
  (by hand, or with a bot later).
- **Bug reports:** tag them `Fixed` and reply when a fix ships.
- **Spoiler checks:** look at `#mod-log` alerts daily in the first weeks; delete a
  leak and reply in the channel ("moved to the help forum, spoilers go there")
  and move on, without shaming anyone.
- Once a few regulars appear, invite one or two as Moderators (two-step sign-in on).
