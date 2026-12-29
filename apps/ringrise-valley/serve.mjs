// Serves site/ on 127.0.0.1:5195 for local development (plain static files, no build step).
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer } from '../../scripts/lib/static-server.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), 'site');
const server = await startStaticServer(root, 5195);
console.log(`[ringrise-valley] http://127.0.0.1:${server.address().port}/`);
