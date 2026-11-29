# LOCKNET: the optional online service

LOCKNET is a small web service that gives DOSCAPE three optional extras:

- **Accounts** (a handle and a password, BBS-style: no e-mail) and a **cloud save**.
- **Purchase verification**: the store receipts from Apple, Google and Stripe are checked on the
  server, and an account's purchases follow it to every device.
- A **weekly challenge** with a leaderboard: everybody plays the same chapter in the same layout,
  and the server plays each run back to check it.

The game works exactly as before without it. If the game is built without a LOCKNET address, no menu
mentions LOCKNET and nothing ever touches the network.

It is a Cloudflare Worker (the API) with a D1 database (SQLite), in `server/`. The game's side is
`src/locknet/` (client) and `src/ui/locknetPages.ts` (menus).

## What is where

| Folder / file | What it is |
|---|---|
| `server/src/` | The Worker: `app.ts` (routes), `accounts.ts`, `save.ts`, `ledger.ts` (the purchase ledger), `purchases.ts`, `stripe.ts`, `apple.ts`, `google.ts`, `challenge.ts`, `replay.ts` |
| `server/migrations/` | The database schema (`wrangler d1 migrations`) |
| `server/wrangler.toml` | Worker configuration. **Placeholders only**: no real ids or secrets |
| `server/tests/` | 158 tests, run in the real Workers runtime against a real local D1 |
| `src/locknet/` | The game's client: `api.ts`, `session.ts`, `sync.ts`, `weekly.ts` |
| `src/ui/locknetPages.ts` | User > LOCKNET, the weekly challenge and the leaderboard |

## The API

All under `/v1`, JSON in and out. Success is `{ "ok": true, ... }`, failure is `{ "ok": false, "error": "code" }`
with an HTTP status. Logged-in calls send `Authorization: Bearer <token>`.

| Call | What it does |
|---|---|
| `POST /v1/accounts` `{handle, password}` | Sign up. Handle 3 to 16 of A-Z, 0-9, `_` (stored in capitals, unique, a short rude-word check), password 8 to 128 characters. Returns `{accountId, handle, token, expiresAt}` |
| `POST /v1/sessions` `{handle, password}` | Log in. Rate limited per address and handle |
| `DELETE /v1/sessions` | Log out this device |
| `GET /v1/accounts/me` | Who am I (checks a stored token) |
| `DELETE /v1/accounts/me` | Delete the account and everything it owns |
| `GET /v1/save` | `{save: {revision, profile, run, daily, updatedAt} \| null}` |
| `PUT /v1/save` `{revision, profile, run?, daily?}` | Upload. `revision` is the one this device last saw (0 if none). A stale revision gives **409** `{error: "conflict", save}` with the server's copy. Max 64 KB |
| `POST /v1/purchases/verify` `{platform, productId, transaction, accountId?}` | Check a receipt (see below) |
| `GET /v1/entitlements` | `{owned, member, tokens}` for the logged-in account |
| `POST /v1/stripe/checkout` `{productId, accountId?, returnUrl}` | `{url}` of a Stripe Checkout Session |
| `POST /v1/stripe/webhook` | Stripe events (signature checked) |
| `POST /v1/apple/notifications` | App Store Server Notifications v2 |
| `POST /v1/google/rtdn?key=...` | Google Play real-time developer notifications |
| `GET /v1/challenge/current` | `{week, chapter, seed, startsAt, endsAt}` |
| `POST /v1/challenge/score` `{week, timeMs, moves, hints, transcript}` | Post a weekly score |
| `GET /v1/challenge/leaderboard?week=` | The top 50 (default: this week) |

### Purchases

`POST /v1/purchases/verify` takes `{platform: 'apple'|'google'|'stripe', productId, transaction, accountId?}`,
where `transaction` is the Apple `signedTransaction` (JWS), the Google `purchaseToken`, or the Stripe Checkout Session
id. It answers `200 {ok: true, grants: {owned, member, tokens}, transactionId}` or `4xx {ok: false, error}`.

- **The product ids are the same on all three** and never change after release (`src/store.ts`, `server/src/catalog.ts`).
- **Idempotent.** A transaction is recorded once (`platform` + transaction id is unique). Replaying a receipt grants nothing new:
  a consumable's tokens are handed out by the first `verify` only (the reply to a replay says `tokens: 0`). If that reply may have been lost, send a
  `claimId` (any 8 to 64 letters, digits, `_` or `-` the game makes up) with the check: asking again with **the same claimId** repeats the tokens, nobody else gets them. A subscription is one row
  whose expiry moves on; Apple and Stripe renewals extend it, an older receipt never shortens it.
