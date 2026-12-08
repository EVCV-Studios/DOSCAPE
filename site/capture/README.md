# Capturing the website's screenshots

Everything in `site/public/media/shot-*.webp` is the real game, captured by `capture-media.mjs`.
The script only presses keys, taps the on-screen keyboard and clicks, as a player would; nothing is staged.

```
npm run build
npx vite preview --port 4173 --strictPort      # leave running
node site/capture/capture-media.mjs            # every scene
node site/capture/capture-media.mjs play phone # or just some
```

Scenes: `boot` (shot-boot, shot-dos, shot-title), `play` (shot-play), `play2` (shot-play2),
`amber` (shot-amber), `shop` (shot-shop), `panes` (shot-panes), `phone` (shot-phone).

Needs Node 22 and Chrome; no npm packages and no browser download. It starts Chrome headless on a
temporary profile and drives it over the DevTools Protocol, then closes it. Set `CHROME_PATH` if Chrome
is not in a usual place, `GAME_URL` for another address, `CAPTURE_PORT` if 9333 is taken.
Extra frames (for picking a different moment) go to `%TEMP%/doscape-capture-frames`.

How it reaches each screen:

- Each scene starts from empty browser storage, seeded only with a partial player profile (the game fills in
  the rest): sound off, text instant, start-up skipped (except `boot`, which runs the real BIOS and DOS start-up in real time).
- `amber` sets the free `phosphor: amber` setting.
- `play2` (chapter 11, THE TUNNELS) is reached through the game's own menu: the profile says Disk 1 is finished and Disk 2 is owned,
  so CHAPTERS lets it in. No puzzle is solved on camera.
- `panes` types `panes` at the DOS prompt, as the C:\ drive's own files hint.
- `phone` uses a 390x844 viewport at scale 2 with mobile and touch emulation, and taps the on-screen keys.

Keep the rule: no puzzle answers in the pictures. If you change a scene's commands, look at the result before committing.
