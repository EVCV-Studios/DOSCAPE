# Stripe setup: taking card payments in the browser

For the owner. From no Stripe account to real money, in order. The code is done: the game's shop talks to the LOCKNET Worker, the
Worker talks to Stripe, and `scripts/stripe-setup.ts` fills the Stripe account for you so you do not click 17 products together by hand.
How the pieces fit is in `docs/BILLING.md`; the Worker itself is in `docs/LOCKNET.md`.

Do the stages in order. **Stages 1 to 7 use test mode: no real card is charged.** Stage 8 is the switch to live.

| Stage | You |
|---|---|
| 1 | Make the Stripe account (EVCV Limited) |
| 2 | Fill in the account settings the checkout depends on |
| 3 | Decide who handles VAT (Managed Payments, Stripe Tax or neither) |
| 4 | Run the setup script in test mode |
| 5 | Deploy a **test** LOCKNET Worker and give it the secrets |
| 6 | Point a Pages preview of the game at it |
| 7 | Buy things with test cards |
| 8 | Do it all again for live |

---

## 1. Make the Stripe account

1. <https://dashboard.stripe.com/register>: sign up with the business email (not a personal one: Stripe emails about disputes and tax here). Country: **United Kingdom**.
2. Dashboard → **Activate your account** (you can do the next stages before it is approved; live payments need it). Answer for the company:
   - Business type: **Company** (limited company). Legal name **EVCV Limited**, the Companies House number, the registered office address and the date of incorporation exactly as Companies House shows them.
   - Industry: software / digital goods ("video games"). Website: `https://playdoscape.com`. Product description: "A text adventure escape-room game played in the browser and on phones. We sell story disks, game packs, cosmetics, hint tokens and a membership, all delivered digitally."
   - Your own details as director / the person who owns 25% or more: legal name, home address, date of birth. Stripe verifies identity (passport or driving licence photo) as the UK law requires. This is you, entered by you, on Stripe's site.
   - Bank account: the company's **GBP business account** (sort code and account number). Payouts go here.
   - Statement descriptor (what appears on a card statement): `DOSCAPE` (max 22 characters; "EVCV DOSCAPE" is fine too). Support phone or email: `support@playdoscape.com`.
3. Turn on two-step sign-in for your Stripe login (**Settings → Personal details → Security**).

Everything below works in **test mode** (the "Test mode" / "Sandbox" switch at the top of the dashboard) before the account is activated.

## 2. Account settings the checkout depends on

All in the dashboard, in **test mode first** (test and live have separate settings: repeat each in live at stage 8).