- **Verified without an account.** The reply is the same; the game keeps the purchase on the device.
- **Attaching to an account needs the login.** A purchase joins an account only when the call carries that account's
  `Authorization: Bearer` token. `accountId` in the body is *checked* against the login (403 `account_mismatch` if they differ), never trusted on its
  own, because an id by itself is not a credential. Without a login the purchase is still verified and returned, with `attached: false`; verifying
  the same receipt again while logged in attaches it. A purchase belongs to one account (409 `receipt_claimed` for another) until that account is deleted: it is then cut loose, and whoever holds the receipt can claim it again, for example on a new account.
- **Refunds and revocations.** Apple `REFUND`/`REVOKE` (also when the notice arrives *before* the player's own check: it is remembered, so the old receipt is refused afterwards),
  Google voided purchases, Stripe `charge.refunded` (full refunds) and `charge.dispute.created`, and the end of a subscription all mark the purchase revoked. A revoked purchase stays
  revoked (the updates are written so two requests at once cannot undo it). `GET /v1/entitlements` lists what was refunded in `revoked`.
  **A refund can arrive before the purchase it is about** (Stripe sends `charge.refunded` and `checkout.session.completed` independently, in either order): the refund is
  remembered by its payment intent in `refund_tombstones` (migration `0002`; a payment id and a time, no personal data), and a purchase recorded later with that
  payment intent is born revoked, whether it comes from the webhook or from the player's own check.
- **Google purchases are acknowledged (or consumed) only after they are recorded.** If Google cannot be told, the purchase is still granted and the daily job tries again (Google refunds
  an unacknowledged purchase after 3 days). A purchase is marked settled (`settled_at`) **only** when Google accepted the call (2xx) or its own lookup says the work is already done
  (acknowledged, or consumed). A refused call (400, 404, 5xx) leaves it in the queue; the job looks the purchase up first, so a token Google no longer answers for is never marked settled.
- **Entitlements come only from the purchases table.** `owned`, `member` and paid `tokens` in an uploaded profile are stripped on save, and
  the client never applies them from a downloaded one.
- `GET /v1/entitlements` `tokens` is the **total bought** with the account. The server cannot see hint tokens being spent (see Open decisions).
- The Box Set grants every disk and pack in `RELEASED_PRODUCTS` *at the moment it is bought*. Add a product id there when a disk ships.
- Refunds and revocations (Apple `REFUND`/`REVOKE`, Google voided purchases, Stripe subscription deletion) mark the purchase revoked or end the
  subscription. A revoked purchase stays revoked.

### The weekly challenge

- The week is the ISO week in UTC (`2026-W49`). Chapter 1 and 2 take turns (by weeks since 1970, so the pattern also holds across new year).
  The seed is derived from the week label. Everybody gets the same chapter, layout and puzzle scramble.
- The game records what the player types and which picture puzzles they finish on screen (`#slide`, `#wires`). On a win it sends that
  **transcript** with the score. **The Worker plays it back with the game's own engine** (`src/engine`, plain TypeScript, bundled into the Worker
  by `server/vite.config.ts`) and takes the moves and hints from its own replay. A score whose transcript does not win, or does not give the claimed
  moves and hints, is refused (422).
- The quiz shortcut of the engine (which answers every question) is not available to a transcript: `#id` works only for picture puzzles, and
  only where the engine's own conditions let them be solved.
