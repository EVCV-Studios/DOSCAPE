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

## Before launch

Set the **launch date** (the date that is Daily Disk #1 and LOCKNET daily mail #1) to launch day.
It is one build-time setting for both: `VITE_DAILY_EPOCH=YYYY-MM-DD` in the build's environment
(for example the web and store workflows). Left unset, or if it is not a real date, the built-in
date in `src/epoch.ts` is used. Pick it once and never change it afterwards: it numbers every daily
disk and every daily mail message, so changing it after launch would renumber players' results
and the mail they have opened.

## The keys (GitHub secrets)

Keep main protected with required PRs and CI. Allow only the main branch
(no tags) in android-release and ios-release. Leave required reviewers off and administrator bypass disabled.
Merging a PR that touches a workflow's watched paths starts its signed build
and upload automatically. Shared game changes trigger both TestFlight and
Google Play internal testing. Documentation-only changes trigger neither.

Use the existing organisation secrets shared with selected apps and the
DOSCAPE repository's Android upload key. The main-only rule applies to these release jobs.
Other workflows can still use shared or repository secrets. Limit write access to trusted release maintainers.

| Secret | Where | Value |
|---|---|---|
| `PLAY_SERVICE_ACCOUNT_JSON` | Organisation | the `play-releases` service account's key, after giving it access to DOSCAPE (below) |
| `ASC_KEY_ID` | Organisation | the App Store Connect key "GitHub Actions (EVCV-Studios)" (for the whole team) |
| `ASC_ISSUER_ID` | Organisation | the team's Issuer ID |
| `ASC_KEY_P8_BASE64` | Organisation | that key's `.p8` file, base64 |
| `MATCH_PASSWORD` | Organisation | the signing repo's password (the signing repo `EVCV-Studios/apple-signing` is shared) |
| `MATCH_GIT_BASIC_AUTHORIZATION` | Organisation | TardiGeddon's, a token made for EVCV-Studios that can reach `apple-signing` |
| `ANDROID_KEYSTORE_BASE64` | Repository | DOSCAPE’s existing upload key, base64 |
| `ANDROID_KEYSTORE_PASSWORD` | Repository | Its password |
| `ANDROID_KEY_ALIAS` | Repository | `upload` |
| `ANDROID_KEY_PASSWORD` | Repository | Its key password |

DOSCAPE's upload key was made on 29 Nov 2026 with
`scripts/new-android-upload-key.ps1`, which also sets the 4 `ANDROID_*`
secrets. Keep a secure backup of the `.jks` and passwords. For another
game: `pwsh -File scripts/new-android-upload-key.ps1 -Name <game> -Repo
EVCV-Studios/<repo>`.

## Google Play (once; done for DOSCAPE on 29 Nov 2026)

1. **Play Console → Create app**: name `DOSCAPE`, game, free, English (UK).
2. **The first upload is by hand** (Google doesn't let a new app's first
   build come from the API): Actions → Android app → the latest run on main →
   Artifacts → `doscape-release-N` → upload `app-release.aab` in **Test and
   release → Internal testing → Create new release**, then roll it out.
3. **Users and permissions** → the `play-releases@…` service account →
   **App permissions → Add app → DOSCAPE** → tick **Release to testing
   tracks** and **View app information** → Save.

From then on, every merge to `main` uploads to internal testing by itself.

## Apple (once; done for DOSCAPE on 29 Nov 2026)

1. developer.apple.com → **Identifiers → +** → App IDs → App: description
   `DOSCAPE`, explicit Bundle ID `com.evcvstudios.doscape`. In-App Purchase
   is on by default; nothing else is needed yet.
2. appstoreconnect.apple.com → **Apps → + → New App**: iOS, name `DOSCAPE`,
   English (U.K.), bundle ID `com.evcvstudios.doscape`, SKU `doscape-ios`.
3. **Actions → iOS TestFlight → Run workflow** (branch `main`). The first run
   makes DOSCAPE's signing profile and saves it to `EVCV-Studios/apple-signing`,
   next to TardiGeddon's.
4. App Store Connect → DOSCAPE → **TestFlight → Internal Testing → +**: add
   yourself, then install from the TestFlight app.

## Cost

The repo is public, so GitHub's build machines are free, Macs included.

## Not set up yet

- The website is built (`site/`, `docs/WEBSITE.md`); going live on
  Cloudflare Pages waits for the domain (`docs/DEPLOY.md`).
- itch.io and Steam builds.
- Store listings, screenshots and icons.
