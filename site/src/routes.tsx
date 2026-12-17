// Which page each address shows. Used by the app (App.tsx) and by the build,
// which renders every page to its own HTML file (entry-server.tsx). A new page
// needs an entry here and in PAGES (seo.ts), or it's a 404 on the live site.

import { Home } from './pages/Home';
import { HowToPlay } from './pages/HowToPlay';
import { Disks } from './pages/Disks';
import { News } from './pages/News';
import { Support } from './pages/Support';
import { Press } from './pages/Press';
import { Legal } from './pages/Legal';
import { NotFound } from './pages/NotFound';
import { Tumbler } from './pages/Tumbler';
import { Mainframe } from './pages/Mainframe';
import { HOMEPAGE_PATH } from './homepage';
import { MAINFRAME_PATH } from './mainframe';

/** Hidden pages that bring their own look, drawn without the site's layout. */
export const BARE_PATHS: readonly string[] = [HOMEPAGE_PATH, MAINFRAME_PATH];

export function PageFor({ path }: { path: string }) {
  if (path === '/') return <Home />;
  if (path === '/how-to-play') return <HowToPlay />;
  if (path === '/disks') return <Disks />;
  if (path === '/news') return <News />;
  if (path === '/support') return <Support />;
  if (path === '/press') return <Press />;
  if (path === HOMEPAGE_PATH) return <Tumbler />;
  if (path === MAINFRAME_PATH) return <Mainframe />;
  const legal = /^\/legal\/([a-z-]+)$/.exec(path);
  if (legal) return <Legal slug={legal[1]} />;
  return <NotFound />;
}
