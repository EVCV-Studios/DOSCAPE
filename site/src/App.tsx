// The DOSCAPE website. Pages are picked by path; see docs/WEBSITE.md.

import { useEffect } from 'react';
import { Router, usePath } from './router';
import { Layout } from './components/Layout';
import { PageFor } from './routes';
import { applyHead } from './head';
import { HOMEPAGE_PATH } from './homepage';

function Page() {
  const path = usePath();
  useEffect(() => {
    // Title, description, share tags and structured data for the new page.
    // Legal pages also get an X-Robots-Tag header (site/public/_headers).
    applyHead(path);
  }, [path]);
  return <PageFor path={path} />;
}

/** Every page in the site's layout, but for the 1996 home page, which brings its own. */
function Framed() {
  const path = usePath();
  return path === HOMEPAGE_PATH ? <Page /> : <Layout><Page /></Layout>;
}

export function App() {
  return (
    <Router>
      <Framed />
    </Router>
  );
}
