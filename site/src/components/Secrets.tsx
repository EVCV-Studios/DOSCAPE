// Home-page secrets that need no typing, so they can be found on a phone too
// (the list is in site/src/secrets.ts).

import { useRef, useState } from 'react';
import { findGem } from '../secrets';

/** An invisible button over the padlock in the logo. Rattle it three times. */
export function Padlock() {
  const [shake, setShake] = useState(0);
  const n = useRef(0);
  return (
    <button
      type="button"
      // Two classes in turn restart the rattle each click, without re-creating the button (which would drop keyboard focus).
      className={`padlock${shake ? ` padlock-shake-${shake % 2}` : ''}`}
      aria-label="Rattle the padlock"
      onClick={() => {
        n.current += 1;
        setShake((s) => s + 1);
        if (n.current >= 3) findGem('padlock');
      }}
    />
  );
}

/** Power toggled six times in four seconds: the fuse goes. Returns a click handler and whether it's blown. */
export function useFuse(): [() => boolean, boolean] {
  const clicks = useRef<number[]>([]);
  const [blown, setBlown] = useState(false);
  const click = () => {
    const now = Date.now();
    clicks.current = [...clicks.current.filter((t) => now - t < 4000), now];
    if (clicks.current.length < 6) return false;
    clicks.current = [];
    setBlown(true);
    setTimeout(() => setBlown(false), 4000);
    findGem('fuse');
    return true;
  };
  return [click, blown];
}