1. **Settings → Business → Public details** (<https://dashboard.stripe.com/settings/public>):
   - **Terms of service URL: `https://playdoscape.com/legal/terms-of-service`**
   - **Privacy policy URL: `https://playdoscape.com/legal/privacy-policy`**
   - Support email `support@playdoscape.com`, website `https://playdoscape.com`.

   **The Terms of Service URL is not optional.** Checkout shows a tick box ("I want my order delivered straight away, and I understand that I lose my right to cancel once it is delivered. I agree to the Terms of Service") because the UK Consumer Contracts Regulations need it for instant digital content, and our own Terms (section 5.2.2) promise it. Stripe refuses to make a session with that box if this URL is missing: the shop then says "NOT ORDERED" and `wrangler tail` shows the reason.
2. **Settings → Payments → Payment methods**: leave cards, Apple Pay and Google Pay on. (Wallets work on `playdoscape.com` once the domain is verified under **Settings → Payments → Apple Pay → Web domains**: add `playdoscape.com`. Optional but converts better.)
3. **Settings → Customer emails** (<https://dashboard.stripe.com/settings/emails>): turn on **Successful payments** (receipts) and **Refunds**. Not used with Managed Payments (Stripe sends those itself).
4. **Settings → Branding**: logo, icon, a colour (the DOS green or amber). It appears on Checkout, receipts and the customer portal.
5. **Settings → Billing → Subscriptions and emails**: turn on **Send emails about upcoming renewals** (the UK subscription rules expect a reminder before a yearly renewal) and failed-payment emails ("Smart Retries" on).

Check: **Developers → API keys** shows a *Publishable* and a *Secret* test key. You need the secret one (`sk_test_...`) in stage 4. Never paste it in chat, a file or the repository.

## 3. Tax and VAT: choose how it is handled

The shop's prices already say "£2.99 including VAT". The Worker's `STRIPE_TAX_MODE` setting says who actually works the tax out. **With a live Stripe key it must be set, "none" included**: left empty, the Worker refuses to sell (503) so the decision cannot be forgotten. (With a test key empty means "none".) This is the one decision in this document that costs money or carries legal risk, so read it properly. **None of this is tax advice: have your accountant confirm it before live payments.**

| `STRIPE_TAX_MODE` | What happens | Needs |
|---|---|---|
| `managed_payments` | Stripe becomes the **seller of record**: it calculates, collects, files and pays the tax in 80+ countries, handles fraud and disputes, and sends the receipts. | Stripe has to approve your account for it. +3.5% per sale. |
| `stripe_tax` | You stay the seller. Checkout calculates tax with Stripe Tax; **you** register for VAT in each place you must, and file the returns. | Stripe Tax switched on and your VAT registrations entered. Extra Stripe Tax fees. |
| `none` | Prices are final, nothing is calculated. You must write it in yourself: it is never the default for live. | Only right if you are **not** required to charge VAT anywhere you sell. |

### Recommendation: use Managed Payments if Stripe lets you, and fall back to Stripe Tax

Facts from Stripe's own documentation (read 18 December 2026; Stripe changes these pages, so re-read before you rely on them):

- **A UK business is eligible.** "GB" is in the list of supported business locations. It is access by an **eligibility review** ("Stripe determines access to Managed Payments based on an eligibility review that considers factors such as business type and geography"), so you apply and Stripe decides. ([Managed Payments eligibility](https://docs.stripe.com/payments/managed-payments/eligibility))
- **Digital games are exactly what it is for.** It lists software and video games as supported, with product tax codes for downloaded games with permanent rights (`txcd_10201000`) and conditional-on-subscription rights (`txcd_10201002`). The setup script puts those codes on every product. It must be a direct Checkout integration in `payment` or `subscription` mode (it is), not Connect. ([eligibility](https://docs.stripe.com/payments/managed-payments/eligibility))
- **It removes the tax registrations.** Stripe "calculates and collects tax based on product classification and customer location, then files and remits payments to the relevant tax authorities", in more than 80 countries including the UK, the EU, the US and Canada. For customers in other countries you stay responsible. ([how it works](https://docs.stripe.com/payments/managed-payments/how-it-works), [tax coverage](https://docs.stripe.com/payments/managed-payments/tax-compliance))
- **Price: +3.5% per successful transaction** on top of normal Stripe fees, no setup fee or minimum. ([Stripe pricing page](https://stripe.com/managed-payments))
- **Cost of the trade:** on a £2.99 disk that is about 10p extra. On a £1.49 cosmetic it is about 5p. Compare it with the alternative below.

Why I recommend it for EVCV: a UK company selling digital content to anyone in the world is, as I understand the rules, required to charge and pay VAT to **the EU member states' tax authorities for every EU consumer sale from the first pound** (non-EU businesses have no small-seller threshold for digital services), on top of UK VAT once you pass the UK registration threshold, and sales tax in some US states over time. Doing that yourself means registering in the EU's "non-Union OSS" scheme, tracking thresholds elsewhere and filing returns. Managed Payments turns all of that into one line on the Stripe fee. The web shop is the smallest of your sales channels (Apple and Google are already the seller of record on the phone apps), so a flat extra 3.5% to not think about tax is reasonable.

What changes for players and for you under Managed Payments (all from Stripe's docs):

- Customers see **Onelink** as the seller ("Sold through Onelink"), receipts and invoices come from Onelink, and the card statement reads `LINK.COM* DOSCAPE`. A checkout on a custom domain is not supported.
- **Adaptive Pricing is always on**: players outside the UK see the price in their own currency. You are still paid in GBP, at Stripe's conversion.
- Stripe handles disputes itself and **may refund within 60 days** if you do not answer product questions within 48 hours. Keep `support@playdoscape.com` answered.
- The "I lose my right to cancel" tick box is **not allowed** (custom checkout text is not supported); Stripe says it applies "regional cooling off periods where required". Our Terms 5.2.2 then needs your solicitor's eye: ask whether the Stripe flow is enough.
- Stripe controls the payment methods shown. You cannot create subscriptions outside Checkout (we do not).
- The Customer Portal still works for members ("Manage membership").

**How to turn it on:** dashboard → <https://dashboard.stripe.com/settings/managed-payments> → apply. When Stripe approves, on the Worker set `STRIPE_TAX_MODE = "managed_payments"` and redeploy. (The code sends `managed_payments[enabled]=true` and leaves out every parameter Stripe forbids with it.) Managed Payments needs Stripe API version 2025-03-31.basil or later: an account made now is already on a newer one.

**I could not test this part**: there is no Stripe account here. The parameter shapes follow Stripe's documentation; run the stage 7 test run with `managed_payments` on, in test mode, before you trust it.

### If Stripe does not approve Managed Payments: Stripe Tax

1. Dashboard → **Settings → Tax** (<https://dashboard.stripe.com/settings/tax>) → set your **head office address** (EVCV's registered office) and **Product tax code** default `txcd_10201000` if asked (the script has already put the right code on each product).
2. **Registrations**: add your UK VAT registration number once you have one, and the EU OSS (non-Union) registration. Stripe Tax *calculates* and *monitors thresholds*; **you or a partner register and file**.
3. Set `STRIPE_TAX_MODE = "stripe_tax"` on the Worker. Prices stay tax inclusive: Stripe works out how much of £2.99 is VAT.
4. Do not turn it on before you are registered anywhere that needs it: Stripe will otherwise calculate £0 tax everywhere.

### Only if your accountant says you owe no VAT anywhere

`none`. This is the right setting for **testing**, and for a company genuinely below every threshold that sells only inside the UK, which is not the case for a game that anyone in the world can open.

## 4. Run the setup script (test mode)

You need Node 22 (you have it: the game builds with it). Open **PowerShell** in the project folder (`C:\Users\rchow\OneDrive\Desktop\GUESSING GAME`).

First look at what it would do. With no key it plans against an empty account and calls nothing:

```powershell
npx tsx scripts/stripe-setup.ts --webhook-url https://locknet-test.playdoscape.com --dry-run
```

(`npx tsx` downloads a small helper the first time and does not change `package.json`.) The webhook address is the **test** Worker you will make in stage 5: choose its name now. Any `https://` address works for the plan; Stripe only needs it to be reachable when events are sent.

Now the real run. The key goes in the environment for this one window only, and is removed afterwards:

```powershell
$env:STRIPE_SECRET_KEY = Read-Host "Paste your TEST secret key (sk_test_...)"
npx tsx scripts/stripe-setup.ts --webhook-url https://locknet-test.playdoscape.com
Remove-Item Env:STRIPE_SECRET_KEY
```

`Read-Host` keeps the key off the screen history of the command line. The script refuses a key starting `sk_live_` unless you add `--live`, and refuses a `pk_` key.

It creates, for each product in `src/catalog.ts` that is on sale: a Stripe **Product** with the id `doscape_<product id>` (so it cannot clash with another game's products in the same Stripe account) and metadata `product_id` and `app=doscape`, with a **GBP price including VAT** (`lookup_key` = the same `doscape_...` id), recurring monthly (£1.99) and yearly (£14.99) for `locknet_monthly` and `locknet_yearly`. Products marked "soon" (`disk03`, `disk04`, `disk05`, `pack02`) are skipped; add `--all` to create them now. It registers the **webhook endpoint** for the seven events the Worker handles, and sets up the **Customer Portal** (cancel at period end, change card, see invoices).

At the end it prints, **once**:

```
STRIPE_PRICES = '{"boxset":"price_...","disk02":"price_...", ...}'
STRIPE_PORTAL_CONFIG = "bpc_..."

WEBHOOK SIGNING SECRET (shown only this once ...)
  whsec_...
```

- Copy the two settings lines somewhere safe for stage 5 (they are not secret).
- **Copy the `whsec_` secret now.** Stripe only reveals it when the endpoint is created. If you lose it, rerun with `--new-webhook-secret` (it recreates the endpoint) or use the dashboard: **Developers → Webhooks → the endpoint → Signing secret → Reveal**.

The script only ever changes things that carry `app=doscape`. If a product or price with one of its ids already exists without that mark (or a product was deleted, which Stripe never lets you reuse) it stops before changing anything and says which; `--id-prefix other_` picks different ids. (The Worker never looks at the Stripe product id or lookup key: it maps product id to price id with `STRIPE_PRICES` and reads the product id from the checkout's metadata, so the naming is free.)

Running it again is safe: it compares first and changes only what differs (a price change in `src/catalog.ts` makes a new price and retires the old one; the new id is printed in `STRIPE_PRICES`, so paste it again). Every run with a key also prints `STRIPE_PRICES`, so you can always get it back.

**Prove that Checkout will open, before any customer does.** With the tax mode you intend to use:

```powershell
$env:STRIPE_SECRET_KEY = Read-Host "Paste your TEST secret key (sk_test_...)"
npx tsx scripts/stripe-setup.ts --check --tax-mode managed_payments   # or stripe_tax, or none
Remove-Item Env:STRIPE_SECRET_KEY
```

It asks Stripe for a throwaway **test** Checkout Session of each kind (a one-off and a membership) with exactly the parameters the shop sends, then expires them. `FAILED` lines quote Stripe's reason: a missing Terms of Service URL (stage 2), Managed Payments not approved yet (stage 3), a price that is missing (rerun the setup). It refuses a live key. Run it again in live mode's own way at stage 8 by repeating the test-mode run-through there (it cannot make sessions with a live key).

Check: dashboard → **Product catalogue** lists the products with prices "£2.99 incl. tax", and **Developers → Webhooks** shows one endpoint with seven events.

## 5. Deploy a test LOCKNET Worker

Real LOCKNET refuses test purchases (`ACCEPT_TEST_PURCHASES = "false"`) so a free test card can never unlock anything real. So test with a **second Worker with its own database**; live gets the real one in stage 8. Full background: `docs/LOCKNET.md`, "Deploying". In PowerShell:

```powershell
cd server
npm ci
npx wrangler login
npx wrangler d1 create locknet-test        # prints a database_id
Copy-Item wrangler.toml wrangler.test.toml  # git ignores this file: the real database_id stays on your machine
```

Edit `server/wrangler.test.toml` (never commit a real id; this file stays on your machine):

```toml
name = "locknet-test"
database_name = "locknet-test"
database_id = "<the id wrangler printed>"
# [vars]
ALLOWED_ORIGINS = "https://playdoscape.com,https://<your-pages-project>.pages.dev,http://localhost:5173"
ACCEPT_TEST_PURCHASES = "true"
STRIPE_TAX_MODE = "none"            # or "managed_payments" / "stripe_tax" to rehearse that
SITE_URL = "https://playdoscape.com"   # the Terms link in the checkout tick box (this is also the default)
STRIPE_PRICES = '<the line the script printed>'
STRIPE_PORTAL_CONFIG = "<the bpc_ the script printed>"
APPLE_BUNDLE_ID = "com.evcvstudios.doscape"
GOOGLE_PACKAGE_NAME = "com.evcvstudios.doscape"
RELEASED_PRODUCTS = "disk02,pack01"      # what is really out
```

(`ALLOWED_ORIGINS` also controls where Stripe may send a buyer back to, so it must contain the page the game runs on. `<your-pages-project>.pages.dev` is the preview address from `docs/DEPLOY.md` stage 3.)

Then:

```powershell
npx wrangler d1 migrations apply LOCKNET_DB --remote --config wrangler.test.toml
npx wrangler secret put STRIPE_SECRET_KEY     --config wrangler.test.toml   # paste sk_test_... (see below)
npx wrangler secret put STRIPE_WEBHOOK_SECRET --config wrangler.test.toml   # paste the whsec_ from stage 4
npx wrangler deploy --config wrangler.test.toml
```

Put it on the address you gave the script: Cloudflare dashboard → **Workers & Pages → locknet-test → Settings → Domains & Routes → Add → Custom domain → `locknet-test.playdoscape.com`** (playdoscape.com is already on your Cloudflare account, so it just works).

**Which key does the Worker use?** The simplest correct answer for the test Worker is the same test secret key. For live, make a **restricted key** (Developers → API keys → Create restricted key) with: *Checkout Sessions: Write*, *Customer portal: Write*, *Customers: Read*, *Subscriptions: Read*, *Invoices: Read*, *PaymentIntents: Read*, *Charges: Read*. If a feature fails after switching to the restricted key, `npx wrangler tail --config ...` prints Stripe's complaint (type, code and message, never a key or card detail) and the missing permission is named there.

Check: `https://locknet-test.playdoscape.com/v1/health` shows `{"ok":true,"service":"locknet"}`. In Stripe: **Developers → Webhooks → your endpoint → Send test webhook** (pick `charge.refunded`) answers `200`.

## 6. Make the game talk to it

The game only offers web payments when it knows where LOCKNET is (`VITE_LOCKNET_URL`). In Cloudflare: **Workers & Pages → the Pages project → Settings → Variables and Secrets**.

1. Add `VITE_LOCKNET_URL` = `https://locknet-test.playdoscape.com` to the **Preview** environment only (not Production yet).
2. In a pull request, add the same address to `connect-src` in `site/public/_headers`, in **both** policies (`docs/DEPLOY.md`, stage 3): the browser blocks calls to any address not listed there. Without this the shop says "ONLINE ORDERS ARE DOWN" and the browser console shows a Content-Security-Policy error. Stripe's own pages need nothing: the game just navigates to them.
3. Open the preview deployment's `https://<hash>.<project>.pages.dev/play/` (a preview build of any branch: **Deployments → Preview → Visit**). The Preview deployment must be rebuilt after changing a variable (**Retry deployment**).

## 7. Test run-through (test cards)

Test cards, any future expiry, any 3 digits, any postcode:

| Card | Result |
|---|---|
| `4242 4242 4242 4242` | Pays |
| `4000 0025 0000 3155` | Asks for the 3-D Secure check (pass it with "Complete") |
| `4000 0000 0000 9995` | Declined (insufficient funds) |

Go through each, and tick them off:

1. **Hint pack.** Start the game → mail order → hint tokens → 10 tokens → Order → Pay now. Stripe's page opens showing "DOSCAPE: Hint Pack (10 hint tokens)", £1.49, and (not Managed Payments) the "deliver now / lose my right to cancel" tick box. Pay with `4242...`. You land back in the game on the DELIVERED screen with 10 tokens. Reload the page: no second delivery.
2. **Disk.** Buy `THE SEWERS` (disk 2): it shows as owned; Erase all data in settings, then **Restore purchases** (sign in to a LOCKNET account first) brings it back.
3. **Membership.** Buy `LOCKNET MONTHLY` while signed in to a LOCKNET account. Back in the game, the membership page says MEMBER until a date a month away. Open the plan again: it now says **Manage membership**, not "Add more time". Choose it: Stripe's customer portal opens; **Cancel subscription** works; **Return** brings you back to the game. The membership stays until the paid month ends.
4. **Declines and backing out.** Pay with `4000 0000 0000 9995`: Stripe says it was declined and nothing is delivered. Press the back arrow on the Stripe page: you return to the game with "The payment was cancelled. Nothing was charged."
5. **Refund.** Dashboard → Payments → the hint pack payment → **Refund**. Within a minute the Worker marks it refunded (`wrangler tail` shows the webhook; or in the game **Sync purchases**). Refund the disk and the membership too: they leave the account's record.
6. **Webhook health.** Developers → Webhooks → your endpoint → **Event deliveries** shows `200` for each event. A `400 bad_signature` means the `whsec_` secret in the Worker does not match the endpoint (stage 5). A `503 not_configured` means a secret is missing.
7. **Close the tab on the Stripe page after paying** (before it redirects) and open the game later: **Sync purchases** delivers the hint pack once (the webhook recorded it).
8. **Delete account while subscribed.** In the game: LOCKNET account → delete account. It must refuse ("cancel it first"). Cancel in Manage membership, wait for the portal to confirm (the membership runs to the end of the paid month; the account can be deleted once Stripe has told the Worker the subscription is over), then deleting works.
9. **Two devices / signed out.** Buy a membership while signed out: Manage membership still works on that device (it sends the receipt's session id).

If something fails: `npx wrangler tail --config wrangler.test.toml` while you repeat it.

| What you see | Cause |
|---|---|
| Shop says "ONLINE ORDERS ARE DOWN" | `VITE_LOCKNET_URL` unset in that build, the address missing from `connect-src`, or the Worker is down |
| `NOT_AVAILABLE` when ordering a product | the product id is missing from `STRIPE_PRICES` (a "soon" one, or the line was not pasted) |
| Checkout will not open; the tail says a terms of service URL is needed | stage 2 step 1: set the Terms of Service URL |
| `BAD_RETURN_URL` | the game's address is not in `ALLOWED_ORIGINS` |
| Paid, but the game says `TEST_PURCHASE_NOT_ACCEPTED` | `ACCEPT_TEST_PURCHASES` is `false` on a Worker that has test keys |
| Webhook `400 bad_signature` | wrong `STRIPE_WEBHOOK_SECRET` for that endpoint (test and live have different ones) |
| Manage membership: "NOT BOUGHT ON THE WEB" | that membership came from the App Store or Google Play, or you are signed out and have no web membership receipt |
| Portal fails with `stripe_error` | the portal is not set up in that mode: run the script again; or the restricted key lacks *Customer portal: Write* |

## 8. Go live

Only when stage 7 passes, and the account is **activated** (stage 1) with the **VAT choice made** (stage 3).

1. Dashboard: switch off test mode. Repeat **stage 2** in live mode (Terms URL, branding, emails, wallets), and the VAT setup for live (**Managed Payments approval, or Stripe Tax registrations**).
2. Rerun the script with the **live** key and the live Worker's address (the one in `docs/LOCKNET.md`, say `https://locknet.playdoscape.com`):

   ```powershell
   $env:STRIPE_SECRET_KEY = Read-Host "Paste your LIVE secret key (sk_live_...)"
   npx tsx scripts/stripe-setup.ts --webhook-url https://locknet.playdoscape.com --live --dry-run
   npx tsx scripts/stripe-setup.ts --webhook-url https://locknet.playdoscape.com --live
   Remove-Item Env:STRIPE_SECRET_KEY
   ```

   It prints live price ids and a **live** `whsec_`. Test ids do not work in live mode and the other way round.
3. Production Worker (`server/wrangler.production.toml`, `docs/LOCKNET.md`): `ALLOWED_ORIGINS = "https://playdoscape.com,capacitor://localhost,https://localhost"`, **`ACCEPT_TEST_PURCHASES = "false"`**, the live `STRIPE_PRICES` and `STRIPE_PORTAL_CONFIG`, **`STRIPE_TAX_MODE` set to the decision from stage 3 (required: the Worker will not sell with a live key and this empty)**, `SITE_URL` if the site is not at playdoscape.com. Set `STRIPE_PORTAL_CONFIG` too (the Worker logs a warning if it is empty with a live key). Secrets: `wrangler secret put STRIPE_SECRET_KEY` (the live **restricted** key from stage 5) and `STRIPE_WEBHOOK_SECRET` (the live `whsec_`). Deploy.
4. Pages **Production** environment: `VITE_LOCKNET_URL=https://locknet.playdoscape.com`; the address is in `connect-src` (stage 6); redeploy.
5. **One real purchase.** Buy the £1.49 hint pack with your own card, confirm the tokens, then refund it in the dashboard. Buy and cancel a membership the same way. Check the payout date under **Balances**.
6. In **Developers → Webhooks**, check the live endpoint shows `200`s.
7. Keep the test Worker for later rehearsals; it costs nothing while idle.

After launch: Stripe emails you about disputes and tax thresholds; answer within the time it gives. A price change is: edit the price in `src/catalog.ts` (and in the stores), run the script again, paste the new `STRIPE_PRICES`, redeploy the Worker.

## What the script and the Worker do not do for you

- Activate the account, verify your identity, add the bank account (stage 1).
- Terms of service URL, branding, emails, Apple Pay domain, Managed Payments application or Stripe Tax registrations (stages 2 and 3).
- Create secrets (`wrangler secret put`) and deploy the Workers (stage 5).
- Put your VAT numbers anywhere or file returns (unless Managed Payments is doing it).
- Plan changes inside the portal (monthly to yearly): switched off on purpose. A member who wants to change plan cancels and buys the other one after the term ends. (If you turn it on in the dashboard, the Worker already follows a plan change by price.)
