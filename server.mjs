import { pathToFileURL } from 'node:url';

export { createServer } from './backend/adapters/legacy-http.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { start } = await import('./backend/index.mjs');
  await start();
}
