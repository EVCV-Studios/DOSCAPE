// How to play. Follows the game's own HOW TO PLAY screen (help() in
// src/engine/game.ts) and its DOS commands (HELP in src/engine/dos.ts): keep
// the three in step.

import { Box, Cmd, PlayBtn } from '../components/Dos';
import { Link } from '../router';
import { BRAND } from '../../../src/brand';

/** Free hint tokens a day (FREE_DAILY_TOKENS in src/entitlements.ts, which can't be imported here: it pulls in the chapters). */
const FREE = 3;

const COMMANDS: [string, string][] = [
  ['LOOK (L)', 'Describe where you are.'],
  ['EXAMINE <thing> (X)', 'Look closely at something. READ, CHECK and INSPECT work too.'],
  ['SEARCH <thing>', 'Feel around it, look under it, rummage through it.'],
  ['TAKE <thing>', 'Pick it up.'],
  ['USE <thing>, USE X ON Y', 'Use something, or use one thing on another.'],
  ['OPEN <thing>', 'Doors, drawers, lids. UNLOCK and UNSCREW work too.'],
  ['N  S  E  W  UP  DOWN', 'Walk around. Rooms are bigger than what you can see at first.'],
  ['WAIT (Z)', 'Let a moment pass.'],
  ['SAY <word>', 'Answer a riddle out loud.'],
  ['ENTER <code>', 'Type a code on a keypad.'],
  ['INVENTORY (I)', 'What you are carrying.'],
  ['HINT', 'A nudge. It costs you rank.'],
  ['SOUND OFF, RESTART, CREDITS', 'The rest.'],
];

export function HowToPlay() {
  return (
    <div className="page prose-page">
      <Cmd dir="HOWTO">TYPE HOWTO.TXT</Cmd>
      <h1 className="h-page">How to play</h1>
      <p className="lede">
        {BRAND.game} is played by typing short commands, like an old adventure game. Read what's on the screen, decide what
        to do, type it, press <kbd>ENTER</kbd>.
      </p>

      <Box title="COMMANDS">
        <dl className="cmds">
          {COMMANDS.map(([c, d]) => (
            <div key={c}>
              <dt>{c}</dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
        <p className="dim">
          Words like THE, A and WITH are ignored, so <kbd>OPEN THE DOOR</kbd> and <kbd>OPEN DOOR</kbd> are the same.
        </p>
      </Box>

      <div className="two">
        <section>
          <h2 className="h-sec">Walk the room</h2>
          <p>
            A room's description never lists everything in it. Step north, south, east or west inside a room and you'll
            find corners, walls and things you couldn't see from the door. If you're stuck, you probably haven't looked
            everywhere.
          </p>
        </section>
        <section>
          <h2 className="h-sec">No looking things up</h2>
          <p>
            Every code, riddle and answer is somewhere in the game: on a note, a wall, a clock, a screen. You never need a
            search engine. Write things down: players with a pencil do better.
          </p>
        </section>
      </div>

      <section>
        <h2 className="h-sec">Hints</h2>
        <p>
          Type <kbd>HINT</kbd> for a nudge. Each hint says a little more than the one before, so take them one at a time.
          Using hints lowers the rank you get at the end of a chapter. The last line of a hint says exactly what to type:
          that line costs a hint token. You get {FREE} free tokens a day; more come in hint packs, and {BRAND.net} members never pay
          for one (<Link to="/disks">see the disks</Link>).
        </p>
      </section>

      <section>
        <h2 className="h-sec">The computer itself</h2>
        <p>
          You're playing on a {BRAND.pc} running {BRAND.dos}. At its <code>C:\&gt;</code> prompt the usual commands work:{' '}
          <kbd>DIR</kbd>, <kbd>CD</kbd>, <kbd>TYPE</kbd>, <kbd>CLS</kbd>, <kbd>VER</kbd>, <kbd>MEM</kbd>, <kbd>DATE</kbd>,{' '}
          <kbd>TIME</kbd>. Type <kbd>{BRAND.exe}</kbd> to go back to the game. Poke around: an old PC has more on it than you'd
          think.
        </p>
      </section>

      <section>
        <h2 className="h-sec">Saving</h2>
        <p>
          Your progress saves itself, on the device you're playing on. To carry on somewhere else, go to{' '}
          <strong>MAIN MENU › USER › Export save code</strong>, and import the code on the other device. A save code moves
          your progress, not your purchases: use <strong>Restore purchases</strong> in the shop for those, or a free{' '}
          {BRAND.net} account, which keeps your save and your purchases on every device.
        </p>
      </section>

      <section>
        <h2 className="h-sec">On a phone</h2>
        <p>
          The game shows an old beige monitor with a keyboard below it: tap its keys to type. In the settings you can change
          the phosphor colour, the text speed, the scanlines and the sound, and turn on a tiny buzz for each key.
        </p>
      </section>

      <div className="page-cta">
        <PlayBtn />
      </div>
    </div>
  );
}
