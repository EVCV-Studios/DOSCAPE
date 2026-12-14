// Melting text (a trainer toy): each word is wrapped when its line is printed, then sags when the
// next command is typed. The newest text stays crisp, and melted words can still be read.
// The wrapping happens once, as the line is printed, so a screen reader does not hear it twice.

import './eggs.css';

export function wrapWords(el: HTMLElement) {
  const text = el.textContent ?? '';
  if (!text.trim() || el.classList.contains('eg-melt')) return;
  el.classList.add('eg-melt');
  el.replaceChildren(...text.split(/(\s+)/).filter(Boolean).map((part) => {
    if (!part.trim()) return document.createTextNode(part);
    const w = document.createElement('span');
    w.textContent = part;
    const r = Math.random;
    w.style.setProperty('--sy', (1.05 + r() * 0.5).toFixed(2));
    w.style.setProperty('--dy', `${(r() * 0.3).toFixed(2)}em`);
    w.style.setProperty('--sk', `${(r() * 14 - 7).toFixed(1)}deg`);
    w.style.transitionDelay = `${Math.round(r() * 900)}ms`;
    return w;
  }));
}

/** Let go of everything printed so far. */
export function meltOld(screen: HTMLElement) {
  for (const el of screen.querySelectorAll('.eg-melt:not(.gone)')) el.classList.add('gone');
}