- **Ranking:** fewest moves, then fewest hints, then **whoever posted that score first** (the server's clock). Moves and hints are verified by the replay.
  **The time the player reports is their own clock and cannot be verified**: it is bounds-checked (at least 200 ms a move, at most 7 days) and shown on the
  board, but never used to rank, because nothing could stop an invented time winning a tie. A faster time with the same moves and hints does not replace a score.
- Picture puzzles (`#slide`, `#wires`) cost no moves in the engine, so skipping one in a transcript gains nothing in the verified ranking. The server cannot see the player solve it.
- A run is replayed from at most 1500 commands of at most 120 characters (the request limit is 200 KB). The game stops recording at that point and says the run is too long to post.
- One best score per account per week. Old weeks are kept for 8 weeks.
- Hints cost no tokens in the weekly challenge (the replay has no hint gate).

## Deploying

You need a Cloudflare account. The Workers **Paid** plan (about 5 US dollars a month) is recommended: see Costs.

```bash
cd server
npm ci
npx wrangler login
npx wrangler d1 create locknet            # prints the database_id
```

1. Copy `wrangler.toml` to `wrangler.production.toml` (git ignores it) and put the real `database_id` there, plus your own `[vars]`
   (below). Never put a real id or secret in `wrangler.toml` itself.
2. Make the tables: `npx wrangler d1 migrations apply LOCKNET_DB --remote --config wrangler.production.toml`
3. Set the secrets (each asks for the value; none is ever written to a file in the repo):

   ```bash
   npx wrangler secret put STRIPE_SECRET_KEY            --config wrangler.production.toml
   npx wrangler secret put STRIPE_WEBHOOK_SECRET        --config wrangler.production.toml
   npx wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON  --config wrangler.production.toml
   npx wrangler secret put GOOGLE_RTDN_SECRET           --config wrangler.production.toml
   ```
4. Deploy: `npx wrangler deploy --config wrangler.production.toml` (it runs `npm run build` first, which bundles the Worker with Vite).
5. Put the Worker on a domain you own (Workers > your Worker > Settings > Domains & Routes), say `https://locknet.example.com`.
6. Add a Cloudflare **rate-limiting rule** in front of it (Security > WAF > Rate limiting rules), e.g. 100 requests a minute per address
   on `/v1/*`. The Worker's own limits (below) protect the sensitive calls; this protects against floods in general.
7. Build the game with the address: `VITE_LOCKNET_URL=https://locknet.example.com npm run build` (or `npm run app:build` for the phone apps).

### Settings (`[vars]` in the wrangler config)

| Name | Meaning |
|---|---|
| `ALLOWED_ORIGINS` | Browser origins that may call the API (CORS) and that Stripe may send players back to, comma separated. Your web build's origin, plus `capacitor://localhost` (iOS) and `https://localhost` (Android) |
| `ACCEPT_TEST_PURCHASES` | `"true"` accepts sandbox and test purchases. The checked-in default is **`"false"`**: with real provider credentials, free test purchases would grant real things. `.dev.vars` turns it on for local work. Apple's App Review uses sandbox purchases: switch it on for the review, then off |
| `APPLE_BUNDLE_ID` | The iOS app's bundle id |
| `APPLE_ROOT_CA_G3_BASE64` | The Apple Root CA - G3 certificate: download `AppleRootCA-G3.cer` from <https://www.apple.com/certificateauthority/> and base64-encode the file (`base64 -w0 AppleRootCA-G3.cer`). Check its fingerprint against Apple's page. Apple calls fail with 503 until this is set |
| `GOOGLE_PACKAGE_NAME` | The Android app's package name |
| `STRIPE_PRICES` | JSON, product id to Stripe price id: `{"hints_10":"price_...","locknet_monthly":"price_..."}`. Subscriptions must be recurring prices |
| `RELEASED_PRODUCTS` | Product ids that are out now, for the Box Set |

### Secrets

| Name | Where it comes from |
|---|---|
| `STRIPE_SECRET_KEY` | Stripe dashboard > Developers > API keys. Use a restricted key with write access to Checkout Sessions and read access to Subscriptions, PaymentIntents and Charges |
| `STRIPE_WEBHOOK_SECRET` | Stripe dashboard > Webhooks > your endpoint > Signing secret (`whsec_...`) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | The whole key file of a service account, as one string |
| `GOOGLE_RTDN_SECRET` | A long random string you make up (`openssl rand -hex 32`); it goes in the Pub/Sub push URL |

For local work copy `server/.dev.vars.example` to `server/.dev.vars` (git ignores it).

### Stripe

1. In the Stripe dashboard make one **product and price** per sellable product id: one-off prices for disks, packs, cosmetics and hint packs; recurring prices (monthly, yearly) for `locknet_monthly` and `locknet_yearly`. Put the price ids in `STRIPE_PRICES`.
2. Add a **webhook endpoint** `https://<your domain>/v1/stripe/webhook` for the events `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.deleted`, `charge.refunded` and `charge.dispute.created`.
3. Flow: the game calls `/v1/stripe/checkout`, sends the player to `url`, and Stripe sends them back to
   `returnUrl?checkout=success&product=<id>&session_id=cs_...` (`returnUrl?checkout=cancel` if they back out). The server builds both addresses with
   Stripe's `{CHECKOUT_SESSION_ID}` template (`server/src/returnUrls.ts`, the one definition of the contract: the game's tests feed its output to the game's own
   parser). The game calls `/v1/purchases/verify` with that session id. The webhook records the same purchase, so an account gets what it paid for even if the player
   never comes back. Whichever arrives first, the other finds it already recorded.

