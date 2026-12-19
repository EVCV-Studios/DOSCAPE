# Store submission: the owner's steps

Everything in the stores that only you can do (it needs your logins), in order, with the answers to type.
The code, workflows and listing text are done: see `RELEASING.md` (how builds reach the stores),
`STORE-LISTING.md` (the words), `BILLING.md` (product ids and prices), `LOCKNET.md` (the server).
Tick items off in `LAUNCH-CHECKLIST.md` as you go.

Answers below were worked out from the code on 18 December 2026 (what the game and the LOCKNET Worker
actually collect). Where a store's form could not be seen from here (it sits behind your login), the
question wording is Apple's or Google's as last published: if the screen differs, answer the *meaning*
and keep the facts in the table below.

**Facts the answers rest on** (re-check if the code changes):

| Fact | Where it comes from |
|---|---|
| No ads, no analytics, no crash reporting, no tracking, no third-party SDKs in the game | `package.json` (only Capacitor, React, marked); `ios/App/App/PrivacyInfo.xcprivacy` (`NSPrivacyTracking` false, no tracking domains); privacy policy 2.5.3 and 2.7.1 |
| Without LOCKNET the game sends nothing anywhere | `src/locknet/api.ts` (every call is off when `VITE_LOCKNET_URL` is empty); privacy policy 2.1.2 |
| LOCKNET (optional) holds: handle (public on the weekly leaderboard), password hash, login token hash, cloud save (profile: name up to 12 characters, records, settings, Jotter notes; story and daily run), weekly scores, purchase records. **No email, no real name, no age, no location, no device id, no IP address stored** | `docs/LOCKNET.md` "Privacy"; `server/src/` |
| Purchases are checked by the Worker with Apple, Google and Stripe; the card never reaches us | `docs/BILLING.md` |
| Account deletion exists in the game (User > LOCKNET > Delete account) and on the web (`/legal/delete-account`) | `docs/LOCKNET.md`; `site/legal/delete-account.md` |
| No chat, no messages between players, no user-posted content other than the handle and the weekly score | `server/src/app.ts` routes |
| LOCKNET accounts are for people aged 13 or over | privacy policy 2.2.5 and 9.0.1; `site/legal/childrens-privacy.md` |
| Uses encryption only for HTTPS | `Info.plist` `ITSAppUsesNonExemptEncryption` = false |

---

## 0. Before you submit anything (blockers)

Do these first; the store forms and the review itself depend on them.

1. **Deploy LOCKNET** (`LOCKNET.md` "Deploying"): `wrangler d1 create`, migrations, the four secrets,
   `wrangler deploy`, a domain such as `https://locknet.playdoscape.com`, a Cloudflare rate-limit rule.
   Set `APPLE_BUNDLE_ID=com.evcvstudios.doscape`, `GOOGLE_PACKAGE_NAME=com.evcvstudios.doscape`,
   `APPLE_ROOT_CA_G3_BASE64`, `STRIPE_PRICES`, `RELEASED_PRODUCTS` (`disk02,pack01` so far) and
   `ALLOWED_ORIGINS` including `capacitor://localhost` and `https://localhost`.
2. **Give the builds the server address.** GitHub > DOSCAPE repo > Settings > Secrets and variables >
   Actions > **Variables** tab > New repository variable (these are public values, not secrets):

   | Variable | Value |
   |---|---|
   | `VITE_LOCKNET_URL` | the Worker's address, no trailing slash |
   | `VITE_DAILY_EPOCH` | optional: the workflows already default to launch day `2027-02-01`. **Never change it after release** (`RELEASING.md`) |
   | `VITE_ENTITLEMENT_PUBLIC_JWK` | leave unset for now. It only exists on the unmerged offline-purchase-proofs branch (PR 36); the workflows already pass it through, so setting it later needs no workflow edit |

   Unset variables print a `::warning::` in the run and the build carries on as before (native purchases
   granted without a server check; the LOCKNET menus hidden). Setting `VITE_LOCKNET_URL` is what turns
   LOCKNET on in the phone apps. Variables are read when a build starts: re-run the workflow on `main`
   (Actions > the workflow > Run workflow) after setting them. The first build with a server address is
   the one to test purchases on.
