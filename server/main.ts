import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachRooms } from './socket';

/** Serves the built game and the multiplayer rooms from one port. */

const root = resolve(process.env.DIST_DIR ?? fileURLToPath(new URL('../dist', import.meta.url)));
const port = Number(process.env.PORT ?? 3000);
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg',
};

const server = createServer(async (request, response) => {
  const fail = (status: number) => response.writeHead(status, { 'content-type': 'text/plain' }).end(String(status));
  if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405);
  try {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    const file = join(root, path === '/' ? 'index.html' : path);
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) return fail(404);
    response.writeHead(200, {
      'content-type': types[extname(file)] ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      // Files in assets/ have a hash in their name, so they never change.
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch {
    fail(404);
  }
});

attachRooms(server);
server.listen(port, () => console.log(`Pine Ridge is running at http://localhost:${port}`));
