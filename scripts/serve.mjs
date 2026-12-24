#!/usr/bin/env node
// Serves the built dist/ as a static SPA and answers GET /sync-config.json by
// reading the user-edited ~/.config/vsort/sync.ron file directly off disk --
// there is no in-app UI for sync config, same as the Tauri version this replaces.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { homedir } from 'node:os';

const PORT = process.env.VSORT_PORT ? Number(process.env.VSORT_PORT) : 47811;
const DIST_DIR = new URL('../dist', import.meta.url).pathname;
const SYNC_RON_PATH = join(homedir(), '.config', 'vsort', 'sync.ron');

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// sync.ron only ever holds one string field, so a full RON grammar is
// overkill -- this extracts `url: "..."` directly. Auth is handled by a reverse
// proxy in front of the sync server (e.g. Caddy's basic_auth), not by this app.
async function readSyncConfig() {
  let contents;
  try {
    contents = await readFile(SYNC_RON_PATH, 'utf8');
  } catch {
    return null;
  }
  const url = contents.match(/url\s*:\s*"((?:[^"\\]|\\.)*)"/)?.[1];
  if (!url) return null;
  return { url };
}

function serveFile(res, path) {
  const type = MIME_TYPES[extname(path)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  createReadStream(path).pipe(res);
}

const server = createServer(async (req, res) => {
  if (req.url === '/sync-config.json') {
    const config = await readSyncConfig();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(config));
    return;
  }

  const requestedPath = join(DIST_DIR, decodeURIComponent(req.url.split('?')[0]));
  if (requestedPath.startsWith(DIST_DIR) && existsSync(requestedPath) && extname(requestedPath)) {
    serveFile(res, requestedPath);
    return;
  }

  // SPA routing fallback.
  serveFile(res, join(DIST_DIR, 'index.html'));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`vsort serving http://localhost:${PORT}`);
});
