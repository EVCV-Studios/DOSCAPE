import { it, expect } from 'vitest';
import { once } from 'node:events';
import { previewServer } from '../scripts/preview-server.mjs';

it('isolates bad preview paths and file errors and continues serving valid requests', async () => {
  const server = previewServer(async (res, path) => {
    if (path === 'missing') throw new Error('read failed');
    res.end(path);
  }).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    for (const path of ['/%', '/%00', '/%ff']) expect((await fetch(base + path)).status).toBe(400);
    expect((await fetch(base + '/missing')).status).toBe(500);
    expect(await (await fetch(base + '/hello%20world?x=1')).text()).toBe('hello world');
  } finally {
    server.close();
  }
});