### Apple

1. App Store Connect: create the in-app purchases with the same product ids. Set the **App Store Server Notifications v2** URL (production and sandbox) to `https://<your domain>/v1/apple/notifications`.
2. Set `APPLE_BUNDLE_ID` and `APPLE_ROOT_CA_G3_BASE64`.
3. The game sends the StoreKit 2 `signedTransaction` (JWS). The server checks that the certificate chain in it ends at the Apple root you configured,
   that each signature holds, that every certificate was valid when Apple signed, that the leaf and intermediate carry Apple's App Store marker
   extensions, then the bundle id, product id and kind of product. It does **not** call the App Store Server API (a JWS from Apple cannot be forged;
   renewals and refunds arrive by notification).

### Google Play

1. Google Cloud: make a service account and a key (JSON). Play Console > Users and permissions: invite the service account's e-mail with **View financial data** and **Manage orders and subscriptions**.
2. Create a Pub/Sub topic, give `google-play-developer-notifications@system.gserviceaccount.com` the Publisher role on it, point Play Console > Monetization setup > Real-time developer notifications at it, and make a **push subscription** to `https://<your domain>/v1/google/rtdn?key=<GOOGLE_RTDN_SECRET>`.
3. The server signs in as the service account (RS256 JWT), looks the purchase token up with `purchases.products.get` or `purchases.subscriptionsv2.get`, and acknowledges (or consumes) the purchase, because Google refunds purchases that are not acknowledged within 3 days.

## What cannot be tested without real accounts

The tests use fakes, so these need real credentials and a sandbox purchase before launch:

