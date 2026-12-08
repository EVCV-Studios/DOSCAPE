import { Btn } from '../components/Dos';
import { usePath } from '../router';
import { BRAND } from '../../../src/brand';

export function NotFound() {
  const path = usePath();
  const name = (path.split('/').filter(Boolean).pop() ?? 'FILE').toUpperCase().slice(0, 12);
  return (
    <div className="page not-found">
      <p className="cmd" aria-hidden="true">
        C:\{BRAND.game}&gt;TYPE {name}
      </p>
      <h1 className="h-page">File not found</h1>
      <pre className="nf-dialog" aria-hidden="true">
        {'Not ready reading drive C\n\n'}
        {BRAND.slogan}
      </pre>
      <p>That page isn't on this disk. It may have moved, or never existed.</p>
      <div className="hero-actions">
        <Btn to="/" primary>
          Retry: the home page
        </Btn>
        <Btn to="/disks">Browse the disks</Btn>
      </div>
    </div>
  );
}
