# Billing: real payments

How DOSCAPE takes money, and what to set up by hand in the App Store, Google Play,
Stripe and the build. The code is done; the stores and keys are yours.

## How it fits together

The shop only ever talks to a `Billing` (`src/billing.ts`). Which one is chosen at
runtime, by channel (`src/billing/index.ts`):

| Channel (`VITE_CHANNEL`) | Billing | What happens |
|---|---|---|
| `ios` | `NativeBilling` | App Store, StoreKit 2 (`ios/App/App/StoreBillingPlugin.swift`) |
| `android` | `NativeBilling` | Google Play Billing 8 (`android/.../StoreBillingPlugin.java`) |
| `web` (default) | `StripeBilling` | Stripe Checkout page, run by the LOCKNET server |
| `steam`, `itch` | `NoBilling` | No purchase buttons: "Buy on the Steam / itch.io page". No hint packs. |
| any, with `VITE_PREVIEW_BILLING=1` (and always in `npm run dev`) | `PreviewBilling` | Free "Pay (PREVIEW)" button, no money |

Inside the iOS and Android apps the platform decides the channel, whatever
`VITE_CHANNEL` says, so a store app can never sell through the wrong door.

**The plugin.** TardiGeddon (`C:/Users/rchow/TardiGeddon`) sells its coin packs without
RevenueCat, using two small in-repo native plugins (`AppStorePlugin.swift`,
`PlayBillingPlugin.java`) plus server-side checking. DOSCAPE reuses that approach: no
third-party billing plugin or backend. The two plugins were adapted into one pair with
the same JavaScript interface (`src/billing/nativePlugin.ts`) and extended for
subscriptions, consumables and restore. Apple needs StoreKit 2 and Play needs Billing
Library 7 or newer; the Android plugin uses 8.0.0.

### A purchase, step by step

1. The store's payment sheet opens (Apple, Google) or the player is sent to Stripe.
2. The store returns proof: Apple's signed transaction (JWS), Google's purchase token,
   or Stripe's Checkout Session id.
3. The client sends it to the LOCKNET server (`POST /v1/purchases/verify`,
   `src/billing/verify.ts`). The server checks it with Apple, Google or Stripe and replies
   with the grants: owned product ids, the membership `until` (from the verified expiry,
   never "+30 days"), and tokens.
   For a hint pack the client first makes a **random claim id**, writes it to the local ledger
   under the store transaction id, and sends it with the check: the server delivers the tokens to that
   one claim (a retry with the same claim repeats them; any other claim gets none).
4. The client applies the grants (`applyGrants` in `src/entitlements.ts`) and saves.
5. Only then is the purchase finished with the store: a hint pack is consumed, anything
   else is acknowledged. If the app dies before this, the store hands the purchase back
   at the next start (`recover()`), and a local receipt ledger stops tokens being granted twice.

**Server 4xx:** an error is shown, nothing is granted and the purchase is not finished
(so it is not lost; contact support or Restore).
**Server unreachable or `VITE_LOCKNET_URL` unset:** native purchases are granted from
the store's own transaction, a warning is logged and the receipt is marked `unverified`
in the ledger. Stripe is unavailable: "ONLINE ORDERS ARE DOWN".

The store's own localized price replaces the catalog price in the shop as soon as the
store answers; until then, or for any product the store does not list, the catalog price
shows.

### Client contract with the LOCKNET server

Base URL: `VITE_LOCKNET_URL` (no trailing slash needed).

- `POST /v1/purchases/verify` body `{ platform: 'apple'|'google'|'stripe', productId, transaction, accountId?, claimId? }`
  where `transaction` is the Apple JWS, the Google purchaseToken or the Stripe Checkout
  Session id, and `claimId` (hint packs only) is a random id the client made and stored first.
  `200 { ok: true, grants: { owned: string[], member: { plan: 'monthly'|'yearly', until: number } | null, tokens: number }, transactionId, attached, delivery }`
  or `4xx { ok: false, error }`. `tokens` is what this one transaction adds **to this claim**: the first
  `claimId` the server sees for the purchase gets them, the same `claimId` again gets them again (a lost reply), any other
  gets `0` and `delivery: 'already_delivered'` (`delivery` is also `delivered`, `repeated`, `account_only`, `none`).
  `attached` says the purchase is now in the signed-in account's record.
