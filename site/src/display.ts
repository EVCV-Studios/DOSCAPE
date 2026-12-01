// The site's display options (Options in the menu bar, or COLOR at the prompt):
// screen colour, contrast, text size, scanlines, glow and animation. Saved
// for the website only (the game has its own settings). site/public/display.js
// applies the saved choice before the first paint, so nothing flashes; keep the
// two in step.

export type Phosphor = 'green' | 'amber' | 'white' | 'paper';
export const PHOSPHORS: { id: Phosphor; label: string }[] = [
  { id: 'green', label: 'Green' },
  { id: 'amber', label: 'Amber' },
  { id: 'white', label: 'White' },
  { id: 'paper', label: 'Paper (light)' },
];

export interface Display {
  phosphor: Phosphor;
  /** Brighter text, darker background, no glow or scanlines. */
  contrast: 'normal' | 'high';
  size: 'normal' | 'large';
  scanlines: boolean;
  glow: boolean;
  /** 'auto' follows the device's "reduce motion" setting. */
  motion: 'auto' | 'off';
}

export const DEFAULT_DISPLAY: Display = { phosphor: 'green', contrast: 'normal', size: 'normal', scanlines: true, glow: true, motion: 'auto' };

const KEY = 'doscape.site.display';

/** Anything stored that isn't a valid choice falls back to the default. */
export function fixDisplay(raw: unknown): Display {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Display, unknown>>;
  return {
    phosphor: PHOSPHORS.some((p) => p.id === d.phosphor) ? (d.phosphor as Phosphor) : DEFAULT_DISPLAY.phosphor,
    contrast: d.contrast === 'high' ? 'high' : 'normal',
    size: d.size === 'large' ? 'large' : 'normal',
    scanlines: d.scanlines !== false,
    glow: d.glow !== false,
    motion: d.motion === 'off' ? 'off' : 'auto',
  };
}

export function loadDisplay(): Display {
  try {
    return fixDisplay(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return DEFAULT_DISPLAY;
  }
}

/** The data-* attributes on <html> that styles.css reads. */
export function applyDisplay(d: Display): void {
  const r = document.documentElement.dataset;
  r.phosphor = d.phosphor;
  r.contrast = d.contrast;
  r.size = d.size;
  r.scanlines = d.scanlines ? 'on' : 'off';
  r.glow = d.glow ? 'on' : 'off';
  r.motion = d.motion;
}

/** Change some options: applied at once, saved, and announced to every control showing them. */
export function setDisplay(change: Partial<Display>): Display {
  const d = fixDisplay({ ...loadDisplay(), ...change });
  applyDisplay(d);
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* storage blocked: it lasts for this page */
  }
  window.dispatchEvent(new CustomEvent<Display>('display', { detail: d }));
  return d;
}
