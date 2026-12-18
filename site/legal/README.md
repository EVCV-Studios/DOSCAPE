# Legal pages (drafts)

These are DOSCAPE's legal pages. They were adapted from TardiGeddon's finished
legal pages (same company, same structure, tone and numbering) and rewritten
so that every claim matches what DOSCAPE actually does. They describe:

- a text escape-room game with **no adverts, no tracking and no analytics or
  crash reporting in the game** (checked: the only network calls in `src/` are
  `src/locknet/api.ts` and `src/billing/verify.ts`); visit counts for the
  website only via Cloudflare Web Analytics (cookie-free)
- **everything playable without an account.** Progress, settings, notes,
  receipts and bought hint tokens live in the device's storage (`localStorage`
  in the browser; Capacitor Preferences plus `localStorage` in the apps)
- **LOCKNET, the optional online service** (`docs/LOCKNET.md`, `server/`):
  handle plus password with **no email and no password reset**; cloud save;
  weekly challenge with a public top-50 leaderboard (handle shown); purchase
  verification. Cloudflare Worker plus D1
- **Purchases** (`docs/BILLING.md`, `src/catalog.ts`): App Store and Google
  Play in the apps, Stripe Checkout on the web, nothing sold inside the Steam
  and itch.io builds. One-off disks, packs, Box Set, cosmetics, Supporter pack;
  consumable hint tokens (`hints_10`, `hints_50`); LOCKNET monthly and yearly
  subscriptions

The website will render them at `/legal/<slug>`. **They are drafts.** Fill in
the placeholders below and have a solicitor review them before launch.

## Domain

The domain is **playdoscape.com** (the plain .com was taken). Every address uses it:
`support@playdoscape.com`, `legal@playdoscape.com`, `privacy@playdoscape.com`,
`https://playdoscape.com`, and `https://playdoscape.com/legal/<slug>`. If the domain
ever changes, search and replace it in this folder. The game's own
address in the browser is not given (no `/play` path assumed). The LOCKNET
address is not written anywhere (it is a placeholder in `docs/LOCKNET.md`).

## Pages

| File | Based on TardiGeddon page | Notes |
|---|---|---|
| `terms-of-service.md` | `terms-of-service.md` | Rewritten around LOCKNET, the purchase types, hint tokens (consumable), subscriptions per platform, UK 14-day cancellation. No coins, gifts, creators, giveaway or roadmap sections |
| `privacy-policy.md` | `privacy-policy.md` | Rewritten from the LOCKNET privacy table (`docs/LOCKNET.md`, `server/migrations/`). No analytics, email, Better Auth, Neon, Fly.io, Turnstile, 20i, Utobo or Sociamonials |
| `cookie-policy.md` | `cookie-policy.md` | No cookies at all. Storage table lists the 8 keys the game really writes |
| `childrens-privacy.md` | `childrens-privacy.md` | 13+ accounts (self-declared in the Terms; the game has no age screen). No Play Age Signals or Declared Age Range (not in the code) |
| `delete-account.md` | `delete-account.md` | In-game path User, LOCKNET, Delete account. Honest about no email and no reset |
| `accessibility-statement.md` | `accessibility-statement.md` | Describes DOSCAPE's real settings; lists the limits found (see decisions) |
| `ai-policy.md` | `ai-policy.md` | Same stance. Chapter text and artwork authorship need the owner's confirmation |
| `copyright-policy.md` | `copyright-policy.md` | The only public user content is a LOCKNET handle |
| `third-party-licences.md` | `third-party-licences.md` | VGA 8x16 screen font (CC BY-SA 4.0), Capacitor, Play Billing, AndroidX, React, marked. LOCKNET has no third-party runtime packages |
| `legal-notice.md` | `legal-notice.md` | Hosting is Cloudflare only (plus Stripe, Apple, Google for payment) |

Not carried over, on purpose: `community-guidelines.md` (no chat, no
user-generated content except the public LOCKNET handle, which the Terms
cover in 3.1.2, 4.1 and 7) and `launch-giveaway-rules.md` (no giveaway).

## Needs solicitor review before launch

- **Terms of Service**, **Privacy Policy**, **Cookie & Storage Policy**,
  **Children's Privacy Policy** (highest priority; the same advice as for
  TardiGeddon). Remove them from the "under review" list in the site code only
  after the review.
- Also worth a look: Delete Your Account (the lost-password position) and the
  subscription wording in Terms 5.2 and 5.5.

## Owner decisions still open

