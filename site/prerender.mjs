// After the site is built: writes every page to its own HTML file with its
// own <head> (title, description, share tags, structured data), plus
// 404.html, sitemap.xml, robots.txt, news.json and news.xml. Search engines
// and social apps read these without running any JavaScript.
//
// Cloudflare Pages serves /how-to-play from how-to-play.html, and 404.html
// for anything else (which also turns off its "every address is index.html"
// fallback, so each page must have a file here).

import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist-site');
const ssrDir = join(root, 'dist-ssr');

// Just enough of a browser for the pages to render: nothing runs effects on
// the server, but a few things read the window as they start.
const mq = (query) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} });
globalThis.window ??= globalThis;
Object.assign(globalThis, { matchMedia: mq, innerWidth: 1280, innerHeight: 800, addEventListener() {}, removeEventListener() {} });

const ssr = await import(pathToFileURL(join(ssrDir, 'entry-server.js')).href);
const { render, pageMeta, pageSchema, INDEXED_PATHS, SITEMAP_PATHS, LEGAL, NEWS, KIND_LABEL, SITE_URL: SITE, BRAND } = ssr;
globalThis.location ??= new URL(SITE + '/');

const template = readFileSync(join(out, 'index.html'), 'utf8');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = (html) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** The questions and answers on a page of <details class="faq"> blocks. */
function faqOf(html) {
  const found = [];
  const re = /<details class="faq[^"]*"><summary>([\s\S]*?)<\/summary><div class="faq-answer">([\s\S]*?)<\/div><\/details>/g;
  for (let m; (m = re.exec(html)); ) found.push({ q: text(m[1]), a: text(m[2]) });
  return found;
}

function head(path, meta, schema) {
  const url = SITE + (path === '/' ? '/' : path);
  const lines = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    meta.noindex ? '<meta name="robots" content="noindex, follow" />' : '',
    path === '/404' ? '' : `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:title" content="${esc(meta.title)}" />`,
    `<meta property="og:description" content="${esc(meta.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(SITE + meta.image)}" />`,
    `<meta property="og:image:alt" content="${esc(meta.imageAlt)}" />`,
    `<meta name="twitter:title" content="${esc(meta.title)}" />`,
    `<meta name="twitter:description" content="${esc(meta.description)}" />`,
    `<meta name="twitter:image" content="${esc(SITE + meta.image)}" />`,
    `<link rel="alternate" type="application/rss+xml" title="${esc(BRAND.game)} news" href="${SITE}/news.xml" />`,
    // Not run (it's data), so the Content-Security-Policy doesn't apply; "<" is
    // escaped so no text in it can close the tag.
    `<script type="application/ld+json" id="ld-json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`,
  ];
  return lines.filter(Boolean).join('\n    ');
}

// The template's own per-page tags make way for each page's.
const base = template
  .replace(/\s*<title>[\s\S]*?<\/title>/, '')
  .replace(/\s*<meta name="(description|robots|twitter:title|twitter:description|twitter:image)"[^>]*>/g, '')
  .replace(/\s*<link rel="canonical"[^>]*>/, '')
  .replace(/\s*<meta property="og:(title|description|url|image|image:alt)"[^>]*>/g, '')
  .replace(/\s*<script type="application\/ld\+json"[\s\S]*?<\/script>/, '');
const VIEWPORT = /<meta name="viewport"[^>]*>/;
if (!base.includes('<div id="root"></div>') || !VIEWPORT.test(base)) throw new Error('prerender: dist-site/index.html has no viewport tag or empty #root');

function page(path, legalTitle) {
  const body = render(path);
  const meta = pageMeta(path, legalTitle);
  const schema = pageSchema(path, path === '/support' ? faqOf(body) : undefined);
  return base.replace(VIEWPORT, (tag) => `${tag}\n    ${head(path, meta, schema)}`).replace('<div id="root"></div>', `<div id="root">${body}</div>`);
}

function write(file, data) {
  mkdirSync(dirname(join(out, file)), { recursive: true });
  writeFileSync(join(out, file), data);
}

for (const path of INDEXED_PATHS) write(path === '/' ? 'index.html' : `${path.slice(1)}.html`, page(path));
for (const l of LEGAL) write(`${l.path.slice(1)}.html`, page(l.path, l.title));
write('404.html', page('/404'));

const today = new Date().toISOString().slice(0, 10);
write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${SITEMAP_PATHS.map((p) => `  <url><loc>${SITE}${p}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
  <url><loc>${SITE}/play/</loc><lastmod>${today}</lastmod></url>
</urlset>
`,
);
write('news.json', JSON.stringify({ v: 1, posts: NEWS }));
const rss = NEWS.map(
  (p) => `  <item>
    <title>${esc(`${p.kind === 'issue' && p.fixed ? 'FIXED' : KIND_LABEL[p.kind]}: ${p.title}`)}</title>
    <link>${SITE}/news#${p.id}</link>
    <guid isPermaLink="false">${esc(p.id)}</guid>
    <pubDate>${new Date(`${p.date}T12:00:00Z`).toUTCString()}</pubDate>
    <description>${esc(p.body.join('\n'))}</description>
  </item>`,
);
write(
  'news.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
  <title>${esc(BRAND.game)} news</title>
  <link>${SITE}/news</link>
  <description>Updates, what's coming and fixes for ${esc(BRAND.game)}.</description>
  <language>en-gb</language>
${rss.join('\n')}
</channel>
</rss>
`,
);
// The # line is a clue for snoopers (site/src/mainframe.ts): a made-up phone number, not an address.
write('robots.txt', `User-agent: *\nAllow: /\n\n# LOCK SYSTEMS: night line 555-0110. Staff only. Do not publish.\n\nSitemap: ${SITE}/sitemap.xml\n`);

rmSync(ssrDir, { recursive: true, force: true });
console.log(`prerender: ${INDEXED_PATHS.length} pages, ${LEGAL.length} legal pages, 404, sitemap.xml, robots.txt, news.json, news.xml`);
