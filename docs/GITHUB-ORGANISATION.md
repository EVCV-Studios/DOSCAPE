# Plan: a GitHub organisation for EVCV Studios

**Goal:** the store and signing keys are kept once, as organisation secrets,
and every game repo uses them. Today `EVCV` is a personal GitHub account, and
personal accounts can't share secrets between repos.

**Name: `EVCV-Studios`** (created 29 Nov 2026; it matches the publisher name on the stores).
GitHub ignores case, so `evcv-studios` in the steps below is the same organisation.

**Progress: done on 29 Nov 2026.** Phases 1–3 are complete, in a different
order from below:
- In `EVCV-Studios`: `DOSCAPE`, `TardiGeddon` and `tardigeddon-signing`
  (moved), `mindfulness-app` (the Evenfall app, new, public) and
  `apple-signing` (new, private).
- Cloudflare Pages reconnected to `EVCV-Studios/TardiGeddon`; it builds again.
- The organisation **allows fine-grained tokens** (Settings → Personal access
  tokens; off by default). Owners' own tokens need no approval.
- **Organisation secrets**, for TardiGeddon, DOSCAPE and mindfulness-app:
  `MATCH_GIT_BASIC_AUTHORIZATION` (a token owned by EVCV-Studios, for
  `apple-signing` and `tardigeddon-signing`, Contents read/write; value =
  base64 of `EVCV:` + token, one line, starting `RVZDVjpnaXRodWJfcGF0X`),
  `MATCH_PASSWORD` (new), `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8_BASE64`
  (new App Store Connect key "GitHub Actions (EVCV-Studios)"),
  `PLAY_SERVICE_ACCOUNT_JSON` (new key for `play-releases@tardigeddon-play`;
  the Cloud project is renamed "EVCV Studios Play", its ID can't change).
  All values are in the password manager.
- Each repo's own secrets: only its Android upload key.
- Repo variable `MATCH_GIT_URL` = `https://github.com/EVCV-Studios/apple-signing.git`
  on all three. The old match password was lost, so `apple-signing` is a fresh
  match repo: its first TardiGeddon run made a new Apple Distribution
  certificate and profile. TestFlight and Google Play uploads from TardiGeddon
  worked with the organisation secrets.
- **Left over:** delete `tardigeddon-signing` once nothing needs it; revoke
  the old App Store Connect key `NK59T9JZT2` and the old `play-releases` JSON
  key; renew the token before it expires.

## Why a new organisation, not converting the EVCV account

GitHub can turn a personal account into an organisation, but not for us:
- you can never sign in as `EVCV` again, and it can't be undone;
- every GitHub App on the account is uninstalled, including Cloudflare's,
  which builds tardigeddon.com;
- all 26 repos would go with it, including the hosting and SEO projects.

A new organisation leaves `EVCV` as it is. You (as `EVCV`) are its owner.

## What we checked (GitHub and Cloudflare docs, 23 Nov 2026)

- **Moving a repo** keeps its history, issues, pull requests and its own
  secrets. Old web and git addresses redirect to the new ones. Never create a
  new repo at the old address: that breaks the redirect for good.
- **Organisation secrets** work for public repos on the free plan (not for
  private ones, which is fine: the game repos are public).
- **A repo's own secret wins over an organisation secret with the same name.**
  So during the switch, both can exist; nothing breaks, and the repo copies
  are deleted only once the organisation ones are proven.
- **Tokens:** by default an organisation must approve fine-grained tokens,
  but not ones made by its owner (you). Their longest life is 366 days.
- **Cloudflare Pages is the risk.** Its docs say a moved repo "may cause
  deployments to fail" and that the fix is a new Pages project made from the
  moved repo. Its GitHub app must also be installed on the organisation.
  tardigeddon.com stays online meanwhile (it serves the last build), but new
  builds stop until this is fixed.

## The steps, safest first

Each phase works on its own: stop after any of them and everything still runs.

### Phase 1: the organisation and DOSCAPE (no risk to TardiGeddon)

1. github.com → **+ → New organization → Free**, name `evcv-studios`,
   "belongs to a business": EVCV Limited.
2. Move DOSCAPE: **EVCV/DOSCAPE → Settings → General → Transfer** →
   `evcv-studios`. Then on this PC:
   `git remote set-url origin https://github.com/evcv-studios/DOSCAPE.git`
3. **Organisation secrets** (evcv-studios → Settings → Secrets and variables →
   Actions), access **"Selected repositories"**, DOSCAPE ticked:
   `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8_BASE64`, `MATCH_PASSWORD`,
   `MATCH_GIT_BASIC_AUTHORIZATION`, `PLAY_SERVICE_ACCOUNT_JSON`.
4. **DOSCAPE's own secrets** (repo → Settings): its Android upload key, made
   new for DOSCAPE: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
   `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
5. Check: **Actions → Android app → Run workflow** makes a signed build.
   (TestFlight waits for Apple's app record: `docs/RELEASING.md`.)

### Phase 2: the signing repo

1. Move `EVCV/tardigeddon-signing` to `evcv-studios`, and rename it
   `apple-signing` (it now holds every game's certificates).
2. Make a **new fine-grained token** owned by `evcv-studios`, only for
   `apple-signing`, Contents: Read and write, 1 year (calendar reminder).
3. Put it in the organisation secret `MATCH_GIT_BASIC_AUTHORIZATION`, and add
   an organisation **variable** `MATCH_GIT_URL` =
   `https://github.com/evcv-studios/apple-signing.git`.
4. TardiGeddon still uses its own copies, so update its repo secret
   `MATCH_GIT_BASIC_AUTHORIZATION` with the new token too, and add the same
   `MATCH_GIT_URL` as a repo variable. Check: **iOS TestFlight → Run
   workflow** works for both games.

### Phase 3: TardiGeddon (the live game; pick a quiet hour)

1. Install the **Cloudflare Workers & Pages** GitHub app on `evcv-studios`
   (Cloudflare dashboard → the Pages project → Settings → Builds, or GitHub →
   the org → Settings → GitHub Apps).
2. Move `EVCV/TardiGeddon` to `evcv-studios`. Update the clone on this PC
   (`git remote set-url ...`) and the Fly.io instructions in its
   `docs/DEPLOY.md`.
3. Push a small change. If the Pages project builds, done. If it doesn't:
   create a **new Pages project** from `evcv-studios/TardiGeddon` with the same
   build settings and environment variables (`docs/DEPLOY.md` §3), then move
   the custom domains `tardigeddon.com` and `www` from the old project to the
   new one, then delete the old project. The site may be unreachable for a
   few minutes while the domains move.
4. Tick TardiGeddon on each organisation secret, then delete TardiGeddon's own
   copies of those six. Keep its Android key secrets: they're its own.
5. Check: an Android, a TestFlight and a website build all work from main.

## Afterwards

- One place to renew the signing token each year.
- New games: make the repo in `evcv-studios`, tick it on the organisation
  secrets, add its own Android key.
- Other people can be added to the organisation with limited access,
  without sharing your login.
