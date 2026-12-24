#!/usr/bin/env node
// Serves the built dist/ as a static SPA, answers GET /sync-config.json by
// reading the user-edited ~/.config/vsort/sync.ron file directly off disk (there
// is no in-app UI for sync config, same as the Tauri version this replaces), and
// proxies /api/* to the real sync server configured there.
//
// The proxy exists so the browser sees /api as same-origin. The sync server sits
// behind a reverse proxy (e.g. Caddy's basic_auth) on its own domain; if the app
// called that domain directly from http://127.0.0.1, every request would be
// cross-origin, which (a) forces a CORS preflight that basic_auth also 401s with
// no Access-Control-Allow-* headers, killing the request before the browser ever
// gets a chance to show its native login dialog, and (b) even a successful
// same-origin-looking response would still be blocked client-side without those
// headers. Proxying keeps everything same-origin, so the 401/WWW-Authenticate
// passes straight through and the browser prompts normally.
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

async function proxyApi(req, res, upstreamBase) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;

  let upstreamRes;
  try {
    // req.url already includes the /api prefix (the client's fetch calls bake it
    // into the path, not into the configured url), and upstreamBase is the bare
    // sync.ron origin with no /api of its own -- so this is passed through verbatim,
    // not stripped or re-added, to avoid ending up with /api/api or no /api at all.
    upstreamRes = await fetch(`${upstreamBase}${req.url}`, {
      method: req.method,
      headers: {
        'content-type': req.headers['content-type'] || 'application/json',
        ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
      },
      body,
    });
  } catch {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'sync server unreachable' }));
    return;
  }

  const headers = { 'Content-Type': upstreamRes.headers.get('content-type') || 'application/json' };
  const challenge = upstreamRes.headers.get('www-authenticate');
  if (challenge) headers['WWW-Authenticate'] = challenge;

  res.writeHead(upstreamRes.status, headers);
  res.end(Buffer.from(await upstreamRes.arrayBuffer()));
}

const server = createServer(async (req, res) => {
  if (req.url === '/sync-config.json') {
    const config = await readSyncConfig();
    // Report an empty (same-origin) url, not the real upstream -- see proxyApi above
    // for why requests need to stay same-origin. The client's own fetch calls already
    // add the /api prefix themselves, so this must NOT also include one.
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(config ? { url: '' } : null));
    return;
  }

  if (req.url === '/api' || req.url.startsWith('/api/')) {
    const config = await readSyncConfig();
    if (!config) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'sync not configured' }));
      return;
    }
    await proxyApi(req, res, config.url.replace(/\/$/, ''));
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
