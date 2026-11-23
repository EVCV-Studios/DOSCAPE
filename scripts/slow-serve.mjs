// Serves the built game (dist/) over a deliberately slow connection, to test
// the loading screen. Usage: node scripts/slow-serve.mjs [port] [KB per second]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const port = Number(process.argv[2] ?? 5180);
const rate = Number(process.argv[3] ?? 20) * 1024;
const root = join(process.cwd(), 'dist');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png',
};

createServer(async (req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^([/\\])+/, '');
  const file = join(root, path || 'index.html');
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  let body;
  try { body = await readFile(file); } catch { res.writeHead(404).end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  // The page itself arrives at once; everything else trickles in.
  if (file.endsWith('.html')) { res.end(body); return; }
  const chunk = Math.max(1, Math.round(rate / 10));
  for (let i = 0; i < body.length; i += chunk) {
    res.write(body.subarray(i, i + chunk));
    await new Promise((r) => setTimeout(r, 100));
  }
  res.end();
}).listen(port, () => console.log(`Slow server on http://localhost:${port} at ${rate / 1024} KB/s`));