3. **Test purchases for review.** App Review always buys with Apple's *sandbox*, and the Worker's
   checked-in default `ACCEPT_TEST_PURCHASES = "false"` refuses sandbox receipts: the reviewer's purchase
   would fail and the app would be rejected under 2.1. `LOCKNET.md` suggests a separate Worker for review,
   but there is only one app binary, so it can only point at one address. The simplest safe route
   (decision for you, untested here): while the build is **in review**, run the production Worker with
   `ACCEPT_TEST_PURCHASES = "true"`; on release day set it back to `"false"` **before** you press Release.
   Purchases made with the sandbox are stored as test purchases (`is_test = 1`) and stop counting once the
   flag is `"false"` (`server/src/ledger.ts`), so nothing from review stays granted. The release is set to
   manual (see the checklist), so you control the timing. Google's reviewers do not normally buy anything;
   licence testers' purchases are test purchases too and follow the same flag.
4. **Sandbox tests on both stores** (`BILLING.md` "Sandbox testing"). Do each on a real phone, from a
   TestFlight build (iOS) or a Play internal-testing install (Android), with the server address built in:

   | Test | iOS | Android |
   |---|---|---|
   | Buy one non-consumable (`disk02`) | Sandbox Apple Account; sheet says "[Environment: Sandbox]" | Licence tester; "Test card, always approves" |
   | Buy a hint pack twice | tokens added twice | same |
   | Subscribe (`locknet_monthly`) | renews every few minutes in sandbox | test subscriptions renew on a short cycle |
   | Decline / cancel | shows NOT ORDERED, nothing granted | same with "always declines" |
   | Erase all data, then Restore purchases | disk and membership return; delivered tokens do not | same |
   | Refund | A sandbox purchase cannot be refunded from the phone. Check it in Xcode (Debug > StoreKit > Manage Transactions > Refund, with the app run from Xcode) and rely on the Worker's own refund tests (`server/tests`); then Sync purchases: item removed | Play Console > Order management > the test order > Refund; then Sync purchases |
   | Kill the app right after paying | delivered on next start, never twice | same |
   | Server off | "unverified" local grant (apps) | same |

   Also run the checklist's phone checks: touch keyboard, offline start.
5. Merge `launch/prep` to `main` so the next CI build is **1.0.0** (every build so far says 0.4.0).

---

## A. App Store (App Store Connect)

appstoreconnect.apple.com > Apps > DOSCAPE.

