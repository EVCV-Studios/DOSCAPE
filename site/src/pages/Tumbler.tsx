// TUMBLER's homepage, circa 1996 (site/src/homepage.ts). Drawn outside the site's
// own layout: a grey page in the browser's default serif, blue links, a marquee,
// a hit counter, a guestbook and a web ring. Motion stops for reduced motion.

import { useEffect, useState } from 'react';
import { Link } from '../router';
import { BRAND } from '../../../src/brand';
import { GUESTBOOK, WEBRING, counterDigits, ringStep } from '../homepage';

const HITS_KEY = 'doscape.site.hits';

function useVisits(): number {
  const [visits, setVisits] = useState(0);
  useEffect(() => {
    let n = 1;
    try {
      n = (Number(localStorage.getItem(HITS_KEY)) || 0) + 1;
      localStorage.setItem(HITS_KEY, String(n));
    } catch { /* storage off: count this one */ }
    setVisits(n);
  }, []);
  return visits;
}

export function Tumbler() {
  const visits = useVisits();
  const [ring, setRing] = useState(0);
  const [ringSays, setRingSays] = useState('');
  const [signed, setSigned] = useState(false);

  const follow = (how: 'prev' | 'next' | 'random') => {
    const i = ringStep(ring, how);
    setRing(i);
    setRingSays(`${WEBRING[i].name}: ${WEBRING[i].status}`);
  };

  return (
    <div className="hp96">
      <main className="hp96-page">
        <div className="hp96-banner">
          <h1>
            Welcome to <span className="hp96-name">TUMBLER</span>'s Home Page
            <br />
            on the World Wide Web!
          </h1>
        </div>

        <div className="hp96-marquee" aria-hidden="true">
          <span>*** THE KEYHOLE BBS 1991-1996 *** gone but not forgotten *** thanks for calling *** NO CARRIER ***</span>
        </div>
        <p className="hp96-sr">The Keyhole BBS, 1991 to 1996. Gone but not forgotten. Thanks for calling.</p>

        <div className="hp96-construct" role="img" aria-label="Under construction sign">
          <span className="hp96-stripes" aria-hidden="true" />
          <strong>UNDER CONSTRUCTION</strong>
          <span className="hp96-stripes" aria-hidden="true" />
        </div>
        <p className="hp96-center">
          <em>This page is always under construction. So am I.</em>
        </p>

        <hr />

        <h2>About me</h2>
        <p>
          Hi! I'm TUMBLER. From 1991 I ran <b>THE KEYHOLE</b>, a one-line bulletin board for people who stay up too late. You
          dialled in at 2400 baud, read the posts, played the door games and logged off before your mum picked up the phone.
        </p>
        <p>
          The board closed this year. Everybody is on the Web now, so here I am too. I made this page myself with a text editor
          and three cups of tea. <span className="hp96-new">NEW!</span> It has a guestbook.
        </p>

        <h2>Things on this page</h2>
        <ul>
          <li><a href="#guestbook">My guestbook</a> (please sign!!)</li>
          <li><a href="#meridian">THE MERIDIAN high scores</a>, frozen forever</li>
          <li><a href="#ring">The Night Shift Webring</a></li>
          <li><Link to="/">Back to 1993</Link> ({BRAND.game}, the old PC in the storage room)</li>
        </ul>

        <hr />

        <h2 id="meridian">THE MERIDIAN: final TOP PORTERS</h2>
        <p>The door game ran until the very last night. Nobody ever reached Room 4. Well. Nobody who logged off.</p>
        <table className="hp96-table">
          <thead>
            <tr><th scope="col">Porter</th><th scope="col">Best floor</th></tr>
          </thead>
          <tbody>
            <tr><td>ROOM4</td><td>13</td></tr>
            <tr><td>LANTERN</td><td>11</td></tr>
            <tr><td>MOTHBALL</td><td>7</td></tr>
            <tr><td>NIGHTJAR</td><td>4</td></tr>
          </tbody>
        </table>

        <hr />

        <h2 id="guestbook">My Guestbook</h2>
        <ol className="hp96-book">
          {GUESTBOOK.map((e) => (
            <li key={e.name + e.date}>
              <p className="hp96-who">
                <b>{e.name}</b> <small>({e.date}{e.from ? `, from ${e.from}` : ''})</small>
              </p>
              <p>{e.text}</p>
            </li>
          ))}
        </ol>
        <p className="hp96-center">
          <button type="button" className="hp96-btn" onClick={() => setSigned(true)}>Sign my guestbook!</button>
        </p>
        <p className="hp96-center" role="status">
          {signed ? 'Thanks! Sadly the guestbook is full. It has been full since 1997.' : ''}
        </p>

        <hr />

        <div id="ring" className="hp96-ring">
          <h2>The Night Shift Webring</h2>
          <p>This site is a member of the Night Shift Webring: home pages for people who are awake when they shouldn't be.</p>
          <p className="hp96-center">
            <button type="button" className="hp96-btn" onClick={() => follow('prev')}>&lt;&lt; Prev</button>{' '}
            <button type="button" className="hp96-btn" onClick={() => follow('random')}>Random</button>{' '}
            <button type="button" className="hp96-btn" onClick={() => follow('next')}>Next &gt;&gt;</button>
          </p>
          <p className="hp96-center" role="status">{ringSays}</p>
        </div>

        <hr />

        <div className="hp96-foot">
          <p>
            You are visitor number{' '}
            <span className="hp96-counter" aria-label={String(Number(counterDigits(visits)))}>
              {counterDigits(visits).split('').map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
            </span>
          </p>
          <p>Best viewed with any browser at 640 x 480 in 256 colours.</p>
          <p>Email me: tumbler@keyhole (it doesn't work any more)</p>
          <p><small>Last updated 11/04/96. Made up, like everything on this page.</small></p>
        </div>
      </main>
    </div>
  );
}
