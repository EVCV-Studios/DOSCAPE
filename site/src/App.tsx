// The DOSCAPE website. Pages are picked by path; see docs/WEBSITE.md.

import { useEffect } from 'react';
import { Router, usePath } from './router';
import { Layout } from './components/Layout';
import { PageFor } from './routes';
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

export function App() {
  return (
    <Router>
      <Layout>
        <Page />
      </Layout>
    </Router>
  );
}
