// The real game, on an old beige monitor, right on the home page. Nothing
// loads until the visitor presses the power button: then the game itself
// (/play/) boots inside the screen. On small screens it opens full screen
// instead, where the game shows its own on-screen keyboard.

import { useState } from 'react';
import { PLAY_URL } from '../config';
import { BRAND } from '../../../src/brand';
import { useFuse } from './Secrets';

export function Demo() {
  const [on, setOn] = useState(false);
  const [toggle, blown] = useFuse();
  return (
    <section className="demo" aria-labelledby="demo-title">
      <h2 id="demo-title" className="sr-only">
        Try {BRAND.game} here
      </h2>
      <div className="monitor">
        <div className="monitor-glass">
          {blown ? (
            <div className="monitor-off monitor-blown" role="status">
              <p>*pop*</p>
            </div>
          ) : on ? (
            <iframe className="monitor-game" src={PLAY_URL} title={`${BRAND.game}: the game`} allow="autoplay; clipboard-write" />
          ) : (
            <div className="monitor-off">
              <p>
                {BRAND.pc}
                <br />
                <span className="dim">Press the power button to try it here.</span>
              </p>
            </div>
          )}
        </div>
        <div className="monitor-chin">
          <span className="monitor-badge" aria-hidden="true">
            {BRAND.company}
          </span>
          <button
            type="button"
            className={`monitor-power${on ? ' is-on' : ''}`}
            aria-pressed={on}
            onClick={(e) => {
              if (blown) return;
              if (toggle()) {
                setOn(false);
                return;
              }
              // Phones and small windows: the game needs the whole screen.
              if (window.matchMedia('(max-width: 759px)').matches) {
                location.assign(PLAY_URL);
                return;
              }
              setOn((v) => !v);
              if (!on) (e.currentTarget.closest('.monitor')?.querySelector('iframe') as HTMLIFrameElement | null)?.focus();
            }}
          >
            <span className="monitor-led" aria-hidden="true" />
            {on ? 'Power off' : 'Power on'}
          </button>
        </div>
      </div>
      <p className="demo-note dim">
        It's the whole game, Disk 1 and all. Click the screen and start typing. Or <a href={PLAY_URL}>play full screen</a>.
      </p>
    </section>
  );
}
