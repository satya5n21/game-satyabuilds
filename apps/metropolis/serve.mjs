// Serves site/ on 127.0.0.1:5188 for local development (the game is one static index.html).
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer } from '../../scripts/lib/static-server.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), 'site');
const server = await startStaticServer(root, 5188);
console.log(`[metropolis] http://127.0.0.1:${server.address().port}/`);
