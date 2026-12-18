// The press kit: a fact sheet, descriptions to quote, the logo and icon, and
// screenshots from the real game (site/capture/, docs/WEBSITE.md).

import { Box, Cmd } from '../components/Dos';
import { PRESS_EMAIL } from '../config';
import { SOCIAL } from '../social';
import { BRAND } from '../../../src/brand';
import { DISKS } from '../../../src/catalog';
import chapters from 'virtual:chapters';

/** Screenshots in site/public/media/, made from the real game by site/capture/capture-media.mjs. */
export const SHOTS: { file: string; alt: string }[] = [
  { file: 'shot-title.webp', alt: `The ${BRAND.game} main menu on a green phosphor screen.` },
  { file: 'shot-play.webp', alt: 'Chapter 1, The Cell: the opening, with typed commands and their replies.' },
  { file: 'shot-play2.webp', alt: 'Chapter 11, The Tunnels, from Disk 2.' },
  { file: 'shot-amber.webp', alt: 'Chapter 1 in amber phosphor.' },
  { file: 'shot-shop.webp', alt: `The ${BRAND.company} mail-order catalog, where disks are bought.` },
  { file: 'shot-panes.webp', alt: `The ${BRAND.gui} 3.1 desktop hidden on the ${BRAND.pc}.` },
  { file: 'shot-boot.webp', alt: `The ${BRAND.pc} starting up: the BIOS system configuration.` },
  { file: 'shot-dos.webp', alt: `The ${BRAND.dos} prompt and a directory listing of drive C.` },
  { file: 'shot-phone.webp', alt: 'On a phone: the beige monitor with its on-screen keyboard below.' },
];

const SHORT = `${BRAND.game} is a text escape room on a 1993 PC: type commands to search rooms, crack codes and get out.`;

const LONG = [
  `${BRAND.game} is a text escape room played on a made-up 1993 computer, the ${BRAND.pc}. There's no mouse and no pictures: the screen tells you where you are, and you type what you do. LOOK. EXAMINE. GO NORTH.`,
  `Each chapter is a locked place to get out of, from a prison cell to the sewers under it. Rooms are bigger than they first look, so players walk them to find what's hidden, and every code and riddle is answered inside the game: no looking things up.`,
  `It comes on "disks" of ten chapters, like shareware used to. Disk 1 is free; more disks are one-off purchases. It plays in a web browser, with Android and iPhone apps on the way.`,
];

export function Press() {
  const shots = SHOTS;
  const facts: [string, string][] = [
    ['Game', `${BRAND.game}: ${BRAND.slogan}`],
    ['Developer', `${BRAND.publisher} (${BRAND.owner}), United Kingdom`],
    ['Genre', 'Text escape room, puzzle, text adventure'],
    ['Platforms', 'Web browser now; Android and iOS coming; Steam and itch.io planned'],
    ['Chapters', `${chapters.length} out now, on ${DISKS.filter((d) => d.status !== 'soon').length} disks`],
    ['Price', `Disk 1 free; further disks ${DISKS[1].price} each`],
    ['Players', 'One'],
    ['Language', 'English'],
    ['Contact', PRESS_EMAIL],
  ];
  return (
    <div className="page prose-page press-page">
      <Cmd dir="PRESS">TYPE FACTS.TXT</Cmd>
      <h1 className="h-page">Press kit</h1>
      <p className="lede">
        Everything you need to write about {BRAND.game}. Use anything on this page. Questions, codes for review, or an
        interview: <a href={`mailto:${PRESS_EMAIL}`}>{PRESS_EMAIL}</a>.
      </p>

      <Box title="FACT SHEET">
        <dl className="facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </Box>

      <section>
        <h2 className="h-sec">In one line</h2>
        <blockquote>{SHORT}</blockquote>
        <h2 className="h-sec">In three paragraphs</h2>
        <blockquote>
          {LONG.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </blockquote>
      </section>

      <section>
        <h2 className="h-sec">Logo and icon</h2>
        <ul className="downloads">
          <li>
            <a href="/media/press/doscape-logo.svg" download>
              DOSCAPE.SVG
            </a>{' '}
            <span className="dim">logo, green on transparent</span>
          </li>
          <li>
            <a href="/media/press/doscape-logo-ink.svg" download>
              DOSINK.SVG
            </a>{' '}
            <span className="dim">logo, dark, for light backgrounds</span>
          </li>
          <li>
            <a href="/media/press/doscape-logo-white.svg" download>
              DOSWHITE.SVG
            </a>{' '}
            <span className="dim">logo, white</span>
          </li>
          <li>
            <a href="/media/press/doscape-logo-glow.png" download>
              DOSGLOW.PNG
            </a>{' '}
            <span className="dim">logo with its phosphor glow</span>
          </li>
          <li>
            <a href="/media/press/doscape-icon-1024.png" download>
              ICON.PNG
            </a>{' '}
            <span className="dim">app icon, 1024 × 1024</span>
          </li>
        </ul>
      </section>

      {SOCIAL.length > 0 && (
        <section aria-labelledby="follow-heading">
          <h2 className="h-sec" id="follow-heading">
            Follow
          </h2>
          <p className="dim">Where {BRAND.game} lives online. Tag us and we'll see it.</p>
          <ul className="downloads">
            {SOCIAL.map((s) => (
              <li key={s.id}>
                <a href={s.href} rel="me noopener">
                  {s.label}
                </a>{' '}
                <span className="dim">{s.handle}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {shots.length > 0 && (
        <section>
          <h2 className="h-sec">Screenshots</h2>
          <p className="dim">From the game itself. Click one for the full size.</p>
          <ul className="shots">
            {shots.map((s) => (
              <li key={s.file}>
                <a href={`/media/${s.file}`}>
                  <img src={`/media/${s.file}`} alt={s.alt} loading="lazy" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