1. **Web order page must collect the UK 14-day cancellation consent.** Terms
   5.2.2 says the website asks the buyer to confirm they want the digital
   content at once and lose the right to cancel. **The code does not do this
   yet** (`src/ui/storePages.ts` `orderPage` has no such step, and
   `server/src/stripe.ts` creates the Checkout Session with no
   `consent_collection` or custom text). Add the step (and record it) before
   selling on the web, or take 5.2.2 out. Same for the 18+/parent confirmation
   mentioned in Children's Privacy 1.2.3 (TardiGeddon has one; DOSCAPE
   does not).
2. **How a web subscriber cancels.** The game has no cancel button and the
   server creates no Stripe customer-portal link (`docs/BILLING.md` lists the
   portal as a to-do). Terms 5.5.4 has a placeholder. Choose the portal, or
   an email to support.
3. **UK subscription rules.** The Digital Markets, Competition and Consumers
   Act 2024 introduces subscription-contract rules (pre-contract information,
   reminder notices, easy exit). Ask the solicitor whether the web
   subscription and the 14-day wording in 5.2 need changing (Terms 5.5.8).
4. **Lost password.** There is no reset and no email. A user who loses the
   password cannot delete the account (Delete page 1.1), and a purchase
   attached to the old account cannot be attached to a new one (`receipt_claimed`
   in `docs/LOCKNET.md`) while the old account exists. Decide the support
   process (and whether to build an admin delete), or an optional recovery
   code (`docs/LOCKNET.md` open decisions). It also decides how Privacy 6.1.1
   verifies access and erasure requests about an account.
5. **Retention.** (a) Inactive accounts are never deleted by the server
   (`docs/LOCKNET.md`); Privacy 5.1.2 says "until you delete it". Pick a rule
   (for example 24 months without a login) and add it to `cleanup()` in
   `server/src/app.ts`, then update the page. (b) Purchase records and refund
   markers are kept with no end date; the database holds no prices, so the
   six-year tax rule is met by Stripe, Apple and Google statements. Pick a
   period for Privacy 5.1.6 and Delete 2.1.1. (c) Support emails are promised
   for up to 24 months (Privacy 5.1.8): delete older ones from the inbox.
6. **Backups.** Confirm the D1 "Time Travel" backup period (Cloudflare's
   figure is 30 days when this was written) and the D1 location (Privacy
   4.2.1, Legal Notice 2.0.2, Delete 2.0.5).
7. **Minimum age for LOCKNET accounts** is written as 13+ (copied from
   TardiGeddon). The code has no age check at sign-up. Confirm, and confirm the
   age rating chosen in the app stores matches.
8. **30 days' notice** before closing LOCKNET or a product (Terms 2.1.2,
   5.9.3), and what happens to items already bought. **Liability cap** (9.1.3):
   the greater of £100 and the last 12 months' spend, copied from TardiGeddon.
   **Refund stance** (5.3.3).
9. **Stripe receipts.** Terms 5.1.3 assumes Stripe emails a receipt. The server
   passes no email to Stripe, so check Stripe, Settings, Emails, successful
   payments. Confirm Stripe's legal entity (Legal Notice 2.0.3). EVCV Limited
   is the seller on the web (ordinary Checkout, not Managed Payments); UK
   prices include VAT (`docs/BILLING.md`). Check VAT on sales outside the UK.
10. **No trademark names.** Decided December 2026: the game, the site and the
    store listings use no real brand names. The shop items once called IBM BLUE,
    MODEL M and PENTIUM are now MAINFRAME BLUE, SPRING KEYS and 1995 PC, with
    the product ids theme_mainframe, clicks_spring and boot_1995 (renamed
    before anything was submitted, so no old ids exist in any store).
11. **Hint-token roaming.** Bought tokens are on the device only and are lost if
    the data is erased or the device is replaced (`docs/LOCKNET.md` open
    decisions). Terms 5.4.3 and the Cookie page say so plainly. Consider adding
    `POST /v1/tokens/spend` so the account holds the tokens, then relax the text.
12. **Steam and itch.io.** Terms 5.1.6 and 5.5.3 say those builds sell nothing
    in the game and no membership. `docs/BILLING.md` still lists membership on
    Steam as undecided; update the Terms if that changes.
13. **Accessibility.** The browser build sets `user-scalable=no`
    (`index.html`), so pinch-to-zoom is off on phones, which fails WCAG 1.4.4.
    There is no high-contrast mode or text-size setting. The statement says so;
    consider fixing and updating it.
