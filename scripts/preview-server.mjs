import { createServer } from 'node:http';
import { normalize } from 'node:path';

// Keep malformed input and asynchronous file errors local to one request.
export function previewServer(serve) {
  return createServer(async (req, res) => {
    let url, path;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
      path = normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '');
      if (path.includes('\0')) return res.writeHead(400).end();
    } catch {
      return res.writeHead(400).end();
    }
    try {
      await serve(res, path, url);
    } catch {
      if (res.headersSent) res.destroy();
      else res.writeHead(500).end();
    }
  });
}
