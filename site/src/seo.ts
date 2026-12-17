// What each page tells search engines and social apps: its title, its
// description, its share picture, and its structured data (schema.org).
// The build writes these into each page's own HTML file (site/prerender.mjs),
// and the app keeps them up to date as you move between pages (App.tsx).
//
// Rules: titles under about 60 characters, descriptions about 150. Say what's
// on the page; schema must only describe what the page shows (Google treats
// anything else as spam), so no keywords that aren't in the copy.

import { BRAND } from '../../src/brand';
import { DISKS } from '../../src/catalog';
import chapters from 'virtual:chapters';
import { SITE_URL, SUPPORT_EMAIL } from './config';
import { LEGAL_PAGES } from './legal';
import { SOCIAL } from './social';

export interface PageMeta {
  title: string;
  description: string;
  /** Share picture, a path under the site (1200×630). */
  image: string;
  imageAlt: string;
  /** Keep out of search results. */
  noindex?: boolean;
  /** Its name in breadcrumbs (pages under Home). */
  crumb?: string;
}

const G = BRAND.game;
const CHAPTERS = chapters.length;
const HOME_IMAGE = { image: '/media/og-home.png', imageAlt: `${G}: ${BRAND.slogan} A text escape room on a 1993 PC.` };

export const PAGES: Record<string, PageMeta> = {
  '/': {
    title: `${G}: a Text Escape Room on a 1993 DOS PC`,
    description: `Type your way out. ${G} is a retro text escape room on an old DOS computer: ${CHAPTERS} chapters of rooms, codes and riddles. The first disk is free.`,
    ...HOME_IMAGE,
  },
  '/how-to-play': {
    title: `How to Play ${G}: Commands, Walking Around, Hints`,
    description: `Learn ${G} in two minutes: the commands to type, how to walk around a room to find things, using hints, saving, and moving your save to another device.`,
    ...HOME_IMAGE,
    crumb: 'How to play',
  },
  '/disks': {
    title: `${G} Disks: Every Chapter, Pack and Price`,
    description: `Every ${G} story disk and its chapters, the ${BRAND.gui} game packs, the Box Set and ${BRAND.net} membership. Disk 1 is free; Disk 2 is ${DISKS[1].price}.`,
    ...HOME_IMAGE,
    crumb: 'Disks',
  },
  '/news': {
    title: `${G} News: Updates, Coming Soon and Fixes`,
    description: `What's new in ${G}: release notes for every update, what's coming next, and known problems being fixed.`,
    ...HOME_IMAGE,
    crumb: 'News',
  },
  '/support': {
    title: `${G} Help and FAQ: Saves, Purchases, Accounts`,
    description: `Answers about ${G}: what you need to play, saving and save codes, hints, buying disks, restoring purchases, ${BRAND.net} accounts and refunds.`,
    ...HOME_IMAGE,
    crumb: 'Help & support',
  },
  '/press': {
    title: `${G} Press Kit: Fact Sheet, Logo, Screenshots`,
    description: `Everything for writing about ${G}: a fact sheet, descriptions to quote, the logo and icon, screenshots, and who to contact.`,
    ...HOME_IMAGE,
    crumb: 'Press kit',
  },
  // A hidden page (site/src/homepage.ts): kept out of search results and the sitemap.
  '/~tumbler': {
    title: "TUMBLER's Home Page",
    description: 'Welcome to my home page on the World Wide Web! Under construction.',
    ...HOME_IMAGE,
    noindex: true,
  },
  // Another (site/src/mainframe.ts): LOCKNET, the night-shift mainframe.
  '/mainframe': {
    title: 'LOCKNET/OS: Terminal T07',
    description: 'LOCK SYSTEMS LTD. Night shift only.',
    ...HOME_IMAGE,
    noindex: true,
  },
};

export const NOT_FOUND: PageMeta = { title: `File not found | ${G}`, description: 'Bad command or file name.', ...HOME_IMAGE, noindex: true };

