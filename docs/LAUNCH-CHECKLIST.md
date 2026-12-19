# Launch checklist

Status as of 19 December 2026. Ticks mean done and checked.

**Launch: Monday 1 February 2027, 09:00 UK** on iPhone, Android and the web (`VITE_DAILY_EPOCH=2027-02-01`; never change it after launch).

## The guides

| Track | Guide |
|---|---|
| App Store and Google Play: every form, with answers | [STORE-SUBMISSION.md](STORE-SUBMISSION.md) |
| Stripe for the web shop, LOCKNET deploy, test cards, going live | [STRIPE-SETUP.md](STRIPE-SETUP.md) |
| Social accounts: handles, bios, per-platform set-up, art in `art/social/` | [social/README.md](social/README.md) |
| Social links on the website (flip `live` in `site/src/social.ts`) | [WEBSITE.md](WEBSITE.md), "Social" |
| Launch plan, dated posts, Reddit drafts, press emails and targets, indie storefronts | `docs/marketing/` on the owner's computer only: git-ignored so it stays off the public repo |

## Owner decisions still open
- [ ] Web tax mode: Stripe Managed Payments (Stripe is the seller) or Stripe Tax (EVCV registers and files). Set `STRIPE_TAX_MODE`; the live Worker refuses to sell until it is set.
- [ ] Terms of Service: fill 5.2.2 (the checkout "deliver now" wording) and 5.5.4 (cancel a web membership before deleting an account), name Stripe as processor (or seller under Managed Payments). Solicitor check; the page still shows the draft banner.
- [ ] Mailing-list tool and sender address (templates in PRESS.md assume double opt-in).
- [ ] Review-key/code budget for press and creators.
- [ ] A one-line statement on AI use (asked by Steam, IFDB and press).
- [x] Play account type: organisation ("EVCV Studios, Organisation account"). Still check the Dashboard for the 12-tester, 14-day closed test item.

## Store setup

### App Store Connect
- [x] Paid Apps Agreement, bank and tax: active
- [ ] "Model Reporting Rules for Digital Platforms": shows Missing Info (Business > Agreements)
- [x] Version 1.0.0 record: promotional text, description, keywords, URLs, copyright, manual release
- [x] App Information: subtitle, categories (Games: Puzzle, Adventure; Entertainment), privacy policy URL
- [x] TestFlight internal group "EVCV Team"; builds 20-30 ready to test
- [ ] A 1.0.0 build (every build so far says 0.4.0; the next CI build after this branch merges will be 1.0.0)
- [x] Screenshots: iPhone 6.3" (1206x2622, the size this App Store Connect asks for) and iPad 13", five each (files in art/store/screens)
- [x] In-app purchases: the 15 on-sale products, with prices (UK base), all countries and English (U.K.) names
- [x] Review screenshots and notes for all 15 purchases and both subscriptions (19 Dec)
- [x] In-game links to the privacy policy and terms (PR 43, merged 19 Dec; Android 84, iOS 34): LOCKNET pages, both plans, the order form and ABOUT
- [ ] Coming-soon products (disk03-05, pack02) are not created yet; add them when they go on sale
- [x] LOCKNET subscription group: Yearly £14.99 (level 1), Monthly £1.99 (level 2), group name "LOCKNET Membership"
- [x] `PrivacyInfo.xcprivacy` declares the same data types as the App Privacy answers
- [x] Age rating (4+), content rights, pricing (free) and availability (175 countries): saved
- [x] App Privacy: published 19 Dec
- [ ] App Review notes with the codes reviewers need (kept out of the repo)
- [ ] Submit 1.0.0 with the in-app purchases attached (the first purchases must go with an app version)

### Play Console
- [x] Store listing text, icon and feature graphic (saved as draft)
- [x] Phone, 7" and 10" screenshots (five each, saved as draft)
- [x] App content: privacy policy, app access, ads, target audience, data safety, advertising ID, government apps, financial features, health (saved as draft)
- [x] App content: content rating (19 Dec: PEGI 3 / ESRB Everyone / 3+; Brazil 14+ for in-app purchases) and trader status with the terms link (owner saved)
- [x] Store settings: category Puzzle and tags (Adventure, Escape the room, Puzzle; Play has no "Retro" tag)
- [ ] Store settings: contact details (email and website): the dialog only offers "Save and publish", left for the owner
- [x] In-app products (15) and the LOCKNET subscriptions (one active base plan each): already in the console
- [ ] Closed test with 12 testers for 14 days (needed before production on a new personal account; check whether it applies to the organisation account)
- [ ] Production release

## Before launch (blockers)
- [ ] Turn on purchase checking for phone builds: CI sets no VITE_LOCKNET_URL, so native purchases are granted without a server check. Add the URL and the entitlement public key to the Android and iOS workflows.
- [ ] Deploy the LOCKNET Worker and test a real sandbox purchase, a restore and a refund on both stores.
- [ ] Decide on PR 36 (offline purchase proofs): needs the signing key pair per environment and the Worker deployed first.
- [ ] Phone checks on a real iPhone and Android phone: touch keyboard, purchases, restore, offline start.

## Coming soon (marketing)
- [ ] Play pre-registration (needs the store listing and content rating done; opens a "Pre-register" button on the listing)
- [ ] App Store pre-order (optional; needs an approved build)
- [ ] playdoscape.com: "coming soon" banner, store badges, email sign-up
- [ ] Social profiles: same handle everywhere, the green-screen icon, the bio line "A retro text escape room on a 1993 PC. Type your way out."
- [ ] A 20-30 second trailer from the screen recordings (boot, menu, first room, a puzzle)
- [ ] Press kit page: icon, screenshots, short and long description, contact
- [ ] Post cadence: two or three posts a week until launch (puzzle teasers, "type your answer" posts, behind the scenes)
- [ ] Launch-day post list: Reddit r/interactivefiction and r/iosgaming (read each sub's rules first), itch.io devlog, TouchArcade forum