14. **AI policy.** Confirm whether the chapter text, puzzles and hints and the
    logo or other artwork were AI-assisted (`ai-policy.md` 1.0.2, 1.2.2, 1.2.3).
    Store pages also ask about AI-generated content.
15. **Documentation check.** `docs/LOCKNET.md` says rate-limit counters last
    "about an hour"; the daily clean-up (`server/src/app.ts`) deletes them
    once their window is over, so up to about a day. The pages say that. Also:
    the iOS plugin turns the LOCKNET account id into a `UUID` for Apple
    (`StoreBillingPlugin.swift`), but the id is 32 hex characters with no
    dashes, so Apple may never receive it. The Privacy page says "may give".
16. **Store forms.** Complete the Google Play Data safety form and the Apple
    privacy details to match the Privacy Policy. Google Play also wants a web
    page for account deletion: use `/legal/delete-account`.
17. **Effective Date and Last Modified** are left as placeholders (the game has
    not launched). Document Version is `v0.1 (draft)` on every page: update it
    when the pages go live.
18. **Website storage and analytics.** Done for storage: the website's own
    pages store only `doscape.site.display` (Options in the menu bar) and
    `doscape.site.gems` (the hidden extras found), both in the Cookie table. Cloudflare Web Analytics, once switched on
    (docs/DEPLOY.md §6), adds its beacon to every page Pages serves, the game at
    /play/ included: check Privacy 2.5.1 says so.
19. **Email routing.** The pages assume support@, legal@ and privacy@playdoscape.com
    forward to the owner (Cloudflare Email Routing, as for TardiGeddon).
    Confirm (Privacy 2.6.1).

## Placeholders (square brackets)

Find everything still to do with: `grep -n "\[" site/legal/*.md`

Every page has `[Effective Date]` and `[Last Modified Date]` in its header. The
others:

| Page | Placeholder |
|---|---|
| `terms-of-service.md` 3.1.3 | lost-password process (decision 4) |
| | 5.1.3 Stripe receipt (9) |
| | 5.2.2 web cancellation consent not in the code (1) |
| | 5.3.3 refund stance (8) |
| | 5.5.4 how a web subscription is cancelled (2) |
| | 5.5.8 subscription rules (3) |
| | 5.6.3 lost web purchase process (4) |
| | 5.9.3 notice period (8) |
| | 6.0.3 trademark check (10) |
| | 9.1.3 liability cap (8) |
| `privacy-policy.md` 2.5.1 | analytics scope (18) |
| | 2.6.1 email service (19) |
| | 4.2.1 D1 location (6) |
| | 5.1.2 backup period (6) and inactive-account rule (5) |
| | 5.1.6 purchase-record retention (5) |
| | 6.1.1 how account requests are verified (4) |
| | 11.0.1 store privacy forms (16) |
| `childrens-privacy.md` 1.2.3 | web order page lacks the 18+/parent confirmation (1) |
| `delete-account.md` 1.1.1 | lost-password deletion (4) |
| | 2.0.5 backup period (6) |
| | 2.1.1 purchase-record retention (5) |
| | 3.0.1 manual deletion of scores or save (4) |
| `accessibility-statement.md` 4.0.1 | puzzle bypass; pinch-zoom (13); website audit |
| `ai-policy.md` 1.0.2, 1.2.2, 1.2.3 | authorship and artwork (14) |
| `copyright-policy.md` 1.0.1 | `[Copyright Year]` (TardiGeddon used 2026) |
| `legal-notice.md` 2.0.2, 2.0.3 | D1 location (6); Stripe legal entity (9) |

## What was checked against the code

The claims on the pages come from `docs/LOCKNET.md`, `docs/BILLING.md`,
`src/catalog.ts` and `src/store.ts`, `src/storage.ts`, `src/profile.ts`,
`src/main.ts` (storage keys, Erase all data), `src/locknet/*`, `src/billing/*`,
`src/ui/locknetPages.ts` and `src/ui/storePages.ts` (what the menus say),
`server/migrations/*.sql` (exactly what is stored), `server/src/accounts.ts`
(account deletion), `server/src/app.ts` (daily clean-up), `server/src/ratelimit.ts`
(hashed counters), `server/src/stripe.ts` (what is sent to and read from Stripe),
`android/app/src/main/AndroidManifest.xml` (INTERNET and BILLING only) and
`package.json` plus `node_modules/*/package.json` (licences). Re-read the pages
against those files whenever the code changes. Keep the code and the pages
matching: for example, the server must keep storing no email or IP address, and
Erase all data must keep leaving the purchase receipts.
