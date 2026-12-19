# The DOSCAPE website

The public website (home page, how to play, disks, news, press kit, help, legal
pages) lives in `site/`. It is a small **React** app, separate from the game:
the game itself (`src/`) is served at `/play/`. It is built the same way as
TardiGeddon's site (prerendered pages, the same SEO and legal set-up, Cloudflare
Pages), with one big difference: **the whole site is a DOS screen.**

## Commands

- `npm run site:dev`: dev server on :5174 (run `npm run dev` too, for the game on :5173)
- `npm run site:build`: builds the site into `dist-site/`
- `npm run build:all`: the whole deploy: the game built for `/play/` and the site, in `dist-site/` (what Cloudflare Pages runs)
- `npm run site:serve`: serves `dist-site/` on :4175 the way Cloudflare Pages will (clean addresses, 404 page, the `_headers`, the security policy included). Check a build here before merging.
- `node site/capture/capture-media.mjs [scene ...]`: re-captures the screenshots from the real game (`site/capture/README.md`)

## The look (keep it)

The owner's rule: **every part of the site looks like an old DOS system.**

- **Type:** the game's own font, VGA 8x16 (`src/fonts/`), and nothing else. It's a bitmap font, so text only uses its crisp sizes: 16, 24, 32, 48, 64px (`--t1` to `--t5` in `site/src/styles.css`). The pixel logo (`art/logo/doscape-logo.svg`) is the only thing that scales freely.
- **Colour:** the game's phosphor maths (oklch, hue and chroma). Green by default. The one other colour is the **SETUP blue** of the home page's feature list. Beige plastic only for the monitor.
- **Options** (menu bar, every page; also the footer button and `OPTIONS` at the prompt): screen colour (green, amber, white, or Paper: dark on light), text size (normal or large: one font step up), high contrast (no glow, no scanlines, brightest text), scanlines, glow and animations. `site/src/display.ts`, saved for the website only; `site/public/display.js` applies them before the first paint (keep the two in step). Device settings still win: reduced motion and "more contrast" are honoured whatever is picked. Any new colour must pass contrast in every option, Paper and High contrast included.
- **Shapes:** text-mode windows (`Box`: a double-line frame with its title in the top edge), `< Buttons >`, a menu bar along the top with underlined hot letters, `[■]` ticks, `■` before headings, dotted rules. No rounded cards, no gradients on text, no icons from icon sets.
- **Every page heading has its prompt line** (`<Cmd>`): `C:\DOSCAPE\DISKS>DIR /W`.
- **The prompt** along the bottom of every page (`site/src/components/Prompt.tsx`, commands in `site/src/commands.ts`): `DIR`, `CD DISKS`, `TYPE HOWTO.TXT`, `DOSCAPE` (starts the game), `COLOR`, `VER`, `HELP`, and a few jokes. On a computer, typing anywhere goes into it (it only takes focus, never runs anything by itself). Every page can also be reached by ordinary links: the prompt is a bonus, never the only way.
- **Motion** tells the story of a PC switching on, and nothing else: the home page's POST lines type out, the logo draws row by row (12 steps: it's 12 pixels tall), the SETUP list ticks itself off as it scrolls into view, cursors blink. All CSS, no animation library, and all of it off when the device asks for reduced motion. Scanlines and the dark glass edge sit over everything (`body::before/after`) and go away with "more contrast".
- **Copy** is short, plain and a little dry, like the game. Never give away a puzzle: no answers, no codes, no hints beyond the ones the game prints.

## The hidden layer

The site's DOS system is a little broken on purpose: ten "lost clusters" to
find, some at the prompt (`DIR /A`, `CHKDSK`, `MEM /C`, `FORMAT C:` and a
yes...), some by poking the home page (the logo's padlock, the monitor's power
button, an old cheat code), so phones can find some too. The home page's POST
line about lost clusters is the first hint; `GEMS.LOG` lists what's left with
a clue each (never the answer), and a counter appears in the menu bar after the
first find. The list, texts and clues: `site/src/secrets.ts`; the commands:
`site/src/commands.ts`; the FORMAT breakdown: `components/Breakdown.tsx`.

