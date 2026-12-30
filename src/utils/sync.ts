import { Card, SessionData } from '../types'

export interface SyncConfig {
  url: string;
}

/** Reads sync config from the local server, which reads it from a user-edited
 * `~/.config/vsort/sync.ron` file -- there is no in-app UI to set this. Returns
 * null on any failure, so the app just runs with sync disabled.
 *
 * No credentials here -- auth is handled upstream by a reverse proxy (e.g. Caddy's
 * basic_auth) in front of the sync server, not by this app. */
export async function loadSyncConfig(): Promise<SyncConfig | null> {
  try {
    const res = await fetch('/sync-config.json');
    const config = await res.json();
    if (config && typeof config.url === 'string') return config;
    return null;
  } catch {
    return null;
  }
}

export interface RemoteBoardSummary {
  id: string;
  name: string;
  lastEditedAt: number;
}

// No Authorization header added here -- the reverse proxy in front of the sync
// server (e.g. Caddy's basic_auth) challenges for credentials itself, and the
// browser caches and resends them natively. `credentials: 'include'` so that still
// works when the sync server is on a different origin than the app.
async function syncFetch(config: SyncConfig, path: string, init?: RequestInit): Promise<Response> {
  const base = config.url.replace(/\/$/, '');
  return fetch(`${base}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.headers || {}),
      'Content-Type': 'application/json',
    },
  });
}

export async function listRemoteBoards(config: SyncConfig): Promise<RemoteBoardSummary[] | null> {
  try {
    const res = await syncFetch(config, '/api/boards');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Tells the server this board is dead, so a client with no local memory of
 * the delete (a fresh device, or one whose own storage got wiped) doesn't see
 * it as new again -- see the server's own `deletedAt` handling. Best-effort:
 * the local tombstone (markBoardDeleted-equivalent, in utils/boards.ts) is
 * what keeps this working offline or against an older server that doesn't
 * have this route yet. */
export async function deleteBoardRemote(config: SyncConfig, id: string): Promise<void> {
  try {
    await syncFetch(config, `/api/boards/${id}`, { method: 'DELETE' });
  } catch {
    // Best-effort; the local tombstone is the fallback.
  }
}

export type PullResult =
  | { status: 'ok'; name: string; session: SessionData; lastEditedAt: number }
  | { status: 'not_found' }
  | { status: 'error'; error: string };

export async function pullBoard(config: SyncConfig, id: string): Promise<PullResult> {
  try {
    const res = await syncFetch(config, `/api/boards/${id}`);
    if (res.status === 404) return { status: 'not_found' };
    if (!res.ok) return { status: 'error', error: `HTTP ${res.status}` };
    const data = await res.json();
    return { status: 'ok', name: data.name, session: data.session, lastEditedAt: data.lastEditedAt };
  } catch (err) {
    return { status: 'error', error: err instanceof Error ? err.message : String(err) };
  }
}

export type PushResult = { status: 'ok' } | { status: 'error'; error: string };

export async function pushBoard(
  config: SyncConfig,
  id: string,
  name: string,
  session: SessionData
): Promise<PushResult> {
  try {
    const res = await syncFetch(config, `/api/boards/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name, session, lastEditedAt: session.savedAt }),
    });
    if (!res.ok) return { status: 'error', error: `HTTP ${res.status}` };
    return { status: 'ok' };
  } catch (err) {
    return { status: 'error', error: err instanceof Error ? err.message : String(err) };
  }
}

// Maps deleted card id -> when it was deleted (ms epoch), scoped per board (card ids
// are timestamp-based, not random, so collisions across different boards aren't
// impossible). A tombstone is only "still dead" as long as nothing newer has touched
// that card -- see mergeSessions.
const cardTombstoneKey = (boardId: string) => `vsort_deleted_card_ids_${boardId}`;

function readCardTombstones(boardId: string): Map<string, number> {
  try {
    const raw = window.localStorage.getItem(cardTombstoneKey(boardId));
    if (!raw) return new Map();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return new Map();
    return new Map(
      Object.entries(parsed).filter((entry): entry is [string, number] => typeof entry[1] === 'number')
    );
  } catch {
    return new Map();
  }
}

function writeCardTombstones(boardId: string, tombstones: Map<string, number>) {
  try {
    window.localStorage.setItem(cardTombstoneKey(boardId), JSON.stringify(Object.fromEntries(tombstones)));
  } catch {
    // Best-effort, same as stashPreMergeSnapshot below.
  }
}

/** Call when the user deletes card(s) from `boardId` so the next merge doesn't just
 * bring them back from the remote snapshot (see mergeSessions). */
export function markCardsDeleted(boardId: string, ids: string[]) {
  const tombstones = readCardTombstones(boardId);
  const now = Date.now();
  for (const id of ids) tombstones.set(id, now);
  writeCardTombstones(boardId, tombstones);
}

/**
 * Per-card merge, not whole-board last-write-wins: union by id, and where a card
 * exists on both sides, keep whichever has the newer `updatedAt`. Cards deleted
 * locally are tombstoned with a timestamp (see markCardsDeleted) so the remote
 * snapshot's copy doesn't just reappear here on the next sync -- unless it has a
 * newer `updatedAt` than the delete, meaning someone edited it elsewhere afterward,
 * which revives it and clears the now-stale tombstone. Deleting a card is "I'm done
 * with this here," not a guaranteed permanent kill everywhere.
 */
export function mergeSessions(boardId: string, local: SessionData, remote: SessionData): SessionData {
  const byId = new Map<string, Card>();
  const tombstones = readCardTombstones(boardId);
  let tombstonesChanged = false;

  for (const card of remote.cards) {
    const deletedAt = tombstones.get(card.id);
    if (deletedAt !== undefined) {
      if (card.updatedAt <= deletedAt) continue;
      tombstones.delete(card.id);
      tombstonesChanged = true;
    }
    byId.set(card.id, card);
  }
  for (const card of local.cards) {
    const existing = byId.get(card.id);
    if (!existing || card.updatedAt >= existing.updatedAt) {
      byId.set(card.id, card);
    }
  }

  if (tombstonesChanged) writeCardTombstones(boardId, tombstones);
  return {
    version: local.version,
    cards: Array.from(byId.values()),
    viewport: local.viewport,
    savedAt: Date.now(),
  };
}

const backupKey = (boardId: string) => `vsort_sync_backup_${boardId}`;

/** Keeps the most recent pre-merge local snapshot per board, so a sync that drops
 * something unexpected can still be recovered from by hand. Overwritten each sync --
 * this is a safety net for "don't lose data silently," not a history. */
export function stashPreMergeSnapshot(boardId: string, session: SessionData) {
  try {
    window.localStorage.setItem(backupKey(boardId), JSON.stringify(session));
  } catch {
    // Best-effort; failing to stash the safety net shouldn't block the sync itself.
  }
}

