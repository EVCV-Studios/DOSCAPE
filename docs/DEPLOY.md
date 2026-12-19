# Going live: the website

The website is served at `/` and the game at `/play/`, both from one
**Cloudflare Pages** project, the same set-up as TardiGeddon's. LOCKNET (the
optional online service) is a separate Cloudflare Worker: `docs/LOCKNET.md`.
Do the steps in order; each ends with a check. The domain is
`playdoscape.com` (`doscape.com` was taken). If it ever changes, change every
address in the code too: `SITE_URL` in `site/src/config.ts` and a search for
the old one (`tests/site.test.ts` checks the site names one domain only).

## 1. Merge the website pull request

Cloudflare builds from `main`, so the site must be merged first.

## 2. Buy the domain

dash.cloudflare.com → **Domain Registration → Register Domains**, search the
name and buy it (Cloudflare charges cost price).

Check: the domain appears under **Websites** (Account home).

## 3. Create the Pages project

1. **Workers & Pages → Create**, then the small **"Looking to deploy Pages? Get
   started"** link at the bottom (the default flow makes a Worker: wrong one).
   **Import an existing Git repository** → `EVCV-Studios/DOSCAPE`. Allow
   Cloudflare's GitHub app access to the repository if asked (it already has
   TardiGeddon: add DOSCAPE to its repository list in GitHub → EVCV-Studios →
   Settings → GitHub Apps → Cloudflare Pages → Configure).
2. Build settings:
   - Production branch: `main`
   - Framework preset: `None`
   - Build command: `npm run build:all`
   - Build output directory: `dist-site`
3. **Environment variables** (Production):
   - `NODE_VERSION` = `22`
   - `VITE_DAILY_EPOCH` = `2027-02-01` (launch day: Daily Disk #1 and mail #1. Never change it after launch)
   - `VITE_LOCKNET_URL` = LOCKNET's address, once it's deployed (leave it out until then: the game then plays offline and never mentions LOCKNET). When you set it, add the same address to `connect-src` in `site/public/_headers` (both policies) in a pull request.
4. **Save and Deploy**.

Check: the `*.pages.dev` address shows the website, `<address>/play/` runs the
game, and the power button on the home page boots the game inside the monitor.

## 4. Point the domain at the site

1. In the Pages project: **Custom domains → Set up a custom domain** → `playdoscape.com`. Cloudflare adds the DNS record.
2. The same for `www.playdoscape.com`, then **Rules → Redirect Rules** → the "Redirect from WWW to root" template.

Check: https://playdoscape.com loads with a padlock.

## 5. Email addresses

In the domain's dashboard: **Email → Email Routing → Get started**, add your
inbox as the destination (click the link Cloudflare emails), then rules for
`support@`, `legal@`, `privacy@`, `developer@` (sign-ups for the social accounts),
`review@` (App Review and store contact) and `press@` (press kit), each forwarding to
evcvltd@gmail.com. All six are live (19 December 2026), the same set as TardiGeddon plus `press@`.

Check: an email to support@playdoscape.com arrives.

**Fake email is refused.** Nothing sends as `@playdoscape.com`, so since 14
December 2026 the `_dmarc` DNS record (DMARC) says `p=reject`: mail providers
should refuse anything claiming to come from the domain. Receiving and
forwarding aren't affected. Reports go to Cloudflare: **Email → DMARC
Management**.

**Before sending anything as `@playdoscape.com`** (from 20i, or any other
service), or that mail will be refused:

1. In 20i, set up the domain for email and turn on its DKIM signature. Add the
   DKIM record 20i gives for playdoscape.com to Cloudflare DNS. On
   tardigeddon.com it's named `s1._domainkey`, but don't copy that record: each
   domain has its own key.
2. Add 20i to the existing SPF record. Don't create a second one, as two SPF
   records break both: `v=spf1 include:_spf.mx.cloudflare.net include:spf.stackmail.com ~all`
3. Leave the MX records alone. They point at Cloudflare, which forwards the mail.
4. Send a test to a Gmail address and open **⋮ → Show original**: SPF, DKIM and
   DMARC should all say PASS. Only then send to players.

## 6. Visit statistics (Cloudflare Web Analytics)

Cookie-free, so no consent banner is needed, and the legal pages describe it.
In the Pages project: **Metrics → Web Analytics → Enable**. Nothing in the code
changes. Don't add Google Analytics or anything that sets cookies without a
consent banner and an updated Cookies & Storage page.

It starts with the next deployment (**Deployments → ⋯ → Retry deployment**).
Only the website is counted: Cloudflare adds its script to the game's page too,
but the `/play/*` policy in `site/public/_headers` stops it loading there.

Check: **Analytics & Logs → Web Analytics** shows your visit within minutes.

## 7. Search engines

As TardiGeddon's `docs/SEO.md`, "One-off setup": Google Search Console (a
Domain property, TXT record in Cloudflare DNS, submit
`https://playdoscape.com/sitemap.xml`), Bing Webmaster Tools (import from Google),
Cloudflare **Crawler Hints** on, and check the share preview in the Facebook
Sharing Debugger and the structured data in Google's Rich Results Test (`/`
and `/support`).

## 8. Before launch

- Fill the legal pages' placeholders and have a solicitor review them (`site/legal/README.md`), then remove those pages from `UNDER_REVIEW` in `site/src/pages/Legal.tsx`.
- When each store listing is public, flip its switch in `APPS` (`site/src/config.ts`).
- When the social accounts exist, add them to `site/src/social.ts`.

## 9. Bot settings in Cloudflare

In the domain's dashboard, **Security → Settings → Bot traffic**:

- **AI Labyrinth: on.** Hidden links that waste the time of bots that ignore the rules.
- **Bot Fight Mode: off.** The site is static, so it would protect little. Once
  LOCKNET is on this domain it could block the apps and the payment messages
  from Stripe, Apple and Google, and the free plan can't exempt them.
