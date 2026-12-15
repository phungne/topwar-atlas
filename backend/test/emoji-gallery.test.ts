import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';

import { buildServer } from '../index.js';

test('836 gallery and its nested image assets are publicly served', async () => {
  const app = await buildServer({ dbPath: ':memory:' });

  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  const address = app.server.address();

  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const page = await fetch(`${origin}/836`);

    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type') ?? '', /^text\/html/);
    assert.match(await page.text(), /<div id="root"><\/div>/);

    const image = await fetch(`${origin}/assets/836/1.png`);

    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.ok((await image.arrayBuffer()).byteLength > 0);
  } finally {
    await app.close();
  }
});