/** A page's metadata (legal pages: the title from the document's own heading, if known). */
export function pageMeta(path: string, legalTitle?: string): PageMeta {
  if (PAGES[path]) return PAGES[path];
  const legal = /^\/legal\/([a-z-]+)$/.exec(path);
  const page = legal && LEGAL_PAGES.find((p) => p.slug === legal[1]);
  if (page) {
    return { title: `${legalTitle ?? page.label} | ${G}`, description: `${G}'s ${page.label}.`, ...HOME_IMAGE, noindex: true };
  }
  return NOT_FOUND;
}

/** Every page with its own address (legal pages are added by the build). */
export const INDEXED_PATHS = Object.keys(PAGES);
/** The pages listed in sitemap.xml: every page except noindex ones. */
export const SITEMAP_PATHS = INDEXED_PATHS.filter((p) => !PAGES[p].noindex);

const ORG_ID = `${SITE_URL}/#organization`;
const SITE_ID = `${SITE_URL}/#website`;
const GAME_ID = `${SITE_URL}/#game`;
const abs = (path: string) => SITE_URL + path;

/** The company. */
const organization = {
  '@type': 'Organization',
  '@id': ORG_ID,
  name: BRAND.owner,
  alternateName: BRAND.publisher,
  url: SITE_URL,
  logo: { '@type': 'ImageObject', url: abs('/media/press/doscape-icon-1024.png'), width: 1024, height: 1024 },
  email: SUPPORT_EMAIL,
  sameAs: SOCIAL.map((s) => s.profile ?? s.href),
  vatID: 'GB389265053',
  address: {
    '@type': 'PostalAddress',
    streetAddress: '28 Oak Tree Lane, Cookhill',
    addressLocality: 'Alcester',
    addressRegion: 'Warwickshire',
    postalCode: 'B49 5LH',
    addressCountry: 'GB',
  },
};

const website = { '@type': 'WebSite', '@id': SITE_ID, name: G, url: abs('/'), inLanguage: 'en-GB', publisher: { '@id': ORG_ID } };

/** The game itself. */
const game = {
  '@type': 'VideoGame',
  '@id': GAME_ID,
  name: G,
  alternativeHeadline: BRAND.slogan,
  url: abs('/'),
  description: `${G} is a text escape room on a 1993 DOS PC. Type commands to look around, search, take and use things, crack codes and answer riddles, chapter by chapter. Disk 1 is free.`,
  image: abs(HOME_IMAGE.image),
  genre: ['Escape room', 'Text adventure', 'Puzzle'],
  gamePlatform: ['Web browser'],
  operatingSystem: 'Any (plays in a web browser)',
  applicationCategory: 'Game',
  playMode: 'SinglePlayer',
  numberOfPlayers: { '@type': 'QuantitativeValue', value: 1 },
  inLanguage: 'en',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: 0, priceCurrency: 'GBP', availability: 'https://schema.org/InStock', url: abs('/play/'), name: 'Disk 1' },
  author: { '@id': ORG_ID },
  publisher: { '@id': ORG_ID },
};

/** The structured data for a page: a schema.org graph. `faq`: its questions and answers, as plain text. */
export function pageSchema(path: string, faq?: { q: string; a: string }[]): object {
  const meta = pageMeta(path);
  const graph: object[] = [organization, website];
  if (path === '/' || path === '/press') graph.push(game);
  const page: Record<string, unknown> = {
    '@type': path === '/support' && faq?.length ? ['WebPage', 'FAQPage'] : 'WebPage',
    '@id': `${abs(path)}#webpage`,
    url: abs(path),
    name: meta.title,
    description: meta.description,
    isPartOf: { '@id': SITE_ID },
    inLanguage: 'en-GB',
    primaryImageOfPage: { '@type': 'ImageObject', url: abs(meta.image) },
  };
  if (path === '/' || path === '/press') page.about = { '@id': GAME_ID };
  if (faq?.length) page.mainEntity = faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }));
  if (meta.crumb) {
    page.breadcrumb = {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: abs('/') },
        { '@type': 'ListItem', position: 2, name: meta.crumb, item: abs(path) },
      ],
    };
  }
  graph.push(page);
  return { '@context': 'https://schema.org', '@graph': graph };
}