- **Apple:** the real Apple Root CA - G3 and a real sandbox `signedTransaction`. The tests use a test certificate chain with the same shape (P-384 root and intermediate, P-256 signing key, Apple's marker extensions), made by `server/tests/fixtures/make-apple-fixtures.mjs`.
- **Google:** a real service account, a Play Console app, a licence-tester purchase and a real Pub/Sub push. The tests use a fake Play API and check the JWT signature.
- **Stripe:** a Stripe test-mode account: run a real Checkout and `stripe listen --forward-to` for the webhook. The tests sign events themselves and fake Stripe's API.
- **Workers CPU time:** run `wrangler tail` while signing up and logging in and look at the CPU time (see Costs).

## Costs

Prices change: check Cloudflare's pricing pages before relying on this. It is an estimate, not a quote.

- **Workers:** the free plan allows 100,000 requests a day, but only a few milliseconds of CPU per request. Password hashing (PBKDF2, 100,000 rounds) is
  real CPU work, so **sign-up and log-in may be refused on the free plan**; the paid plan (about 5 US dollars a month) includes 10 million requests
  and far more CPU. Treat the paid plan as the one fixed cost.
- **D1:** the free tier allows about 5 million rows read and 100,000 rows written a day, and 5 GB. The service is built to stay far under that:
  small JSON, indexed lookups, no polling, no write on a plain read.
- **Rough load per active player:** a log-in is about 4 small writes and happens once in 90 days; a save upload is 2 writes; a weekly score is about 3 writes and
  3 reads; a purchase check is 2 to 4 writes; the leaderboard is 1 read. A player who plays every day costs a few writes a week.
  **10,000 weekly players is a few thousand writes a day**, well inside the free D1 allowance.
- **Storage:** an account is under 1 KB; a save is up to 64 KB (usually 2 to 5 KB). 100,000 accounts with saves is a few hundred MB.
- **Stripe, Apple and Google** take their own fees on sales; LOCKNET adds none.

## Privacy

What LOCKNET stores, and for how long:

| Data | Why | Kept |
|---|---|---|
| Handle (public) | Your account name; shown on the weekly leaderboard | Until you delete the account |
| Password hash (PBKDF2-SHA256, salted) | To log you in. The password itself is never stored | Until you delete the account |
| Login tokens (stored only as a hash) | To keep you logged in; at most 10 devices | 90 days, or until you log out |
| Cloud save: your profile (name, records, settings, notes), the story run and the daily run | To move your game between devices | Until you delete the account (it is overwritten on each upload) |
| Weekly scores (moves, hints, time) | The leaderboard | 8 weeks, or until you delete the account |
| Purchase records (platform, transaction id, product, expiry) | To grant and restore what you bought, and to stop a receipt being used twice | See below |
| Rate-limit counters | To stop guessing and abuse | About an hour. They hold only a hash of an address and a label, never the address |

**Not stored:** e-mail addresses, real names, payment details (Stripe, Apple and Google handle payments; LOCKNET never sees card numbers),
raw IP addresses, device ids. The player's `name` in the profile is whatever they typed (up to 12 characters) and lives only in their own cloud save.
Cloudflare itself sees requests (its own infrastructure logs); Workers logging is not turned on, and the Worker never logs request bodies, tokens,
passwords or receipts.

**Deletion (UK GDPR right to erasure).** `DELETE /v1/accounts/me` (User > LOCKNET > Delete account) erases, in one step, the account, its login tokens,
its cloud save and its weekly scores. **Purchase records are kept but cut loose from the account**: they hold only a platform transaction id and a
product id, no personal data. They are kept because deleting them would let a deleted account's receipt be used again for free hint tokens, and
because they are business records. Apple, Google and Stripe keep their own records of your purchases and are separate controllers.
Say this in the privacy policy.

Things the privacy policy and store listings need: that LOCKNET is optional; the table above; that Cloudflare (hosting), Stripe, Apple and Google are processors or
independent controllers; the deletion route; a contact address. There is **no password reset** (no e-mail is kept): say so at sign-up (the game does).

## Security notes

- All SQL uses bound parameters. Request bodies have size limits (16 KB by default, 64 KB for saves, 96 KB for scores, 1 MB for Stripe events).
- Passwords: PBKDF2-SHA256, 100,000 rounds (the most the Workers runtime allows; the count is stored with each hash so it can be raised), a fresh 16-byte salt each.
  A login for a handle that does not exist is checked against a dummy hash, so it takes as long as a wrong password and answers the same.
- Tokens are 32 random bytes, stored only as SHA-256, valid for 90 days. Login is limited to 8 wrong tries per 15 minutes per address and handle (a good login forgives them) and 40 per address.
- Signatures (Stripe HMAC, the RTDN key, Apple chain checks) are compared in constant time. Stripe events more than 5 minutes from now are refused, and
  Stripe's return address must be one of `ALLOWED_ORIGINS` (no open redirect).
- A receipt is a bearer credential: whoever holds a valid one can ask for the products on it. That is how all three stores work.
- The game sends passwords in capitals (the in-game keyboards only type capitals), so a password is the same on every device. Choose long ones.

## Open decisions

- **No password reset.** A lost password is a lost account. An optional recovery code shown at sign-up would be the BBS-style fix.
- **Hint tokens do not roam.** The server counts tokens bought, not tokens spent, so unspent paid tokens do not move to a new device with the cloud save (they
  are an entitlement, so they are never in the save). A `POST /v1/tokens/spend` call would make the account the source of truth.
- **Ranking** is moves, then hints, then first to post. A real speed-run board would need a time the server can trust (it cannot see the player's clock). Ranking by reported time instead is a one-line change in `server/src/challenge.ts`, at the price of an unverifiable tie-breaker.
- **Inactive accounts** are never deleted. Decide a retention rule (for example 24 months without login) and add it to the daily cleanup.
- **Apple grace periods** are not applied: access ends at the expiry date Apple reports.
- **Refunds on a device.** LOCKNET lists refunded products in `GET /v1/entitlements` (`revoked`), and the game removes them when it syncs. A device that never syncs keeps them, and a refunded *membership* runs out on the device's own end date. Apple and Google also take refunded purchases off the store account.
- **The purchase screens are not connected yet.** The shop (`src/ui/storePages.ts`, `src/billing.ts`) is another piece of work: it must call `/v1/stripe/checkout` and `/v1/purchases/verify` with the login token (and a `claimId` for hint packs), for LOCKNET purchases to exist at all. The service side is done and tested.
