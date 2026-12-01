// The DOS screen around every page: a menu bar along the top (like an old
// text-mode program), the page, the footer, and the prompt along the bottom.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, usePath } from '../router';
import { PLAY_URL, SUPPORT_EMAIL } from '../config';
import { LEGAL_PAGES } from '../legal';
import { SOCIAL } from '../social';
import { Prompt } from './Prompt';
import { Options, openOptions } from './Options';
import { Breakdown } from './Breakdown';
import { GemCounter, GemToast, useCheatCode } from './Gems';
import { BRAND } from '../../../src/brand';

/** The site's pages, in menu order. The first letter is the hot key shown in the menu bar. */
export const NAV = [
  { to: '/how-to-play', label: 'How to play' },
  { to: '/disks', label: 'Disks' },
  { to: '/news', label: 'News' },
  { to: '/support', label: 'Help' },
  { to: '/press', label: 'Press' },
];

function NavLinks({ onGo }: { onGo?: () => void }) {
  const path = usePath();
  return (
    <ul>
      {NAV.map((n) => (
        <li key={n.to}>
          <Link to={n.to} aria-current={path === n.to ? 'page' : undefined} onClick={onGo}>
            <span className="hot">{n.label[0]}</span>
            {n.label.slice(1)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Small screens: the menu drops down as a text-mode dialog. */
function MobileMenu() {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const path = usePath();

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    document.body.classList.add('menu-open');
    panel.current?.querySelector<HTMLElement>('a')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
      if (e.key === 'Tab' && panel.current) {
        const items = [...panel.current.querySelectorAll<HTMLElement>('a, button')];
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('menu-open');
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button ref={button} className="menu-button" aria-label="Menu" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen((o) => !o)}>
        {open ? 'Close' : 'Menu'}
      </button>
      <div ref={panel} id="site-menu" className="menu-panel box" role="dialog" aria-modal="true" aria-label="Menu" hidden={!open}>
        <h2 className="box-title">
          <span>MAIN MENU</span>
        </h2>
        <nav aria-label="Site" className="box-body">
          <ul>
            <li>
              <Link to="/" onClick={() => setOpen(false)}>
                <span className="hot">H</span>ome
              </Link>
            </li>
          </ul>
          <NavLinks onGo={() => setOpen(false)} />
          <a className="btn btn-primary" href={PLAY_URL}>
            <span aria-hidden="true">&lt; </span>Play {BRAND.game}
            <span aria-hidden="true"> &gt;</span>
          </a>
        </nav>
      </div>
    </>
  );
}

/** The cheat code only works on the home page (its clue says so). */
function CheatCode() {
  useCheatCode();
  return null;
}

export function Layout({ children }: { children: ReactNode }) {
  const path = usePath();
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="menubar">
        <Link to="/" className="menubar-brand" aria-label={`${BRAND.game} home`}>
          <img src="/media/press/doscape-icon.svg" alt="" width={18} height={12} />
          {BRAND.game}
        </Link>
        <nav className="menubar-nav" aria-label="Site">
          <NavLinks />
        </nav>
        <div className="menubar-actions">
          <GemCounter />
          <Options />
          <a className="menubar-play" href={PLAY_URL}>
            <span aria-hidden="true">► </span>Play
          </a>
          <MobileMenu />
        </div>
      </header>
      <main id="main">{children}</main>
      <footer className="site-footer">
        <div className="footer-grid">
          <div className="footer-brand">
            <p className="footer-name">{BRAND.game}</p>
            <p className="dim">{BRAND.slogan}</p>
            <p>
              A text escape room on a 1993 PC.
              <br />
              By {BRAND.publisher}.
            </p>
            <button type="button" className="btn footer-options" onClick={openOptions}>
              <span aria-hidden="true">&lt; </span>Colours and text size<span aria-hidden="true"> &gt;</span>
            </button>
          </div>
          <nav aria-label="Game">
            <h2>GAME</h2>
            <ul>
              <li>
                <a href={PLAY_URL}>Play now</a>
              </li>
              {NAV.map((n) => (
                <li key={n.to}>
                  <Link to={n.to}>{n.label}</Link>
                </li>
              ))}
              <li>
                <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
              </li>
            </ul>
          </nav>
          {SOCIAL.length > 0 && (
            <nav aria-label="Follow">
              <h2>FOLLOW</h2>
              <ul>
                {SOCIAL.map((s) => (
                  <li key={s.label}>
                    <a href={s.href} rel="me noopener">
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <nav aria-label="Legal">
            <h2>LEGAL</h2>
            <ul>
              {LEGAL_PAGES.map((p) => (
                <li key={p.slug}>
                  <Link to={`/legal/${p.slug}`}>{p.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="footer-notices">
          <p>
            <strong>Accessibility.</strong> This site is built to work with a keyboard, a screen reader or a mouse, and
            the typing effects stop when your device asks for less motion. Read our{' '}
            <Link to="/legal/accessibility-statement">Accessibility Statement</Link>.
          </p>
          <p>
            <strong>Made with AI.</strong> This website and the game were made with the help of AI tools, checked by
            people. Read our <Link to="/legal/ai-policy">AI Policy</Link>.
          </p>
        </div>
        <p className="footer-small">
          {BRAND.game} is a game by {BRAND.owner}, registered in England and Wales, company number 13570383. Registered
          office: 28 Oak Tree Lane, Cookhill, Alcester, Warwickshire, B49 5LH, United Kingdom. VAT number GB389265053. ICO
          registration number ZB232228. {BRAND.company}, {BRAND.pc} and {BRAND.dos} are made up for the game.
          <br />© {new Date().getFullYear()} {BRAND.owner}. No ads, no tracking cookies.
        </p>
      </footer>
      <Prompt />
      <GemToast />
      <Breakdown />
      {path === '/' && <CheatCode />}
    </>
  );
}