Rules: **nothing in it may give away a puzzle in the game** (lore and jokes
only, and nothing that sends players hunting in the game for something that
isn't there). Every effect respects reduced motion and the Animations option,
and nothing flashes more than three times a second (the cheat-code glitch is
four slow jumps for that reason). Everything is reachable by keyboard and
announced to screen readers.

### TUMBLER's home page, circa 1996

`/~tumbler` is the home page the sysop of THE KEYHOLE (the game's made-up board)
put up after closing it: a marquee, an under-construction sign, a hit counter, a
guestbook and the Night Shift Webring, in a grey page with the browser's default
serif, outside the site's layout and with no monitor glass. Dialling the board's
number at the prompt (`ATDT` and the number from the game) leads there; other
numbers get `NO CARRIER`. It is `noindex` and kept out of the sitemap.

All of it is made up and fixed: nobody can sign the guestbook (the button says it
is full), the web ring's sites are fictional and go nowhere, and the counter is a
starting number plus this browser's own visits (`doscape.site.hits`). Nothing is
sent anywhere. The texts: `site/src/homepage.ts`; the page: `pages/Tumbler.tsx`.
The marquee and the "NEW!" blink stop for reduced motion.

### LOCKNET, the night-shift mainframe

`/mainframe` is a terminal session at LOCK SYSTEMS in 1993 that someone left open:
an amber screen with its own command line (`HELP`, `LIST`, `READ`, `WHO`, `UNSEAL`,
`BYE`), outside the site's layout. Dialling its night line at the prompt leads
there. The number is in three places for snoopers: a comment in `robots.txt`, an
HTML comment in every page's source (`site/index.html`), and `GEMS.LOG` once all
ten lost clusters are recovered. It is `noindex` and kept out of the sitemap.

The puzzle: `MEMO.TXT` says the vault's seal word is the first letter of each
night-shift worker's favourite thing, in the order they clock on. The favourites
are in the staff files, which list alphabetically; the order is in `ROSTER.DAT`.
Three wrong words and the system points at the memo. The vault holds the code for
the GREENBAR PAPER toy, the only trainer code that is not inside the game. It is a
toy, so nothing needed to play lives only on the site.

It never asks for a name or a password and sends nothing. The only thing kept is
whether the vault is open (`doscape.site.vault`). The texts and the puzzle:
`site/src/mainframe.ts`; the page: `pages/Mainframe.tsx`; tests:
`tests/mainframe.test.ts`.

## How the site is built

- `site/src/routes.tsx` picks the page from the path (`site/src/router.tsx` is a tiny History-API router). Pages: Home `/`, How to play `/how-to-play`, Disks `/disks`, News `/news`, Help & support `/support`, Press kit `/press`, the legal pages `/legal/<name>`.
- **Every page is written to its own HTML file at build time** (`site/src/entry-server.tsx` + `site/prerender.mjs`), with its own title, description, share tags and structured data from `site/src/seo.ts`, plus `404.html`, `sitemap.xml`, `robots.txt`, `news.json` and `news.xml`. In the browser React draws the page afresh. So a new page needs an entry in `PAGES` (seo.ts) **and** in `PageFor` (routes.tsx), or it's a 404 on the live site. Page code must not touch `window`/`document` while rendering (only in effects).
- **Game facts come from the game's own code** so the site can't drift: names from `src/brand.ts`, disks, packs and prices from `src/catalog.ts` (data only: `src/store.ts` re-exports it), chapter numbers and titles from `chapters/*.yaml` through `virtual:chapters` (`site/vite.config.ts`). **Only titles leave the chapter files**: they hold the solutions. The site must never import the engine, the profile or `src/store.ts` (they pull in every chapter); `tests/site.test.ts` checks this, and CI checks `dist-site/` has no solutions in it. How to play follows the game's HOW TO PLAY screen (`help()` in `src/engine/game.ts`): keep the two in step.
- **The live demo** on the home page is the real game at `/play/` in a frame, loaded only when the visitor presses the monitor's power button (small screens go to `/play/` instead).
- **The apps:** one switch per store, `APPS` in `site/src/config.ts`. Set `live: true` and the `url`, and every "COMING SOON" turns into a link.
- **News:** posts in `site/src/news.ts`, newest first. Each needs a fixed `id` (it's the link anchor and the RSS id). `kind`: `update`, `coming` or `issue` (set `fixed: true` when it is). Every change players notice should get a post.
- **Social:** every planned account is in `ACCOUNTS` (`site/src/social.ts`) with the handle we're trying for and `live: false`; `SOCIAL` is that list filtered to live ones, and it's the only list the site uses: the footer's FOLLOW column, the press kit's "Follow" section and the Organization's `sameAs` all read it, and all three stay hidden while nothing is live. Nothing links to an account that doesn't exist yet. **To flip one live:**
  1. Create the account (guides and handles: `docs/social/README.md`).
  2. In `ACCOUNTS`, fix `handle` and `href` to what you really got (if the handle differs from the plan), then set `live: true`. For Discord, first put the permanent invite in `site/public/_redirects` (replace `/support` on the `/discord` line; it's a placeholder), then flip it: `tests/site.test.ts` fails if Discord is live while `/discord` still points at Help.
  3. `npm test`, `npm run site:build`, merge, deploy. Check the footer, `/press` and the page source (`sameAs`).
  4. Update the account table in `docs/social/README.md`.
  Short links (`/discord`) live in `site/public/_redirects`.
- **Legal pages:** `/legal/<name>` renders `site/legal/<name>.md` (loaded on demand with `marked`). `[Placeholders]` are highlighted. Footer order and labels: `site/src/legal.ts`. Drafts, written from TardiGeddon's pages (which came from the owner's template pack) to match what DOSCAPE actually does: see `site/legal/README.md` for what's still open. Terms, Privacy, Cookies and Children's Privacy show a "draft under legal review" note (`UNDER_REVIEW` in `site/src/pages/Legal.tsx`) until a solicitor has seen them. Keep them in step with the code: what's stored, LOCKNET, purchases.
- Legal pages are **noindex** (an `X-Robots-Tag` header in `site/public/_headers`, and a robots meta tag in their HTML). Don't block them in `robots.txt`.
- **Security headers** (`site/public/_headers`): a strict Content-Security-Policy for the site (no inline scripts: `phosphor.js` sets the colour before the first paint from a file for that reason). The game at `/play/` gets its own policy, because its loading screen is an inline script. That policy also blocks Cloudflare's visit statistics script, which Cloudflare adds to every page: the privacy policy says the game has no analytics. **When LOCKNET has an address**, add it to `connect-src` in both policies, or the game can't reach it.
- **Reporting security problems:** the build writes `/.well-known/security.txt` (`site/securityTxt.ts`), which points researchers at the support address. Its end date is 330 days after the build, so every deploy renews it. If the site ever goes that long without a deploy, retry the latest one in Cloudflare Pages.

## Media

**Real game media only**, as on TardiGeddon: every screenshot is the actual game, captured by `site/capture/capture-media.mjs` (headless Chrome, no extra packages). No mock-ups, stock pictures or AI images. No spoilers in them either. Re-capture when the game's look changes. Logos and icons are copied from `art/` into `site/public/media/press/`; the share picture is `art/store/social-card-1200x630.png` (`site/public/media/og-home.png`).

## Not done yet

- The domain: **`playdoscape.com`** (`doscape.com` was taken). It's in `SITE_URL` (`site/src/config.ts`), `site/index.html`, `site/legal/` and the support address; buy it and point it at Pages (`docs/DEPLOY.md`).
- Social accounts: planned and written up in `docs/social/`, none created yet (every `live` is false). The email news sign-up TardiGeddon has: later.
- A weekly-challenge leaderboard page (LOCKNET has the data: `GET /v1/challenge/leaderboard`), once LOCKNET is live.
- The game's own news screen could read `/news.json`, as TardiGeddon's does.
