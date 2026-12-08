import { Link } from '../router';
import { Box, Btn, Cmd, Logo, Platforms, PlayBtn } from '../components/Dos';
import { Demo } from '../components/Demo';
import { Padlock } from '../components/Secrets';
import { BRAND } from '../../../src/brand';
import { BOX, DISKS, PACKS } from '../../../src/catalog';
import chapters from 'virtual:chapters';

const STATUS = { free: 'FREE', sale: '', soon: 'SOON' } as const;

/** The POST lines the hero "types" before the logo (CSS staggers them: --i). */
const POST = [
  `${BRAND.bios} v1.0  (C) 1993 ${BRAND.company}`,
  'Memory test: 640K OK',
  'WARNING: 3 lost clusters on drive C:',
  `Starting ${BRAND.dos}...`,
];

export function Home() {
  const released = chapters.length;
  return (
    <div className="page home">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-post" aria-hidden="true">
          {POST.map((l, i) => (
            <p key={l} className="type" style={{ ['--i' as string]: i, ['--n' as string]: l.length }}>
              {l}
            </p>
          ))}
          <p className="type" style={{ ['--i' as string]: POST.length, ['--n' as string]: 11 }}>
            C:\&gt;{BRAND.exe}
          </p>
        </div>
        <div className="hero-logo">
          <h1 id="hero-title" className="hero-title">
            <Logo />
            <span className="sr-only">
              {BRAND.game}: {BRAND.slogan}
            </span>
          </h1>
          <Padlock />
        </div>
        <p className="hero-slogan" aria-hidden="true">
          {BRAND.slogan}
          <span className="cursor" />
        </p>
        <p className="hero-pitch">
          A text escape room on a 1993 PC. You wake in the dark, in a locked cell, with a blinking cursor for company.{' '}
          <strong>Type your way out.</strong>
        </p>
        <div className="hero-actions">
          <PlayBtn />
          <Btn to="/how-to-play">How to play</Btn>
        </div>
        <p className="hero-meta dim">
          {released} chapters out now · Disk 1 free · No download in your browser
        </p>
      </section>

      <section className="readme" aria-labelledby="readme-title">
        <div className="readme-side">
          <Cmd>TYPE README.TXT</Cmd>
        </div>
        <div className="readme-text">
          <h2 id="readme-title" className="h-big">
            No mouse.
            <br />
            No pictures.
            <br />
            No way out.
          </h2>
          <p>
            Every chapter is a locked place: a cell, a laundry, a sewer tunnel. The computer tells you what you see. You
            tell it what to do. <kbd>LOOK</kbd>. <kbd>EXAMINE DOOR</kbd>. <kbd>GO NORTH</kbd>.
          </p>
          <p>
            Rooms are bigger than they first look, so walk them: north, south, east, west. Every answer is in the game. You
            will never need to look anything up.
          </p>
        </div>
      </section>

      <Demo />

      <section className="dirlist" aria-labelledby="dir-title">
        <Cmd>DIR A:</Cmd>
        <h2 id="dir-title" className="sr-only">
          The disks
        </h2>
        <pre className="dir-head" aria-hidden="true">
          {` Volume in drive A is ${BRAND.game}\n Directory of A:\\\n`}
        </pre>
        <table className="dir">
          <caption className="sr-only">Story disks and game packs</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Disk</th>
              <th scope="col">Name</th>
              <th scope="col">What's on it</th>
              <th scope="col">Price</th>
            </tr>
          </thead>
          <tbody>
            {[...DISKS, ...PACKS, BOX].map((d) => (
              <tr key={d.id} className={d.status === 'soon' ? 'dim' : undefined}>
                <td>{d.label.replace(/\s+/g, '')}</td>
                <td>{d.title}</td>
                <td className="dir-contents">{d.contents}</td>
                <td className="dir-price">{STATUS[d.status] || d.price}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="dir-foot">
          {`        ${DISKS.length + PACKS.length + 1} file(s)    ${released} chapters released`}
        </p>
        <Btn to="/disks">See every disk</Btn>
      </section>

      <section className="setup" aria-labelledby="setup-title">
        <div className="setup-screen">
          <Box title={`${BRAND.game} SETUP`} className="box-setup">
            <h2 id="setup-title" className="sr-only">
              What's in the game
            </h2>
            <ul className="checks">
              <li>Type your way out: every move is a command you type, the way adventure games used to work.</li>
              <li>Walk the room. Look north, south, east and west to find what isn't in plain sight.</li>
              <li>No Googling. Every code, riddle and answer is somewhere in the game.</li>
              <li>
                Stuck? Type <kbd>HINT</kbd>. Hints nudge before they tell.
              </li>
              <li>Chapters come in more than one layout, so playing again isn't a rerun. And there's a Daily Disk.</li>
              <li>Green, amber or white phosphor. On a phone: an old beige monitor with its own keyboard.</li>
              <li>Your save stays on your device. Move it to another one with a save code.</li>
            </ul>
            <p className="setup-keys" aria-hidden="true">
              ENTER=Continue  F1=Help  F3=Exit
            </p>
          </Box>
        </div>
      </section>

      <section className="install" aria-labelledby="install-title">
        <Cmd>INSTALL</Cmd>
        <h2 id="install-title" className="h-big">
          Plays where you are.
        </h2>
        <Platforms />
        <p className="dim">
          In your browser it starts at once: no download, no account. A free {BRAND.net} account is there if you want a
          cloud save. <Link to="/support">Questions?</Link>
        </p>
      </section>

      <section className="final" aria-labelledby="final-title">
        <h2 id="final-title" className="final-line">
          C:\&gt;{BRAND.exe}
          <span className="cursor" />
        </h2>
        <PlayBtn>Press ENTER to start</PlayBtn>
      </section>
    </div>
  );
}
