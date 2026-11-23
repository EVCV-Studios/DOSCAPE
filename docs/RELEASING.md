# Releasing: GitHub builds the apps

Copied from TardiGeddon's setup. GitHub Actions builds everything on each
push; nothing needs a Mac or Android Studio.

| Workflow | When | What |
|---|---|---|
| `ci.yml` | every push | Type check, tests (every chapter played through), web build, check no solutions are in it. The web build is attached to the run as `doscape-web` |
| `android.yml` | a push that changes the game | A debug APK (`doscape-debug-apk`) to install on a phone. On `main`, once the keys below are in: a signed `.aab` + `.apk`, and the `.aab` uploaded to Google Play internal testing |
| `ios.yml` | a push that changes `ios/` | Unsigned simulator build: proves the Xcode project compiles |
| `ios-testflight.yml` | a merge to `main` that changes the game | Signed build uploaded to TestFlight, once the keys below are in |

Until a key is in, its workflow says so in a notice and skips that step: it
never fails for a missing key.

Version numbers: players see `package.json`'s `version`. The number the
stores need (Android `versionCode`, iOS build number) is the workflow's run
number, so it goes up by itself.

## The keys (GitHub secrets)

**github.com/EVCV/DOSCAPE → Settings → Secrets and variables → Actions → New
repository secret.** The values are the same ones TardiGeddon uses: GitHub
never shows a secret's value, so copy them from the password manager, not
from TardiGeddon's settings page.

| Secret | Same as TardiGeddon? |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Yes (the same upload key is allowed for several apps) |
| `ANDROID_KEYSTORE_PASSWORD` | Yes |
| `ANDROID_KEY_ALIAS` | Yes (`upload`) |
| `ANDROID_KEY_PASSWORD` | Yes |
| `PLAY_SERVICE_ACCOUNT_JSON` | Yes, after giving it access to DOSCAPE (below) |
| `ASC_KEY_ID` | Yes (the App Store Connect key is for the whole team) |
| `ASC_ISSUER_ID` | Yes |
| `ASC_KEY_P8_BASE64` | Yes |
| `MATCH_PASSWORD` | Yes (the signing repo `EVCV/tardigeddon-signing` is shared) |
| `MATCH_GIT_BASIC_AUTHORIZATION` | Yes, if the token can still reach `tardigeddon-signing` |

If you'd rather use a separate Android upload key for DOSCAPE, make one as in
TardiGeddon's `docs/GOOGLE_PLAY.md` §1 (name it `doscape-upload.jks`).

## Google Play (once)

1. **Play Console → Create app**: name `DOSCAPE`, game, free, English (UK).
2. **The first upload is by hand** (Google doesn't let a new app's first
   build come from the API): Actions → Android app → the latest run on main →
   Artifacts → `doscape-release-N` → upload `app-release.aab` in **Test and
   release → Internal testing → Create new release**, then roll it out.
3. **Users and permissions** → the `play-releases@…` service account →
   **App permissions → Add app → DOSCAPE** → tick **Release to testing
   tracks** and **View app information** → Save.

From then on, every merge to `main` uploads to internal testing by itself.

## Apple (once)

1. developer.apple.com → **Identifiers → +** → App IDs → App: description
   `DOSCAPE`, explicit Bundle ID `com.evcvstudios.doscape`. In-App Purchase
   is on by default; nothing else is needed yet.
2. appstoreconnect.apple.com → **Apps → + → New App**: iOS, name `DOSCAPE`,
   English (U.K.), bundle ID `com.evcvstudios.doscape`, SKU `doscape-ios`.
3. **Actions → iOS TestFlight → Run workflow** (branch `main`). The first run
   makes DOSCAPE's signing profile and saves it to the signing repo, next to
   TardiGeddon's.
4. App Store Connect → DOSCAPE → **TestFlight → Internal Testing → +**: add
   yourself, then install from the TestFlight app.

## Cost

The repo is public, so GitHub's build machines are free, Macs included.

## Not set up yet

- The website (Cloudflare Pages, as TardiGeddon's `docs/DEPLOY.md`): waits
  for the domain.
- itch.io and Steam builds.
- Store listings, screenshots and icons.
