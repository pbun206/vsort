import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

const PORT = process.env.PORT || 4000;
const DATA_DIR = process.env.DATA_DIR || '/data';

const BOARDS_DIR = path.join(DATA_DIR, 'boards');
const REGISTRY_PATH = path.join(DATA_DIR, 'registry.json');

fs.mkdirSync(BOARDS_DIR, { recursive: true });

function boardPath(id) {
  // `id` only ever comes from the client-generated board ids (`board-<ts>-<rand>`),
  // but this is a network-facing path, so it's still validated rather than trusted.
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    throw new Error('invalid board id');
  }
  return path.join(BOARDS_DIR, `${id}.json`);
}

// Write-to-temp-then-rename so a crash mid-write can never leave a half-written,
// unparseable file behind -- the rename is atomic on the same filesystem.
function writeJsonAtomic(filePath, data) {
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data));
  fs.renameSync(tmpPath, filePath);
}

function readRegistry() {
  try {
    return JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf-8'));
  } catch {
    return [];
  }
}

function writeRegistry(entries) {
  writeJsonAtomic(REGISTRY_PATH, entries);
}

const app = express();
app.use(express.json({ limit: '10mb' }));

// Unauthenticated, for Docker's HEALTHCHECK.
app.get('/healthz', (_req, res) => res.status(200).send('ok'));

// No auth here -- this service is only ever reached through a reverse proxy
// (e.g. Caddy) that's expected to handle authentication before requests get this far.

app.get('/api/boards', (_req, res) => {
  res.json(readRegistry());
});

app.get('/api/boards/:id', (req, res) => {
  let filePath;
  try {
    filePath = boardPath(req.params.id);
  } catch {
    return res.status(400).json({ error: 'invalid board id' });
  }
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'not found' });
  }
  try {
    res.json(JSON.parse(fs.readFileSync(filePath, 'utf-8')));
  } catch {
    res.status(500).json({ error: 'stored board is corrupt' });
  }
});

app.put('/api/boards/:id', (req, res) => {
  let filePath;
  try {
    filePath = boardPath(req.params.id);
  } catch {
    return res.status(400).json({ error: 'invalid board id' });
  }

  const { name, session, lastEditedAt } = req.body || {};
  if (typeof name !== 'string' || typeof session !== 'object' || session === null || !Array.isArray(session.cards)) {
    return res.status(400).json({ error: 'malformed board payload' });
  }

  const id = req.params.id;
  const editedAt = typeof lastEditedAt === 'number' ? lastEditedAt : Date.now();

  writeJsonAtomic(filePath, { name, session, lastEditedAt: editedAt });

  const registry = readRegistry();
  const index = registry.findIndex((b) => b.id === id);
  const entry = { id, name, lastEditedAt: editedAt };
  if (index === -1) registry.push(entry);
  else registry[index] = entry;
  writeRegistry(registry);

  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`vsort-sync: listening on :${PORT}, data dir ${DATA_DIR}`);
});
