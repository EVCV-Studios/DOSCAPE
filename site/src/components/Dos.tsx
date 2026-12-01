// The building blocks every page is made of: text-mode windows, a prompt
// line before each heading, DOS-style buttons, the logo.

import type { ReactNode } from 'react';
import { Link } from '../router';
import { APPS, PLAY_URL } from '../config';
import { BRAND } from '../../../src/brand';

/** A line as if typed at the prompt: "C:\DOSCAPE>TYPE HOWTO.TXT". Decorative. */
export function Cmd({ children, dir = '' }: { children: ReactNode; dir?: string }) {
  return (
    <p className="cmd" aria-hidden="true">
      C:\{BRAND.game}
      {dir && `\\${dir}`}&gt;<span className="cmd-typed">{children}</span>
    </p>
  );
}

/** A text-mode window: a double-line frame with its title set in the top edge. */
export function Box({
  title,
  children,
  className = '',
  as: Tag = 'section',
  id,
}: {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article' | 'aside';
  id?: string;
}) {
  return (
    <Tag className={`box ${className}`} id={id}>
      {title && (
        <h2 className="box-title">
          <span>{title}</span>
        </h2>
      )}
      <div className="box-body">{children}</div>
    </Tag>
  );
}

/** "< Play now >": a DOS dialog button. `to` is a page of the site; `href` anything else. */
export function Btn({ to, href, children, primary, download }: { to?: string; href?: string; children: ReactNode; primary?: boolean; download?: boolean }) {
  const cls = `btn${primary ? ' btn-primary' : ''}`;
  const inner = (
    <>
      <span aria-hidden="true">&lt; </span>
      {children}
      <span aria-hidden="true"> &gt;</span>
    </>
  );
  if (to) return <Link to={to} className={cls}>{inner}</Link>;
  return (
    <a href={href} className={cls} download={download || undefined}>
      {inner}
    </a>
  );
}

export function PlayBtn({ children = 'Play Disk 1 free' }: { children?: ReactNode }) {
  return (
    <Btn href={PLAY_URL} primary>
      {children}
    </Btn>
  );
}

/** The pixel logo (art/logo/doscape-logo.svg), sized by CSS. */
export function Logo({ className = '' }: { className?: string }) {
  return <img className={`logo ${className}`} src="/media/logo.svg" alt={BRAND.game} width={670} height={120} />;
}

/** "Web: play now · App Store: coming soon · ...". */
export function Platforms() {
  return (
    <ul className="platforms">
      <li>
        <a href={PLAY_URL}>Web browser</a> <span className="tag tag-on">PLAY NOW</span>
      </li>
      {Object.values(APPS).map((a) => (
        <li key={a.label}>
          {a.live ? <a href={a.url}>{a.label}</a> : a.label}{' '}
          <span className={`tag${a.live ? ' tag-on' : ''}`}>{a.live ? 'OUT NOW' : 'COMING SOON'}</span>
        </li>
      ))}
    </ul>
  );
}
