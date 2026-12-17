// The DOSCAPE website. Pages are picked by path; see docs/WEBSITE.md.

import { useEffect } from 'react';
import { Router, usePath } from './router';
import { Layout } from './components/Layout';
import { BARE_PATHS, PageFor } from './routes';
import { applyHead } from './head';

function Page() {
  const path = usePath();
  useEffect(() => {
    // Title, description, share tags and structured data for the new page.
    // Legal pages also get an X-Robots-Tag header (site/public/_headers).
    applyHead(path);
  }, [path]);
  return <PageFor path={path} />;
}

/** Every page in the site's layout, but for the hidden pages that bring their own. */
function Framed() {
  const path = usePath();
  return BARE_PATHS.includes(path) ? <Page /> : <Layout><Page /></Layout>;
}

export function App() {
  return (
    <Router>
      <Framed />
    </Router>
  );
}
