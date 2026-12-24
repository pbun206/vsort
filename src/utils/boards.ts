import { BoardSummary, SessionData } from '../types'
import { BOARD_REGISTRY_KEY, BOARD_STORAGE_PREFIX, STORAGE_KEY } from '../constants'
import { loadSession, saveSession, defaultSession } from './storage'

const ACTIVE_BOARD_KEY = 'vsort_active_board_id';

export const boardStorageKey = (id: string) => `${BOARD_STORAGE_PREFIX}${id}`;

function makeId(): string {
  return `board-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isBoardSummary(value: unknown): value is BoardSummary {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === 'string' && typeof r.name === 'string' && typeof r.lastEditedAt === 'number'
  );
}

function readRegistry(): BoardSummary[] | null {
  try {
    const raw = window.localStorage.getItem(BOARD_REGISTRY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(isBoardSummary);
  } catch {
    return null;
  }
}

function writeRegistry(boards: BoardSummary[]) {
  window.localStorage.setItem(BOARD_REGISTRY_KEY, JSON.stringify(boards));
}

/**
 * Ensures a board registry exists, migrating a pre-multi-board single session
 * (saved under the old single `STORAGE_KEY`) into board #1 if one is found.
 * Returns the registry and whichever board should be active on launch.
 */
export function ensureRegistry(): { boards: BoardSummary[]; activeId: string } {
  let boards = readRegistry();
  let activeId = window.localStorage.getItem(ACTIVE_BOARD_KEY);

  if (boards === null) {
    boards = [];
    const legacy = loadSession(STORAGE_KEY);
    if (legacy.status === 'ok') {
      const id = makeId();
      saveSession(legacy.data, boardStorageKey(id));
      boards.push({ id, name: 'Untitled', lastEditedAt: legacy.data.savedAt });
      activeId = id;
    }
    writeRegistry(boards);
  }

  if (boards.length === 0) {
    const id = makeId();
    const session = defaultSession();
    saveSession(session, boardStorageKey(id));
    boards = [{ id, name: 'Untitled', lastEditedAt: session.savedAt }];
    writeRegistry(boards);
    activeId = id;
  }

  if (!activeId || !boards.some((b) => b.id === activeId)) {
    activeId = boards[0].id;
  }
  window.localStorage.setItem(ACTIVE_BOARD_KEY, activeId);

  return { boards, activeId };
}

export function setActiveBoardId(id: string) {
  window.localStorage.setItem(ACTIVE_BOARD_KEY, id);
}

export function touchBoard(boards: BoardSummary[], id: string, lastEditedAt: number): BoardSummary[] {
  const next = boards.map((b) => (b.id === id ? { ...b, lastEditedAt } : b));
  writeRegistry(next);
  return next;
}

export function renameBoard(boards: BoardSummary[], id: string, name: string): BoardSummary[] {
  const next = boards.map((b) => (b.id === id ? { ...b, name } : b));
  writeRegistry(next);
  return next;
}

export function createBoard(boards: BoardSummary[], name = 'Untitled'): { boards: BoardSummary[]; id: string } {
  const id = makeId();
  const session = defaultSession();
  saveSession(session, boardStorageKey(id));
  const next = [...boards, { id, name, lastEditedAt: session.savedAt }];
  writeRegistry(next);
  return { boards: next, id };
}

/** Removes a board from THIS device's registry only. Permanent, no undo, and does
 * not propagate: a board synced from another device is unaffected by this. */
export function deleteBoard(boards: BoardSummary[], id: string): BoardSummary[] {
  const next = boards.filter((b) => b.id !== id);
  writeRegistry(next);
  try {
    window.localStorage.removeItem(boardStorageKey(id));
  } catch {
    // Best-effort; the registry removal above is what actually matters.
  }
  return next;
}

/** Adds any board that exists remotely but not in the local registry yet (created on
 * another device), without touching ones that already exist locally -- their local
 * name/lastEditedAt stays authoritative until the next full sync of that board. */
export function mergeRemoteBoardSummaries(
  local: BoardSummary[],
  remote: { id: string; name: string; lastEditedAt: number }[]
): BoardSummary[] {
  const knownIds = new Set(local.map((b) => b.id));
  const additions = remote.filter((b) => !knownIds.has(b.id));
  if (additions.length === 0) return local;
  const next = [...local, ...additions];
  writeRegistry(next);
  return next;
}

export function importAsNewBoard(
  boards: BoardSummary[],
  session: SessionData,
  name: string
): { boards: BoardSummary[]; id: string } {
  const id = makeId();
  saveSession(session, boardStorageKey(id));
  const next = [...boards, { id, name, lastEditedAt: session.savedAt }];
  writeRegistry(next);
  return { boards: next, id };
}