- `POST /v1/purchases/claim` body `{ purchaseId, claimId }` (login required): collect a hint pack the account bought and
  never received. `200 { ok: true, purchaseId, productId, grants: { owned: [], member: null, tokens }, delivery }`, same rule as above.
- `POST /v1/stripe/checkout` body `{ productId, accountId?, returnUrl }` -> `{ url }`.
  Stripe sends the player back to
  `<returnUrl>?checkout=success&product=<id>&session_id={CHECKOUT_SESSION_ID}`, or
  `<returnUrl>?checkout=cancel` if they back out. The server builds both with Stripe's
  `{CHECKOUT_SESSION_ID}` template (`server/src/returnUrls.ts`) and `tests/stripeReturn.test.ts`
  feeds those addresses to `StripeBilling.handleReturn`, so the two halves cannot drift apart.
  (`product` is a convenience: the server checks the session's own product against it.)
- `POST /v1/stripe/portal` body `{ returnUrl, sessionId? }` -> `{ url }`: Stripe's customer portal for the caller's web membership (cancel, change card, invoices).
  The server finds the membership by the login (`Authorization: Bearer`), or, for one bought signed out, by `sessionId` (the Checkout Session id of the membership receipt):
  a membership that belongs to an account opens only for a login as that account. `404 no_subscription` when there is no Stripe membership
  (it may be an App Store or Google Play one). `POST /v1/stripe/checkout` answers `409 already_member` to a signed-in account that already holds a Stripe subscription that is not revoked (whatever its recorded end), and `DELETE /v1/accounts/me` answers `409 active_subscription` while one is still billing: cancel it with Manage membership first.
- `GET /v1/entitlements` with `Authorization: Bearer <session token>` -> `{ owned, member, tokens, revoked, undelivered }`
  (the client also accepts the grants inside `{ grants }`). `tokens` is the total ever bought, for information: it is never added to a
  wallet. `undelivered: [{ purchaseId, tokens }]` lists hint packs paid for and never delivered; the game collects them
  with `POST /v1/purchases/claim` in *Sync purchases*, at login and in *Restore purchases* (`src/locknet/collect.ts`).

**Sync purchases is authoritative for a membership.** *Restore purchases* only ever extends a membership. *Sync purchases* (and login)
treat the LOCKNET account's record as the authority on what it sold: if the account says no membership or a shorter one, the device
takes that, unless the device's own store receipts vouch for more (a subscription bought while signed out, or never attached to
the account). Each membership receipt in the local ledger carries its last verified end (`until`) and the account that holds it
(`acct`, from `attached: true` in the verify reply); `storeMembership` in `src/billing.ts` reads them.

Sign-in is not part of this change: when LOCKNET accounts exist, call
`setSessionProvider(() => ({ accountId, token }))` from `src/billing/verify.ts`.

## Products

Ids are permanent once released and are the same on Apple, Google and Stripe. UK prices
include VAT. These are the owner's current choice.

| Product id | Type | Price | Note |
|---|---|---|---|
| `disk02` `disk03` `disk04` `disk05` | Non-consumable | £2.99 | Story disks. `disk04`/`disk05` are "soon": create them now or when released |
| `pack01` `pack02` | Non-consumable | £3.99 | PANES game packs (`pack02` soon) |
| `boxset` | Non-consumable | £9.99 | Every disk and pack out now |
| `hints_10` | **Consumable** | £1.49 | 10 hint tokens. Not on Steam or itch.io |
| `hints_50` | **Consumable** | £2.99 | 50 hint tokens. Not on Steam or itch.io |
| `locknet_monthly` | Auto-renewing subscription, 1 month | £1.99 / month | Subscription group `LOCKNET` |
| `locknet_yearly` | Auto-renewing subscription, 1 year | £14.99 / year | Same group `LOCKNET` |
| `theme_mainframe` `theme_plasma` `theme_paper` | Non-consumable | £1.49 each | Screen themes |
| `fx_crt` | Non-consumable | £1.49 | CRT glass |
| `clicks_spring` `clicks_typewriter` | Non-consumable | £1.49 each | Keyboard sounds |
| `boot_1995` `boot_286` | Non-consumable | £1.49 each | Boot screens |
| `retro_pack` | Non-consumable | £3.99 | Every cosmetic |
| `supporter` | Non-consumable | £4.99 | Badge and credits |

`disk01` is free and is not a product.

