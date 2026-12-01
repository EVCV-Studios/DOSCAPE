// A legal page, rendered from its markdown draft in site/legal/.

import { useEffect, useState } from 'react';
import { hasLegal, loadLegal, LEGAL_PAGES } from '../legal';
import { Link } from '../router';
import { NotFound } from './NotFound';
import { applyHead } from '../head';
import { Cmd } from '../components/Dos';
import { SUPPORT_EMAIL } from '../config';

/** Pages a solicitor is still reviewing; they show a short note until that is done. */
const UNDER_REVIEW = new Set(['terms-of-service', 'privacy-policy', 'cookie-policy', 'childrens-privacy']);

/** Mark the "[Effective Date]"-style blanks the owner still has to fill in. */
export function markPlaceholders(html: string): string {
  return html.replace(/\[([^\]<>]{2,120})\](?!\()/g, '<mark class="placeholder">[$1]</mark>');
}

/** Pages already rendered, by slug: the build fills this in (entry-server.tsx). */
export const renderedLegal: Record<string, string> = {};

/** "terms-of-service" -> "TERMS.TXT" for the prompt line. */
const dosName = (slug: string) => `${slug.split('-')[0].toUpperCase().slice(0, 8)}.TXT`;

export function Legal({ slug }: { slug: string }) {
  const [html, setHtml] = useState<string | null>(() => renderedLegal[slug] ?? null);

  useEffect(() => {
    let live = true;
    const md = loadLegal(slug);
    if (!md) return;
    Promise.all([md, import('marked')]).then(([text, { marked }]) => {
      if (!live) return;
      setHtml(markPlaceholders(marked.parse(text, { async: false, breaks: true })));
      const title = /^#\s+(.+)$/m.exec(text)?.[1];
      if (title) applyHead(`/legal/${slug}`, title);
    });
    return () => {
      live = false;
    };
  }, [slug]);

  if (!hasLegal(slug)) return <NotFound />;

  return (
    <div className="page legal-page">
      <Cmd dir="LEGAL">TYPE {dosName(slug)}</Cmd>
      {UNDER_REVIEW.has(slug) && (
        <p className="legal-review" role="note">
          This page is a draft under legal review and may change. Questions to{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
      )}
      <article className="prose" aria-busy={html === null}>
        {html === null ? <p className="loading">Reading file...</p> : <div dangerouslySetInnerHTML={{ __html: html }} />}
      </article>
      <nav className="legal-more" aria-label="Other legal pages">
        <h2 className="h-sec">Other legal pages</h2>
        <ul>
          {LEGAL_PAGES.filter((p) => p.slug !== slug).map((p) => (
            <li key={p.slug}>
              <Link to={`/legal/${p.slug}`}>{p.label}</Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
