# Bluesky: @playdoscape.com

Shared names, bios and rules are in [README.md](README.md); pictures are in
`art/social/`. Bluesky is where many indie developers and games press moved
from X, so it suits dev diaries and #screenshotsaturday posts.

**Live since 19 December 2026:** @playdoscape.com (domain handle verified),
with the avatar, banner and description below. Chat is closed to everyone.

## 1. The account

1. bsky.app, **Sign up** with `developer@playdoscape.com` (README, "Sign-up rules").
   Take any temporary handle it offers (`something.bsky.social`) for the moment.
2. **Settings, Privacy and security, Two-factor authentication:** on (email code), and
   save an **app password** for any scheduling tool later, never the main one.
3. **Handle: `@playdoscape.com`.** Settings, Account, Handle, "I have my own
   domain", `playdoscape.com`, DNS panel. Bluesky shows a value `did=did:plc:...`; add
   it at whoever hosts the domain's DNS (Cloudflare, if the domain is there:
   playdoscape.com, DNS, Records) as a **TXT** record named **`_atproto`**, then
   **Verify DNS Record**. Only the owner of the domain can claim this handle, so it
   proves the account is ours (no "check availability" needed: it's our domain).
   **Don't delete that DNS record**, or the handle breaks.
4. The site's `ACCOUNTS` entry for Bluesky already points at
   `https://bsky.app/profile/playdoscape.com`: nothing to change when it's live except
   `live: true` (docs/WEBSITE.md, "Social").

## 2. Profile

- **Avatar:** `art/social/avatar-800.png`
- **Banner:** `art/social/bluesky-banner-3000x1000.png` (3000×1000; the bottom-left corner is covered by the avatar)
- **Display name** (64 at most): DOSCAPE
- **Description** (256 at most):
  ```
  A retro text escape room on a 1993 PC. Type your way out.
  Disk 1 is free. No ads, no timers. Plays in your browser.

  Play: playdoscape.com/play
  By EVCV Studios, UK.
  ```
  (164)
- **Pinned post:** a real screenshot of the first room and: "Abort, Retry, Escape?
  Disk 1 is free: playdoscape.com/play". Alt text describes the screen in words.

## 3. Settings

- **Moderation:** filters for adult content, violence and spam on.
- **Privacy and security, Allow new messages from:** No one (support goes to
  support@playdoscape.com).
- **Moderation, Mute words:** `free nitro`, `giveaway`, `airdrop`, `onlyfans`.

## 4. Posting

- 300 characters per post; videos up to 3 minutes, from the same recordings as
  TikTok and Shorts. **Always write alt text** (a screen of text is exactly what
  alt text is for: transcribe the room description, never a solution).
- Hashtags work as search: two or three of `#indiedev #gamedev #indiegame
  #textadventure #interactivefiction #screenshotsaturday` (Saturdays), plus
  `#DOSCAPE`.
- Bluesky rewards conversation more than reach: reply, repost other indie
  developers and text-adventure fans, and post short dev-diary threads (how the
  fake 1993 PC was put together, with a screenshot).
- Remember the rule: no puzzle answers in any post, reply or alt text.