**Margin warning.** Singles at £0.99 were too thin after fees, so they are £1.49 (decided December 2026). A rough
estimate, not tax advice: £0.99 includes 20% VAT, leaving about £0.83. Apple and Google
take 15% under their small-business programmes (30% otherwise), leaving about £0.70, or
about £0.58 at 30%. Stripe UK cards cost about 1.5% + 20p, so a £0.99 web sale loses
roughly a fifth to fees before VAT. Consider £1.29 or £1.49 for singles, or push people
to `retro_pack`, `hints_50` and the Box Set. Changing a price later is easy; ids are not.

## App Store Connect (iOS)

Prerequisites: the **Paid Applications Agreement** signed, and banking and tax details
complete (Business). Without them products stay "Missing Metadata" and the sandbox
returns nothing.

1. App -> **Monetization -> In-App Purchases -> +**. Create every non-consumable and both
   consumables from the table, with the exact Product ID, a reference name, a price
   (Price Schedule: United Kingdom, then let Apple convert the rest, or set each), a
   localized display name and description, and a review screenshot of the shop page.
   Type: **Non-Consumable** for disks, packs, box, cosmetics, retro pack, supporter;
   **Consumable** for `hints_10` and `hints_50`.
2. App -> **Subscriptions -> Create Subscription Group** named `LOCKNET`. Inside it add
   `locknet_monthly` (1 month, £1.99) and `locknet_yearly` (1 year, £14.99). Order the
   group levels with yearly above monthly so changing plan is an upgrade. Add a group
   display name, localization and a review screenshot.
3. Submit the products with a build for review the first time (they must be attached to
   an app version).
4. Xcode -> App target -> **Signing & Capabilities -> + Capability -> In-App Purchase**.
5. Server side (not in this repo's client): create an **In-App Purchase key** (Users and
   Access -> Integrations -> In-App Purchase) for the LOCKNET server to verify
   transactions with the App Store Server API.

Restore: the shop's **Restore purchases** button calls `AppStore.sync()` and reads
`Transaction.currentEntitlements`, as Apple requires for non-consumables and subscriptions.

## Google Play Console (Android)

Prerequisites: a merchant (payments) profile, and a build containing the billing
permission uploaded to at least the Internal testing track (products cannot be created
until then). The manifest and `com.android.billingclient:billing:8.0.0` are already in
the Android project.

1. App -> **Monetize with Play -> Products -> In-app products -> Create product**. Create
   every non-consumable and both hint packs with the exact Product ID, name, description,
   status Active and the price (£ for United Kingdom, convert the rest). Google has no
   "consumable" flag: the app consumes `hints_10` and `hints_50` after granting them,
   which is what makes them buyable again.
2. App -> **Products -> Subscriptions -> Create subscription**: `locknet_monthly` with
   one auto-renewing base plan billed every 1 month at £1.99, and `locknet_yearly` with
   one auto-renewing base plan billed every 1 year at £14.99. Use exactly one base plan
   per subscription (the app uses its first offer). Activate the base plans.
3. Server side: create a service account with access to the Play Developer API
   (Setup -> API access -> grant it Financial data and Orders permissions) for the
   LOCKNET server to check purchase tokens.
4. Add yourself under **Setup -> License testing** to buy for free in test.

## Stripe (web)

Stripe is run by the LOCKNET server; the client holds no key. **The owner's walkthrough, from creating the account to going live, is
`docs/STRIPE-SETUP.md`.** In short:

1. Create the Stripe account (UK, EVCV Limited) and work in **test mode** first.
2. `npx tsx scripts/stripe-setup.ts --webhook-url https://<locknet address>` makes one Product per product id (Stripe id `doscape_<product id>`,
   metadata `product_id` and `app=doscape`) with a GBP Price (`lookup_key` = the same id, tax inclusive, recurring monthly / yearly for the two memberships), the webhook
   endpoint for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `charge.refunded` and `charge.dispute.created`, and the Customer Portal (members can cancel). It reads
   the prices from `src/catalog.ts`, can be run again safely, and prints the `STRIPE_PRICES` setting and the webhook signing secret.
