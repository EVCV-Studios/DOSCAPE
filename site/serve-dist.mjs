// Serves the whole deploy (dist-site/, from `npm run build:all`) the way
// Cloudflare Pages will: /how-to-play from how-to-play.html, /play/ from
// play/index.html, 404.html (with a real 404) for anything else, and the
// headers in _headers (the Content-Security-Policy included), so problems show
// up here before they reach the live site. Redirects (_redirects) are not
// copied. Usage: npm run site:serve  (port 4175, or the first argument)

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

const port = Number(process.argv[2] ?? 4175);
const root = join(import.meta.dirname, '..', 'dist-site');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.md': 'text/plain; charset=utf-8',
};

/** _headers: [{ pattern, set: [[name, value]], drop: [name] }]. */
async function rules() {
  const out = [];
  let cur = null;
  for (const raw of (await readFile(join(root, '_headers'), 'utf8')).split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      cur = { re: new RegExp('^' + line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'), set: [], drop: [] };
      out.push(cur);
    } else if (cur) {
      const t = line.trim();
      if (t.startsWith('!')) cur.drop.push(t.slice(1).trim().toLowerCase());
      else {
        const i = t.indexOf(':');
        cur.set.push([t.slice(0, i).trim(), t.slice(i + 1).trim()]);
      }
    }
  }
  return out;
}

async function isFile(p) {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  const path = normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '');
  const base = join(root, path);
  if (!base.startsWith(root)) return res.writeHead(403).end();
  let file = null;
  for (const c of [base, join(base, 'index.html'), base.replace(/[/\\]$/, '') + '.html']) {
    if (c.startsWith(root) && (await isFile(c))) {
      file = c;
      break;
    }
  }
  // A folder without its trailing slash (/play): Pages redirects to /play/.
  if (file && file.endsWith(sep + 'index.html') && !url.pathname.endsWith('/') && !base.endsWith('index.html')) {
    return res.writeHead(308, { Location: url.pathname + '/' + url.search }).end();
  }
  const status = file ? 200 : 404;
  file ??= join(root, '404.html');
  const headers = {};
  for (const r of await rules()) {
    if (!r.re.test(url.pathname)) continue;
    for (const d of r.drop) delete headers[d];
    for (const [k, v] of r.set) headers[k.toLowerCase()] = headers[k.toLowerCase()] ? `${headers[k.toLowerCase()]}, ${v}` : v;
  }
  // HSTS means nothing over local http.
  delete headers['strict-transport-security'];
  headers['content-type'] = TYPES[extname(file)] ?? 'application/octet-stream';
  res.writeHead(status, headers).end(await readFile(file));
}).listen(port, () => console.log(`dist-site on http://localhost:${port}`));
