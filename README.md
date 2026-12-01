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