3. Tax: `STRIPE_TAX_MODE` on the Worker is `managed_payments`, `stripe_tax` or `none` and **must be set when the key is a live one** (the Worker refuses to sell otherwise): see `docs/STRIPE-SETUP.md`, "Tax and VAT". `npx tsx scripts/stripe-setup.ts --check --tax-mode <mode>` proves, with a test key, that Stripe accepts the checkout that mode sends.
4. Checkout asks the buyer to confirm "deliver now, I lose my right to cancel" (terms of service checkbox; the Terms of Service URL must be set in
   Stripe's public details). Not used with Managed Payments, where Stripe is the seller.
5. A member of the web build changes or cancels their membership with **Manage membership** (the Customer Portal), never by buying again.

## Environment variables

Client (build time, in `.env.production` or the CI environment, never secrets):

| Variable | Used for |
|---|---|
| `VITE_LOCKNET_URL` | Base URL of the LOCKNET server, e.g. `https://locknet.example.com`. Unset: native purchases are granted unverified, Stripe is unavailable |
| `VITE_CHANNEL` | `web` (default), `steam` or `itch`. Not needed for the phone apps |
| `VITE_PREVIEW_BILLING` | `1` keeps the free preview (dev and test builds only). Never set it in a release |

Server (set on the LOCKNET server, see its own docs for exact names): the Stripe secret
key and webhook secret (and the plain settings `STRIPE_PRICES`, `STRIPE_TAX_MODE`, `STRIPE_PORTAL_CONFIG`), the App Store Server API key (key id, issuer id, `.p8`) and bundle
id `com.evcvstudios.doscape`, and the Google service account JSON with package name
`com.evcvstudios.doscape`. None of these belong in this repository.

## Build steps

```
VITE_LOCKNET_URL=https://locknet.example.com npm run app:build   # builds the web code and runs cap sync
npm run app:ios        # Xcode; add the In-App Purchase capability once
npm run app:android    # Android Studio
```

`cap sync` works offline. The iOS native files (`StoreBillingPlugin.swift`,
`ViewController.swift`) are already in the Xcode project; `Main.storyboard` points at
`ViewController`, which registers the plugin. For the CI workflows set
`VITE_LOCKNET_URL` as a repository variable.

Steam and itch.io: `VITE_CHANNEL=steam npm run build`. The Steam SDK is not integrated;
`storefrontOwnedProducts` in `src/billing/none.ts` is the marked stub where DLC
ownership will be read.

## Sandbox testing

**iOS.** App Store Connect -> Users and Access -> Sandbox -> add a Sandbox Apple Account.
On the device: Settings -> Developer -> Sandbox Apple Account (or sign in when prompted
at the first purchase). Install a TestFlight or Xcode build, buy something, cancel
and buy again, check **Ask to Buy** behaviour with a child sandbox account (the shop shows
"ORDER PENDING" and delivers it when approved). Subscriptions renew every few minutes in
the sandbox. For quick local work, an Xcode StoreKit configuration file also works.

**Android.** Upload a build to Internal testing, add your Google account as a tester and
under License testing. Install from the Play link (not a sideloaded APK). Test cards:
"Test card, always approves" and "always declines"; "slow test card" produces a pending
purchase.

**Stripe.** Test mode, card `4242 4242 4242 4242`, any future date, any CVC; `4000 0000 0000 9995`
declines. Run `stripe listen --forward-to <server>/<webhook path>` for webhooks. After
paying you land on the game with `?checkout=success&session_id=cs_test_...` and the
delivery message shows.

**What to check each time:** the price shown is the store's own; the item appears; Erase
all data then Restore purchases brings non-consumables and membership back but never
tokens that were already delivered; buying a hint pack twice adds twice; a pack paid for on the
web whose page was closed before the return shows up once under Sync purchases (and a second
device gets nothing); killing the app right after paying (before the "DELIVERED" screen)
still delivers on the next start without granting twice;
turning the server off gives "ONLINE ORDERS ARE DOWN" on the web and unverified local
grants in the apps.

## Open points

- ~~Stripe memberships: "Add more time" would start a second subscription.~~ Decided: on the web a member sees **Manage membership**
  (Stripe's Customer Portal) instead, and the server refuses a second membership for a signed-in account with `409 already_member`. A member who
  bought signed out can still be sent to the portal (by the receipt's Checkout Session id). Not solved: someone signed out on a new device who
  has lost the receipt can still buy a second membership; they sign in to LOCKNET first (Restore) and the shop then knows.
- Stripe tax: choose `STRIPE_TAX_MODE` and register for VAT where needed before taking live payments (`docs/STRIPE-SETUP.md`).
- A purchase the server rejects stays unfinished with the store (it will be offered
  again on each start and ignored). A refund-before-grant is the usual cause.
- Steam: LOCKNET membership and DLC mapping need a decision (a Steam subscription is not
  possible, so members may need to sign in to a LOCKNET account instead).
