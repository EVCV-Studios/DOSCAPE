# DOSCAPE

*Abort, Retry, Escape?* A text escape room on a 1993 PC. Web, Android and iOS.
By EVCV Studios. © EVCV Limited. All rights reserved.

```
npm install
npm run dev        # play at the address it prints
npm test           # plays every chapter through
npm run app:build  # build and copy into the Android and iOS projects
npm run site:dev   # the website (with npm run dev for the game)
npm run build:all  # website + game at /play/, as deployed
```

- Writing chapters: `docs/CHAPTER-FORMAT.md`
- Building and releasing the apps: `docs/RELEASING.md`
- The website: `docs/WEBSITE.md`; going live: `docs/DEPLOY.md`
- Changing the game's name: `docs/RENAMING.md`
- The optional online service (accounts, cloud save, purchase checks, weekly challenge): `docs/LOCKNET.md`

**Mail.** The PC gets two streams of mail: a hand-written story that unfolds from
your first day, and one shared message a day (a riddle, a challenge, a file to
find on drive C:, or a piece of lore). Type `MAIL` at the DOS prompt, pick
"Mail" on the main menu, or open the mail icon in PANES. The messages are
YAML in `mail/` (see `docs/MAIL-FORMAT.md`); the build checks them like chapters.
`ACHIEVE.LOG` on drive C: lists what you have earned.
