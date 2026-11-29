# Renaming the game

## 1. The names in the game: one file

Open `src/brand.ts` and change the three names at the top:

| Name | Now | What it changes |
|---|---|---|
| `GAME` | DOSCAPE | Title, menus, the DOS command you type to play, browser tab, loading screen, Disk 1's title |
| `MAKER` | Lock | The made-up computer company: Lock Systems, LOCK-PC, LOCK-DOS, LOCKBIOS, LOCKNET, LOCKCDEX... |
| `GUI` | PANES | The hidden desktop: its folder, its program and every mention of it |

Rules (the tests check these):
- `GAME` and `GUI` must be 8 letters or fewer, A–Z and 0–9 only, because they are DOS file names.
- Keep `MAKER` short (about 6 letters). It goes into names like LOCKBIOS on the boot screens.

Then run:

```
npm test
npm run app:build
```

If a test says a boot line is too wide, shorten that line in `src/ui/post.ts`.

## 2. Outside the code: change by hand

| What | Where | When |
|---|---|---|
| App name under the icon (Android) | `android/app/src/main/res/values/strings.xml` (`app_name`, `title_activity_main`) | Any time |
| App name under the icon (iOS) | `ios/App/App/Info.plist` (`CFBundleDisplayName`) | Any time |
| Capacitor app name | `capacitor.config.ts` (`appName`) | Any time |
| App ID `com.evcvstudios.doscape` | `capacitor.config.ts`, plus the Android and iOS projects | **Before** the first upload to Google Play or the App Store. After that it can never change. |
| Store listings, Steam, itch.io pages | The store websites | When you set them up |
| App icons, splash screens, logo, store art | Made by `scripts/make-art.py` (reads the name from `GAME` at its top): `art/`, `public/`, `android/.../res/`, `ios/App/App/Assets.xcassets` | Re-run the script after a rename |
| Package name `lockdown-exe` | `package.json` | Optional; players never see it |

## 3. Never change

`lockdown.save.v1` and `lockdown.profile.v1` in `src/main.ts` are where players' saves are stored. If they are renamed, everyone loses their progress. Leave them as they are, whatever the game is called.