### A1. Model Reporting Rules agreement (shows "Missing Info")
1. Top bar **Business** > your company > **Agreements** tab > scroll to **Compliance**.
2. Next to **Model Reporting Rules for Digital Platforms** click **Add Info**.
3. Apple collects this for the OECD tax-reporting rules, which concern apps that sell *personal services*
   ([Apple's page](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-information-for-model-reporting-rules-for-digital-platforms/)).
   DOSCAPE sells only digital goods (disks, packs, cosmetics, hint tokens, a membership). Answer that it does **not** offer personal
   services, fill in EVCV Limited's details if it asks for them, and save. (Wording was not visible from here: if a question does not fit, ask Apple via Contact Us rather than guess.)
4. The yellow "Missing Info" must go before pricing and availability can be finished.

### A2. App Privacy (App > App Privacy > Get Started)
Privacy Policy URL: `https://playdoscape.com/legal/privacy-policy` (already set). Then **Get Started** and answer:

- **Do you or your third-party partners collect data from this app?** Yes. (Because LOCKNET is in the app and *will be on* in the build you submit. If you ever shipped with no server address, the honest answer would be "No, we do not collect data".)
- Tick exactly these data types, each **Linked to the user: Yes**, **Used for tracking: No**, purpose **App Functionality** only:

  | Apple category | Data type | What it is here |
  |---|---|---|
  | Identifiers | **User ID** | the LOCKNET handle and its random account id |
  | Purchases | **Purchase History** | LOCKNET's record of products bought (platform, transaction id, product, expiry) |
  | User Content | **Gameplay Content** | the cloud save: progress, chapter results, the story run, Jotter notes, weekly-challenge transcript |
  | User Content | **Other User Content** | the player name typed into the profile (up to 12 characters), which lives inside the cloud save |

- Do **not** tick: Contact Info (no email, no name, no address), Health & Fitness, Financial Info (Apple, Google and Stripe take the payment; the card never reaches LOCKNET), Location, Sensitive Info, Contacts, Search History, Browsing History, **Identifiers > Device ID** (none), **Usage Data** (no analytics, no product interaction logging), **Diagnostics** (no crash or performance data), Other Data.
- Tracking: **No** (no data used for tracking, no ad network). No tracking-domain list needed.
- Publish. Repeat nothing for iPad: it is one app.

> **Status (19 Dec 2026):** answers entered on 18 Dec and **published** on 19 Dec. Apple's form calls the Purchases type **Purchases > Purchase History**. After the reload each type showed "Used for App Functionality", "Linked to the user's identity", tracking "No".

`ios/App/App/PrivacyInfo.xcprivacy` declares the same four data types (linked, not tracking, app functionality), so the manifest and these answers agree. Change both together.

### A3. Age rating (App Information > Age Rating > Edit)
Apple's questionnaire now ends in 4+, 9+, 13+, 16+ or 18+ ([Apple](https://developer.apple.com/news/?id=ks775ehf)). Answers:

| Question group | Answer | Why |
|---|---|---|
| In-app controls: parental controls / age assurance | **No** / **No** | none in the game |
| Capabilities: unrestricted web access | **No** | no browser; links open the system browser only for support and store pages |
| Capabilities: user-generated content | **No** | no chat, no posting; only a typed handle and a score on a leaderboard (profanity-checked handle) |
| Capabilities: messaging and chat, advertising | **No** / **No** | |
| Medical or wellness (treatment information, health topics) | **None** | |
| Violent themes: cartoon or fantasy, realistic, graphic, prolonged graphic, guns or weapons | **None** for each | a prison escape told in text; no fights, no injury shown. Check once against the chapters you ship |
| Horror / fear themes | **None** | dark settings (sewers, cells), nothing frightening beyond atmosphere |
| Sexual content or nudity (any kind) | **None** | |
| Profanity or crude humour | **None** | |
| Alcohol, tobacco or drug use or references | **None** | chapter 6's "drugs cabinet" is a locked medicines cabinet prop, not use of drugs |
| Simulated gambling, real gambling, contests, **loot boxes** | **None** / **No** / **None** / **No** | hint tokens are a fixed price for a fixed number; nothing is random |

Expected result: **4+**. You may raise it: the next page lets you set a higher "age rating override", and
LOCKNET accounts are for 13+, so **13+** is a defensible choice. Either way the answers above stay the same.
Also set **Made for Kids: No**.

> **What the real form looks like (18 Dec 2026):** the questionnaire has seven steps and some extra questions beyond the table: Age Assurance, Social Media, "Social Media Disabled for Users Under 13", Shared Location and Dating and Relationships. All were answered No/None. Result entered: **4+** in 172 countries (Brazil shows L; Korea shows ALL and offers an "Add RCN" link; Vietnam is shown separately). Age Categories and the 13+ override are left at "Not Applicable": raising it to 13+ is the owner's optional choice. Saved.

### A4. Content rights (App Information > Content Rights)
**Does your app contain, show, or access third-party content?** Answer **No**: story, puzzles, art, music and sounds are the studio's own. Fonts and code libraries are licensed, not "content" in Apple's sense (their licences are in `site/legal/third-party-licences.md`; if any sound or art was bought from a third party, answer Yes and say you hold the rights).

### A5. Pricing and availability
- **Pricing:** Free (the "Free" tier, GBP £0.00). Purchases are separate.
- **Availability:** all countries and regions (the in-app purchases are already set for all countries). If you want to leave out a country for legal reasons, untick it here.
- **App Distribution Methods:** Public. Not a pre-order for now (optional later: **Pre-Order** needs an approved build).
- **Tax category:** the default for apps. **Export compliance:** the build already answers `ITSAppUsesNonExemptEncryption = NO` (HTTPS only), so TestFlight and submission will not ask.

### A6. App Store version page (1.0.0)
Already done per the checklist: promotional text, description, keywords, URLs, copyright, screenshots, **Manual release**.
Still to do:
1. **Build:** in the version page click **Build** > pick the first **1.0.0** build (CI makes it after the merge; the build number is the workflow run number). Wait until processing finishes. Install it from TestFlight once and run the sandbox tests (section 0).
2. **App Review Information:** contact name, phone, email `support@playdoscape.com`; **Sign-in required: untick** (sign-in is optional) or, to be safe, tick it and give the LOCKNET review account from your private notes file (below).
3. **Notes:** paste your filled-in copy of the template below.

### A7. App Review notes (template: keep real values out of the repo)
1. Copy the block below into a new file **`docs/APP-REVIEW-NOTES.local.md`**. It is git-ignored (`.gitignore` lists `docs/APP-REVIEW-NOTES.local.md` and `docs/*.local.md`), so real values never reach GitHub. Check with `git status` that it does not appear.
2. Replace every `[PLACEHOLDER]`. Paste the result into App Store Connect > the version > App Review Information > **Notes** (limit 4,000 characters).
3. Never put codes, passwords or answers in this file or any tracked file.

```
1. WHAT IT IS
DOSCAPE is a text escape-room game that looks like a 1993 DOS PC. The player types commands (LOOK, TAKE KEY, OPEN DOOR) to solve locked-room puzzles. There is no violence on screen. Aimed at players 13 and over; the rating is [4+ / 13+].

2. HOW TO USE IT
- No account is needed. Launch the app, tap the screen to switch the computer on, tap through the start-up (or wait), then type DOSCAPE at the C:\> prompt and press ENTER. Disk 1 (ten chapters) is free.
- Mail order (the shop): at the C:\> prompt type ATDT 555-0150 and press ENTER (the modem dials), or open the main menu > Mail order. Restore purchases is the item in the shop's front menu.
- Accounts are optional (LOCKNET: a handle and a password, no email). Main menu > User > LOCKNET. Review account: handle [REVIEW_HANDLE], password [REVIEW_PASSWORD]. It already owns [WHAT_IT_OWNS]. Sign-up is also open to you; there is no password reset because no email is kept.
- Delete account: User > LOCKNET > Delete account (also at https://playdoscape.com/legal/delete-account).

3. IN-APP PURCHASES (all Apple In-App Purchase, sandbox works)
Story disks, PANES game packs, the Box Set, cosmetic screens and sounds, the Retro Pack and the Supporter pack are one-time purchases. Hint packs (hints_10, hints_50) are consumable. LOCKNET membership is an auto-renewing subscription in one group (monthly, yearly). Everything except hint packs can be restored with Restore purchases. Nothing is random: no loot boxes. Our server (LOCKNET) checks each purchase with Apple and grants it; it is set to accept sandbox purchases while the app is in review.

4. HIDDEN CONTENT FOR REVIEWERS
[REVIEWER_NOTES: how to reach disk 2 / any hidden content, using the reviewer codes below. Real codes stay in this private copy only.]
[REVIEWER_CODE_1] [REVIEWER_CODE_2]

5. EXTERNAL SERVICES AND DATA
- Cloudflare (our website and the LOCKNET service: Workers and D1 database).
- Apple In-App Purchase for payments; no other payment option is offered inside the iOS app.
- No ads, no analytics, no crash reporting, no tracking, no third-party SDKs. Without a LOCKNET account the app sends nothing anywhere.
- LOCKNET stores a handle (public on the weekly leaderboard), a hashed password, the cloud save and weekly scores, and purchase records. No email, name, age or location.

6. REGIONAL DIFFERENCES
None: the game and the shop are identical in every country. Text is English only.

7. REGULATED INDUSTRY / THIRD-PARTY MATERIAL
Not a regulated industry; no gambling. All story, art, music and sound are our own; fonts and code libraries are used under their open licences. Seller: EVCV Limited (England and Wales, 13570383).

Support: support@playdoscape.com
```

### A8. In-app purchases and subscriptions: attach the review screenshots
The first purchases must go in with an app version (`BILLING.md` step 3).
1. Make the screenshots (they come from the real shop; nothing is bought):
   ```
   npm i --no-save playwright && npx playwright install chromium     # once; nothing is added to package.json
   npm run store:iap-shots
   ```
   Output: `art/store/iap-review/<product id>.png`, 1206x2622 (the iPhone 6.3" size). `IAP_SHOT_DEVICE=ipad` gives iPad 13" (2064x2752).
   Already-installed Playwright elsewhere? `PLAYWRIGHT_MODULE=<folder with playwright's package.json> npm run store:iap-shots`.
   Four products have no page in the game yet (`disk03`, `disk04`, `disk05`, `pack02`: "SOON") and are skipped. They are not created in App Store Connect yet either.
2. For each of the 15 products (the two subscriptions come next): App Store Connect > the app > **Monetization > In-App Purchases** > the product > **Review Information** > **Screenshot**: upload its PNG; add **Review Notes** ("The product's page in the in-game shop, which opens by dialling the shop's modem number from the start screen; purchase through the standard Apple sheet"). The 15 products are `disk02`, `pack01`, `boxset`, `hints_10`, `hints_50`, `theme_mainframe`, `theme_plasma`, `theme_paper`, `fx_crt`, `clicks_spring`, `clicks_typewriter`, `boot_1995`, `boot_286`, `retro_pack`, `supporter`.
3. For the two subscriptions (`locknet_monthly`, `locknet_yearly`): **Monetization > Subscriptions > LOCKNET Membership** > each subscription > **Review Information** > screenshot (`locknet_monthly.png`, `locknet_yearly.png`). Also check the group has a display name and localisation, and that the subscription page shows the price, renewal terms and links to Terms and Privacy (Apple requires them in the app and on the listing: `https://playdoscape.com/legal/terms-of-service`, `https://playdoscape.com/legal/privacy-policy`; put them in the app description too if the shop does not show them).
4. Each product should now say **Ready to Submit**.

> **Status (19 Dec 2026):** all 17 screenshots (15 products + 2 subscriptions, iPhone 6.3") uploaded with review notes and saved. Each page now offers **Add for Review**; the list still says "Prepare for Submission" until they are attached to the version (step 5).
5. On the version page scroll to **In-App Purchases and Subscriptions** > **+** > tick all of them so they go with this version.

### A9. Submit
1. Version page: everything has a green tick; **Add for Review**; **Submit to App Review**.
2. Keep the Worker's `ACCEPT_TEST_PURCHASES` on `"true"` until Apple approves (section 0.3). Watch email and the Resolution Center.
3. When "Pending Developer Release": set `ACCEPT_TEST_PURCHASES = "false"`, deploy, then **Release This Version**.

---

## B. Google Play (Play Console)

play.google.com/console > DOSCAPE.

### B1. App content (Policy and programs > App content): every form

| Form | Answer |
|---|---|
| **Privacy policy** | `https://playdoscape.com/legal/privacy-policy` |
| **App access** | "All functionality is available without special access" (sign-in is optional; the game plays without an account). Choose this option; do not add credentials |
| **Ads** | **No, my app does not contain ads** |
| **Content rating** | see B2 |
| **Target audience and content** | see B3 |
| **Data safety** | see B4 |
| **Government apps** | **No** |
| **Financial features** | **My app doesn't provide any financial features** (in-app purchases are not financial services) |
| **Health** | **My app does not have any health features** (Health apps declaration: none of the options apply) |
| **Advertising ID** | **No**, the app does not use an advertising ID |
| **News apps** | **No** |
| **Account deletion** (inside Data safety or its own form) | URL `https://playdoscape.com/legal/delete-account`; the app also has in-app deletion |
| **App-level trader status and Terms of Service** (new form, appears under "Need attention") | Not in the original answers. It is a legal declaration, so it was left for the owner: confirm the trader status applies to this app (EVCV is a business) and optionally give the Terms of Service link |

> **Status (18 Dec 2026):** done and saved as draft: Privacy policy, Ads (No), App access (the form is a Yes/No "is any part restricted" question; answered No), Target audience, Data safety, Advertising ID (No), Government apps (No), Financial features (none), Health (none). **Not done:** Content rating (B2) and the trader declaration. The "Need attention" list should now hold just those two (it was not re-read after the Health save).

### B2. Content rating (IARC questionnaire)
App content > **Content rating > Start questionnaire**. Email `support@playdoscape.com`, category **Game** (not "Utility" or "Reference").

| Question | Answer |
|---|---|
| Violence (any depiction, blood, against humans or animals, fantasy) | **No** |
| Sexuality, nudity | **No** |
| Language (profanity, crude humour) | **No** |
| Controlled substances (drugs, alcohol, tobacco, references or use) | **No** (a locked medicines cabinet is a puzzle prop, not drug content) |
| Users can interact or exchange content with each other | **No**: no chat. Handles and scores appear on a leaderboard only |
| Shares the user's current physical location with others | **No** |
| Offers purchases of digital goods | **Yes** |
| Unrestricted internet access / web browser | **No** |
| Gambling, simulated gambling | **No** |
| Is the app mainly for kids / "Families" | **No** |

> **Not done by the assistant:** step 1 (Category) has a required checkbox "I agree to the Terms of Use as outlined by the International Age Rating Coalition (IARC)". That accepts terms, so the owner has to tick it. The console already shows an "Incomplete questionnaire, in progress" entry with the form empty. Fill email, tick Game and the checkbox, answer the table, and check the final button says Save (if it says Submit, that is still fine for a rating, it is not a store review).

Expect low ratings everywhere (PEGI 3 / ESRB Everyone / USK 0 or the like). Rating is about content; it does not conflict with the 13+ audience below.

### B3. Target audience and content
- **Target age groups: tick 13-15, 16-17 and 18 and over only.** Do **not** tick any under-13 group. (Done 18 Dec 2026. The real form skips the "appeal to children" step once only 13+ groups are ticked.)
- Why: LOCKNET accounts and their data handling are for people aged 13 or over (privacy policy 2.2.5, 9.0.1; `site/legal/childrens-privacy.md`), and the shop asks under-18s to get a parent's permission. Ticking an under-13 group would put the app under Google's Families policy (no personal-data collection from children, certified SDKs, family-friendly ads and more), which the cloud save and accounts do not meet. The *content* is mild and the game is just as fine for a child, but the declared audience has to match the data practices.
- **Does your app appeal to children?** **No** (text-only, retro-PC theme with adult-leaning jokes; no cartoon characters or kid-focused art).
- Store presence: the app is not in the Designed for Families programme. Leave it off.

### B4. Data safety (App content > Data safety)
1. **Does your app collect or share any of the required user data types?** **Yes** (LOCKNET).
2. **Is all of the user data collected by your app encrypted in transit?** **Yes** (HTTPS to the Worker).
3. **Do you provide a way for users to request that their data is deleted?** **Yes**: in-app (User > LOCKNET > Delete account) and `https://playdoscape.com/legal/delete-account`.
4. Data types, each **Collected: Yes, Shared: No**, **processed ephemerally: No**, and **data collection is optional: users can choose** (LOCKNET is opt-in), purposes as listed:

   | Google category > type | Why | Purpose |
   |---|---|---|
   | Personal info > **User IDs** | handle and random account id | App functionality, Account management |
   | Financial info > **Purchase history** | records of what the account bought | App functionality, Account management |
   | App activity > **Other user-generated content** | cloud save: progress, Jotter notes, typed player name | App functionality |
   | App activity > **App interactions** | weekly-challenge transcript (the commands typed) and scores | App functionality |

   (If you prefer fewer rows, Google accepts "Other in-app actions"/"Other actions" for the last two. The test is that the answer stays truthful.)
5. **Not collected** (leave unticked): name (real name), email, address, phone, race, religion, orientation, other personal info, user payment info (Google Play handles the payment; the card never reaches LOCKNET), health and fitness, messages, photos and videos, audio, files, calendar, contacts, location (approximate or precise), web browsing, app info and performance (**no crash logs, diagnostics, other performance data**), **Device or other IDs** (none), advertising ID.
6. **Shared**: none. Payment processors (Google Play, Apple, Stripe) act on their own as the payment service and are not "sharing" of the app's data in Google's definition; Cloudflare hosts LOCKNET as a service provider (also not sharing). Say "No" to sharing.
7. Preview the generated card and save.

> **Status (18 Dec 2026): done and saved as draft.** The real form has five steps (Overview, Data collection and security, Data types, Data usage and handling, Preview). Account creation method: "Username and password". Delete-account URL entered. The preview showed "No data shared with third parties" and collected: User IDs, Purchase history, App interactions, Other user-generated content.

### B5. Store settings and listing
- **Grow > Store presence > Store settings:** **App category: Game > Puzzle**; tags: Escape room, Puzzle, Adventure, Retro (up to 5). **Store listing contact details:** email `support@playdoscape.com`, website `https://playdoscape.com`; phone optional.
> **Status (18 Dec 2026):** category Game > Puzzle and tags saved. The Play tag list has **no "Retro" tag**, so the tags are **Adventure, Escape the room, Puzzle**. **Contact details are not saved**: that dialog only offers "Save and publish" and warns "This change will be published immediately", so the assistant cancelled it. Owner: enter `support@playdoscape.com` and `https://playdoscape.com` and press Save and publish (the app has no live release yet).
- **Store listing** text, icon, feature graphic and the three screenshot sets are already saved as draft (`STORE-LISTING.md`). Press **Save** and check **Publishing overview** shows no errors.
- **Pricing and distribution (Release > Setup > ... > Pricing and distribution, or App pricing):** **Free**. Countries: all, or pick. Content guidelines and US export laws: tick both. Contains ads: No.
- **App signing:** Play App Signing is on (the upload key is DOSCAPE's own; see `RELEASING.md`). Keep the `.jks` backup.

### B6. In-app products and the subscription (Monetize with Play)
Prerequisite: a build with billing permission already on **Internal testing** (it is: the first upload is done) and a merchant payments profile.
All prices are **United Kingdom, include VAT**; let Google convert the other countries (check the converted prices look sensible, then **Apply**).

**Monetize with Play > Products > In-app products > Create product** (status **Active**, name and description from the product's page in the game):

| Product ID | Price (GBP) | Name |
|---|---|---|
| `disk02` | £2.99 | Disk 2: The Sewers |
| `pack01` | £3.99 | PANES Entertainment Pack 1 |
| `boxset` | £9.99 | The Box Set |
| `hints_10` | £1.49 | Hint pack: 10 tokens |
| `hints_50` | £2.99 | Hint pack: 50 tokens |
| `theme_mainframe` | £1.49 | Mainframe blue screen |
| `theme_plasma` | £1.49 | Plasma orange |
| `theme_paper` | £1.49 | Paper-white LCD |
| `fx_crt` | £1.49 | CRT curve and bloom |
| `clicks_spring` | £1.49 | Buckling-spring keys |
| `clicks_typewriter` | £1.49 | Typewriter keys |
| `boot_1995` | £1.49 | 1995 boot screen |
| `boot_286` | £1.49 | 1988 boot screen |
| `retro_pack` | £3.99 | The Retro Pack |
| `supporter` | £4.99 | Supporter pack |

Google has no "consumable" switch: the app consumes `hints_10` and `hints_50` itself, so they are created like the others.
Product ids cannot be changed or reused after creation: copy them exactly.

**Monetize with Play > Products > Subscriptions > Create subscription:**

| Product ID | Name | Base plan ID (any, e.g.) | Billing | Price |
|---|---|---|---|---|
| `locknet_monthly` | LOCKNET Monthly | `monthly` | Auto-renewing, every **1 month** | **£1.99** |
| `locknet_yearly` | LOCKNET Yearly | `yearly` | Auto-renewing, every **1 year** | **£14.99** |

Exactly **one base plan** per subscription (the app uses the first offer), then **Activate** each base plan. Benefits text: "Every released disk, unlimited hints, the Daily archive".
Do not create `disk03`, `disk04`, `disk05` or `pack02` until they go on sale.

> **Status (18 Dec 2026): already in place.** The console already lists all 15 one-time products (each Active, 1 purchase option, 174 countries; `disk02` checked: UK GBP 2.99) and both subscriptions with one active base plan each (`yearly` checked: Active, 175 countries). Names in Play use the unbranded wording (e.g. "Entertainment Pack 1"). Nothing was created or changed. Remaining items in the paragraph above (license testing, real-time notifications, service-account permissions) were not checked.

Also: **Setup > License testing** (add your Google account), and the **Real-time developer notifications** topic (`LOCKNET.md` "Google Play" step 2), and the service account's **View financial data** and **Manage orders and subscriptions** permissions.

### B7. Closed testing: 12 testers for 14 days
- **The rule (verified):** Google's help page says developers with **personal** accounts created **after 13 November 2023** must run a closed test with **at least 12 testers opted in continuously for at least 14 days** before they can apply for production access ([Google Play Help](https://support.google.com/googleplay/android-developer/answer/14151465)).
- **Organisation accounts:** the Google page only mentions *personal* accounts; it neither states an exemption for organisation accounts nor says they are covered. Several third-party write-ups say organisation accounts are exempt ([Android Authority](https://www.androidauthority.com/google-play-app-testing-requirement-3510580), [Choicely](https://www.choicely.com/blog/google-play-12-tester-rule)), but I could not confirm it from Google. **Check in your own console:** Dashboard > "Release your app" / "Publish your app" checklist. If the **"Test your app with at least 12 testers for 14 days"** item is **not** shown (or production release is not locked), the account is exempt. EVCV Limited is a company, so DOSCAPE should be on an organisation account (needs a D-U-N-S number). **Checked 18 Dec 2026:** the Play Console home page labels the developer account "EVCV Studios, Organisation account". Still read the Dashboard checklist for the 12-tester item.
- **If it applies**, do this now, because the 14 days cannot be shortened:
  1. Release > Testing > **Closed testing > Create track** (default "Closed testing - Alpha").
  2. **Testers > Create email list**: add at least 12 (aim for 15+: if one drops out below 12 the count can restart) Google-account emails of people who will really install it.
  3. **Create new release**: reuse the build from Internal testing (**Add from library**), release notes, **Next > Save > Send for review**.
  4. Copy the **opt-in link**, send it to the testers. Each must **opt in, install from Play (not a sideloaded APK), and stay opted in**. Ask them to open it a few times.
  5. After 14 days: Dashboard > **Apply for production** and answer the questions (testing feedback, how you recruited testers, readiness). Google replies in about 7 days.
- If it does not apply, skip to B9, but a short closed test is still a good idea for the real-purchase run.

### B8. Pre-registration (optional, before launch)
Needs the store listing and content rating done. Release > **Pre-registration** > set the start (it can run up to 90 days) and country list, **Start pre-registration**. A **Pre-register** button appears on the listing, and registrants get a notification at launch. Pre-registration is on production-track visibility, so it needs a listing that has passed review.

### B9. Production rollout
1. Release > Production > **Create new release**; **Add from library** the signed `.aab` from the 1.0.0 run (`doscape-release-N`; CI also uploaded it to Internal testing, so it is already in the library).
2. Release name `1.0.0`; release notes in English (UK).
3. **Next**, fix any warnings, then choose **Rollout percentage**: start at **20%** (or 100% if you want the whole launch at once), **Save > Send for review**.
4. Turn on **Managed publishing** (Publishing overview) so approval does not auto-publish before launch day, then press **Publish** on the day. Review can take up to a few days for a first release.
5. Set the Worker's `ACCEPT_TEST_PURCHASES` to `"false"` before the public release (section 0.3).
6. After launch: raise the rollout step by step; watch Android vitals and Order management; refunds reach the server via the RTDN push.

---

## C. After both are live
- Update the Play and App Store links on the website and in `docs/LAUNCH-CHECKLIST.md`; store badges on playdoscape.com.
- Store product updates for the next disks: create `disk03` and so on in **both** stores and add the id to the Worker's `RELEASED_PRODUCTS`.
- Keep `docs/APP-REVIEW-NOTES.local.md` for the next release; update the review account if its password changes.
