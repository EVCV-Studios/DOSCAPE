// Options, in the menu bar on every page: screen colour, contrast, text size,
// scanlines, glow and animation (site/src/display.ts). It drops down like an
// old text-mode program's menu. Everything in it is an ordinary form control,
// so it works with a keyboard and a screen reader; Escape closes it.

import { useEffect, useRef, useState } from 'react';
import { DEFAULT_DISPLAY, PHOSPHORS, loadDisplay, setDisplay, type Display } from '../display';

/** Other parts of the site can open the menu (the footer's link, the prompt's OPTIONS). */
export const openOptions = () => window.dispatchEvent(new Event('open-options'));

export function Options() {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Display>(DEFAULT_DISPLAY);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setD(loadDisplay());
    const onChange = (e: Event) => setD((e as CustomEvent<Display>).detail);
    const onOpen = () => {
      setOpen(true);
      button.current?.scrollIntoView?.({ block: 'nearest' });
    };
    window.addEventListener('display', onChange);
    window.addEventListener('open-options', onOpen);
    return () => {
      window.removeEventListener('display', onChange);
      window.removeEventListener('open-options', onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('input:checked, input')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const set = (c: Partial<Display>) => setD(setDisplay(c));

  return (
    <div className="options">
      <button
        ref={button}
        type="button"
        className="options-button"
        aria-expanded={open}
        aria-controls="display-options"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="hot">O</span>ptions
      </button>
      <div ref={panel} id="display-options" className="options-panel box" role="dialog" aria-label="Display options" hidden={!open}>
        <h2 className="box-title">
          <span>DISPLAY OPTIONS</span>
        </h2>
        <div className="box-body">
          <fieldset>
            <legend>Screen colour</legend>
            {PHOSPHORS.map((p) => (
              <label key={p.id} className={`opt opt-swatch opt-${p.id}`}>
                <input type="radio" name="opt-phosphor" checked={d.phosphor === p.id} onChange={() => set({ phosphor: p.id })} />
                <span className="opt-mark" aria-hidden="true" />
                {p.label}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Text size</legend>
            <label className="opt">
              <input type="radio" name="opt-size" checked={d.size === 'normal'} onChange={() => set({ size: 'normal' })} />
              <span className="opt-mark" aria-hidden="true" />
              Normal
            </label>
            <label className="opt">
              <input type="radio" name="opt-size" checked={d.size === 'large'} onChange={() => set({ size: 'large' })} />
              <span className="opt-mark" aria-hidden="true" />
              Large
            </label>
          </fieldset>
          <fieldset>
            <legend>Easier to read</legend>
            <label className="opt opt-check">
              <input type="checkbox" checked={d.contrast === 'high'} onChange={(e) => set({ contrast: e.target.checked ? 'high' : 'normal' })} />
              <span className="opt-mark" aria-hidden="true" />
              High contrast
            </label>
            <label className="opt opt-check">
              <input type="checkbox" checked={d.scanlines} onChange={(e) => set({ scanlines: e.target.checked })} />
              <span className="opt-mark" aria-hidden="true" />
              Scanlines
            </label>
            <label className="opt opt-check">
              <input type="checkbox" checked={d.glow} onChange={(e) => set({ glow: e.target.checked })} />
              <span className="opt-mark" aria-hidden="true" />
              Screen glow
            </label>
            <label className="opt opt-check">
              <input type="checkbox" checked={d.motion === 'auto'} onChange={(e) => set({ motion: e.target.checked ? 'auto' : 'off' })} />
              <span className="opt-mark" aria-hidden="true" />
              Animations
            </label>
          </fieldset>
          <div className="options-foot">
            <button type="button" className="btn" onClick={() => set(DEFAULT_DISPLAY)}>
              <span aria-hidden="true">&lt; </span>Reset<span aria-hidden="true"> &gt;</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setOpen(false);
                button.current?.focus();
              }}
            >
              <span aria-hidden="true">&lt; </span>OK<span aria-hidden="true"> &gt;</span>
            </button>
          </div>
          <p className="options-note dim">Animations also stay off if your device asks for reduced motion. These choices are for this website; the game has its own in its Settings.</p>
        </div>
      </div>
    </div>
  );
}
