// What happens when someone types FORMAT C: and says Y. The site "formats":
// the page drains away line by line, the screen goes dark, and DOS asks the
// question the game is named after. Escape (the button, or the Esc key) is
// the way out, and a lost cluster. Nothing is really lost: it's all a picture.

import { useEffect, useRef, useState } from 'react';
import { BREAKDOWN_EVENT } from './Prompt';
import { findGem } from '../secrets';
import { BRAND } from '../../../src/brand';

type Phase = 'off' | 'wipe' | 'dead' | 'abort';

const reduced = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';

export function Breakdown() {
  const [phase, setPhase] = useState<Phase>('off');
  const [pct, setPct] = useState(0);
  const dialog = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const start = () => {
      back.current = document.activeElement as HTMLElement | null;
      if (reduced()) {
        setPhase('dead');
        return;
      }
      setPct(0);
      setPhase('wipe');
    };
    window.addEventListener(BREAKDOWN_EVENT, start);
    return () => window.removeEventListener(BREAKDOWN_EVENT, start);
  }, []);

  // The format's progress, then the crash.
  useEffect(() => {
    if (phase !== 'wipe') return;
    document.documentElement.classList.add('formatting');
    let n = 0;
    const t = setInterval(() => {
      n = Math.min(100, n + 7);
      setPct(n);
      if (n >= 100) {
        clearInterval(t);
        setTimeout(() => setPhase('dead'), 350);
      }
    }, 90);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    const root = document.documentElement.classList;
    if (phase === 'off') {
      root.remove('formatting', 'formatted');
      return;
    }
    if (phase === 'dead' || phase === 'abort') {
      root.add('formatted');
      dialog.current?.querySelector<HTMLElement>('button')?.focus();
    }
    document.body.classList.add('menu-open');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase !== 'wipe') {
        e.preventDefault();
        escape();
      }
      if (e.key === 'Tab' && dialog.current) {
        const b = [...dialog.current.querySelectorAll<HTMLElement>('button')];
        if (!b.length) return;
        const i = b.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('menu-open');
      document.removeEventListener('keydown', onKey);
    };
  });

  const escape = () => {
    findGem('format');
    setPhase('off');
    requestAnimationFrame(() => back.current?.focus?.());
  };

  if (phase === 'off') return null;
  return (
    <div className="breakdown" role="alertdialog" aria-modal="true" aria-labelledby="bd-title" aria-describedby="bd-text" ref={dialog}>
      {phase === 'wipe' ? (
        <pre className="bd-format" aria-live="polite">
          {`Formatting 120M\n${pct} percent completed.`}
        </pre>
      ) : (
        <div className="bd-dead">
          <p id="bd-text">
            {phase === 'abort'
              ? 'Abort is not an option. It never was.'
              : `Bad or missing command interpreter.\nThe ${BRAND.game} website has been formatted.`}
          </p>
          <h2 id="bd-title" className="bd-question">
            {BRAND.slogan}
          </h2>
          <div className="bd-buttons">
            <button type="button" className="btn" onClick={() => setPhase('abort')}>
              <span className="hot">A</span>bort
            </button>
            <button type="button" className="btn" onClick={() => location.reload()}>
              <span className="hot">R</span>etry
            </button>
            <button type="button" className="btn btn-primary" onClick={escape}>
              <span className="hot">E</span>scape
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
