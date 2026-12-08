// The lost clusters (site/src/secrets.ts) outside the prompt: the counter in
// the menu bar (it appears once the first is found), the notice that says
// what was just found, and the cheat code that glitches the screen.

import { useEffect, useState } from 'react';
import { GEMS, foundGems, gemById, findGem, type GemEvent, type GemId } from '../secrets';
import { typeAtPrompt } from './Prompt';

/** "◆ 3/10" in the menu bar. Opens GEMS.LOG at the prompt. */
export function GemCounter() {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(foundGems().length);
    const on = () => setN(foundGems().length);
    window.addEventListener('gem', on);
    return () => window.removeEventListener('gem', on);
  }, []);
  if (!n) return null;
  return (
    <button type="button" className="gem-counter" onClick={() => typeAtPrompt('TYPE GEMS.LOG')} aria-label={`Lost clusters recovered: ${n} of ${GEMS.length}. Show the list.`}>
      ◆ {n}/{GEMS.length}
    </button>
  );
}

/** "LOST CLUSTER RECOVERED": the text of a gem found anywhere but the prompt (which prints its own). */
export function GemToast() {
  const [gem, setGem] = useState<GemId | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const { id, atPrompt } = (e as CustomEvent<GemEvent>).detail;
      if (!id || atPrompt) return;
      setGem(id);
    };
    window.addEventListener('gem', on);
    return () => window.removeEventListener('gem', on);
  }, []);
  const g = gem ? gemById(gem) : null;
  return (
    <div className="gem-toast-wrap" aria-live="polite">
      {g && (
        <div className="gem-toast box" role="status">
          <h2 className="box-title">
            <span>◆ LOST CLUSTER {foundGems().length}/{GEMS.length}</span>
          </h2>
          <div className="box-body">
            <p className="gem-toast-title">
              {g.file}: {g.title}
            </p>
            <pre className="gem-toast-text">{g.text.join('\n')}</pre>
            <button type="button" className="btn" onClick={() => setGem(null)}>
              <span aria-hidden="true">&lt; </span>OK<span aria-hidden="true"> &gt;</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const CODE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];

/** Up, up, down, down, left, right, left, right, B, A: the screen loses its hold for a moment. */
export function useCheatCode() {
  useEffect(() => {
    let at = 0;
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      at = k === CODE[at] ? at + 1 : k === CODE[0] ? 1 : 0;
      if (at < CODE.length) return;
      at = 0;
      const root = document.documentElement.classList;
      root.add('glitch');
      setTimeout(() => root.remove('glitch'), 1600);
      findGem('konami');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
