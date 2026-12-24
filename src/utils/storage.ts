import { SessionData, Card, TextCard, DrawingCard, LegendKey, Viewport } from '../types'
import {
  STORAGE_KEY,
  INITIAL_CARDS,
  NOTE_SIZE,
  MIN_ZOOM,
  MAX_ZOOM,
} from '../constants'

export const SESSION_VERSION = 4;

export const DEFAULT_VIEWPORT: Viewport = { x: 50, y: 50, zoom: 1 };

/**
 * Reading a session can end four different ways, and the app has to be able to tell
 * them apart. Collapsing them into "value or nothing" is what allowed a failed read to
 * be overwritten with defaults.
 */
export type LoadResult =
  // A session was read. `repairs` is non-empty when fields had to be fixed up.
  | { status: 'ok'; data: SessionData; repairs: string[] }
  // Nothing stored yet. A legitimate first run, not an error.
  | { status: 'empty' }
  // Something is stored but we could not use it. The raw string is handed back so it
  // can be rescued, and the caller MUST NOT overwrite it.
  | { status: 'corrupt'; raw: string; reason: string }
  // localStorage itself is unreachable (disabled, blocked, private mode).
  | { status: 'unavailable'; reason: string };

export type SaveResult =
  | { status: 'ok' }
  | { status: 'failed'; reason: 'quota' | 'unavailable'; detail: string };

export function defaultSession(): SessionData {
  return {
    version: SESSION_VERSION,
    cards: INITIAL_CARDS.map((card) => ({ ...card })),
    viewport: { ...DEFAULT_VIEWPORT },
    savedAt: Date.now(),
  };
}

function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function isQuotaError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  // Browsers disagree on the name; Firefox uses NS_ERROR_DOM_QUOTA_REACHED.
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota/i.test(err.message)
  );
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

/** Counts of everything validation had to change, so the UI can say what happened. */
interface RepairTally {
  movedCards: number;
  patchedCards: number;
  unreadableCards: number;
  resetViewport: boolean;
}

function describeRepairs(tally: RepairTally): string[] {
  const messages: string[] = [];
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

  if (tally.movedCards > 0) {
    messages.push(
      `${tally.movedCards} ${plural(tally.movedCards, 'card had', 'cards had')} an invalid position and ${plural(tally.movedCards, 'was', 'were')} moved into view.`
    );
  }
  if (tally.patchedCards > 0) {
    messages.push(
      `${tally.patchedCards} ${plural(tally.patchedCards, 'card was', 'cards were')} missing fields that have been filled in.`
    );
  }
  if (tally.unreadableCards > 0) {
    messages.push(
      `${tally.unreadableCards} ${plural(tally.unreadableCards, 'card entry was', 'card entries were')} unreadable and could not be recovered.`
    );
  }
  if (tally.resetViewport) {
    messages.push('The saved view was out of range and has been reset.');
  }
  return messages;
}

function readLegendKeys(value: unknown): LegendKey[] {
  if (!Array.isArray(value)) return [];
  const keys: LegendKey[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue;
    const row = entry as Record<string, unknown>;
    if (!isNonEmptyString(row.color)) continue;
    keys.push({ color: row.color, label: typeof row.label === 'string' ? row.label : '' });
  }
  return keys;
}

function readStrokes(value: unknown): DrawingCard['strokes'] {
  if (!Array.isArray(value)) return [];
  const strokes: DrawingCard['strokes'] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue;
    const s = entry as Record<string, unknown>;
    const tool = s.tool === 'eraser' ? 'eraser' : 'pen';
    const color = isNonEmptyString(s.color) ? s.color : '#151515';
    const points = Array.isArray(s.points)
      ? s.points
          .filter(
            (p): p is Record<string, unknown> => typeof p === 'object' && p !== null
          )
          .map((p) => ({
            x: isFiniteNumber(p.x) ? p.x : 0,
            y: isFiniteNumber(p.y) ? p.y : 0,
            pressure: isFiniteNumber(p.pressure) ? p.pressure : 0.5,
          }))
      : [];
    strokes.push({ tool, color, points });
  }
  return strokes;
}

/**
 * Checks every field rather than trusting `Array.isArray` on the top level.
 *
 * The guiding rule is repair and report, never silently discard: a card with a broken
 * position keeps its content and gets placed somewhere visible, and anything genuinely
 * unrecoverable is counted so the user is told about it. Returns null only when the
 * input is not a session at all, which the caller treats as corrupt.
 */
export function validateSession(
  parsed: unknown
): { data: SessionData; repairs: string[] } | null {
  if (typeof parsed !== 'object' || parsed === null) return null;
  const raw = parsed as Record<string, unknown>;
  if (!Array.isArray(raw.cards)) return null;

  const tally: RepairTally = {
    movedCards: 0,
    patchedCards: 0,
    unreadableCards: 0,
    resetViewport: false,
  };

  // Rescue slot for cards whose coordinates are unusable. Laid out as a simple grid
  // near the origin so they are findable rather than stacked on top of each other.
  const GAP = 20;
  let rescueIndex = 0;
  const nextRescuePosition = () => {
    const perRow = 5;
    const col = rescueIndex % perRow;
    const row = Math.floor(rescueIndex / perRow);
    rescueIndex += 1;
    return { x: col * (NOTE_SIZE + GAP), y: row * (NOTE_SIZE + GAP) };
  };

  const cards: Card[] = [];
  raw.cards.forEach((entry, index) => {
    // A bare string is still recoverable: it is a text card's text.
    if (typeof entry === 'string') {
      const spot = nextRescuePosition();
      const now = Date.now();
      const card: TextCard = {
        id: `recovered-${now}-${index}`,
        type: 'text',
        text: entry,
        color: 'amber',
        x: spot.x,
        y: spot.y,
        createdAt: now,
        updatedAt: now,
      };
      cards.push(card);
      tally.patchedCards += 1;
      return;
    }

    if (typeof entry !== 'object' || entry === null) {
      tally.unreadableCards += 1;
      return;
    }

    const rawCard = entry as Record<string, unknown>;
    let patched = false;

    const type = rawCard.type === 'drawing' || rawCard.type === 'legend' ? rawCard.type : 'text';
    if (rawCard.type !== 'text' && rawCard.type !== 'drawing' && rawCard.type !== 'legend') patched = true;

    const id = isNonEmptyString(rawCard.id) ? rawCard.id : `recovered-${Date.now()}-${index}`;
    if (!isNonEmptyString(rawCard.id)) patched = true;

    const color = isNonEmptyString(rawCard.color) ? rawCard.color : 'amber';
    if (!isNonEmptyString(rawCard.color)) patched = true;

    // JSON.stringify turns NaN into null, so broken coordinates arrive as null here.
    let x: number;
    let y: number;
    if (isFiniteNumber(rawCard.x) && isFiniteNumber(rawCard.y)) {
      x = rawCard.x;
      y = rawCard.y;
    } else {
      const spot = nextRescuePosition();
      x = spot.x;
      y = spot.y;
      tally.movedCards += 1;
    }

    const createdAt = isFiniteNumber(rawCard.createdAt) ? rawCard.createdAt : Date.now();
    const updatedAt = isFiniteNumber(rawCard.updatedAt) ? rawCard.updatedAt : createdAt;
    if (!isFiniteNumber(rawCard.createdAt) || !isFiniteNumber(rawCard.updatedAt)) patched = true;

    if (patched) tally.patchedCards += 1;

    const base = { id, color, x, y, createdAt, updatedAt };

    if (type === 'drawing') {
      cards.push({ ...base, type: 'drawing', strokes: readStrokes(rawCard.strokes) });
    } else if (type === 'legend') {
      cards.push({ ...base, type: 'legend', keys: readLegendKeys(rawCard.keys) });
    } else {
      cards.push({ ...base, type: 'text', text: typeof rawCard.text === 'string' ? rawCard.text : '' });
    }
  });

  let viewport: Viewport;
  const rawViewport = raw.viewport as Record<string, unknown> | undefined;
  if (
    rawViewport &&
    isFiniteNumber(rawViewport.x) &&
    isFiniteNumber(rawViewport.y) &&
    isFiniteNumber(rawViewport.zoom) &&
    rawViewport.zoom >= MIN_ZOOM &&
    rawViewport.zoom <= MAX_ZOOM
  ) {
    viewport = { x: rawViewport.x, y: rawViewport.y, zoom: rawViewport.zoom };
  } else {
    viewport = { ...DEFAULT_VIEWPORT };
    // Only a repair worth mentioning if a viewport was actually stored.
    if (rawViewport !== undefined) tally.resetViewport = true;
  }

  return {
    data: {
      version: isFiniteNumber(raw.version) ? raw.version : SESSION_VERSION,
      cards,
      viewport,
      savedAt: isFiniteNumber(raw.savedAt) ? raw.savedAt : Date.now(),
    },
    repairs: describeRepairs(tally),
  };
}

/** Reads and parses the stored session exactly once. */
export function loadSession(key: string = STORAGE_KEY): LoadResult {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(key);
  } catch (err) {
    const reason = describeError(err);
    console.error('vsort: localStorage is unreachable:', err);
    return { status: 'unavailable', reason };
  }

  if (raw === null || raw === '') return { status: 'empty' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const reason = describeError(err);
    console.error('vsort: stored session is not valid JSON:', err);
    return { status: 'corrupt', raw, reason };
  }

  const validated = validateSession(parsed);
  if (validated === null) {
    const reason = 'The stored data is not a vsort session.';
    console.error('vsort:', reason);
    return { status: 'corrupt', raw, reason };
  }

  return { status: 'ok', data: validated.data, repairs: validated.repairs };
}

/** Writes the session. Returns the outcome instead of throwing, so callers can report it. */
export function saveSession(data: SessionData, key: string = STORAGE_KEY): SaveResult {
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
    return { status: 'ok' };
  } catch (err) {
    const detail = describeError(err);
    console.error('vsort: save failed:', err);
    return {
      status: 'failed',
      reason: isQuotaError(err) ? 'quota' : 'unavailable',
      detail,
    };
  }
}

/** Hands back the unreadable string so it can be downloaded before being discarded. */
export function downloadRawSession(raw: string) {
  const blob = new Blob([raw], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `vsort-unreadable-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Deferred: revoking synchronously races the download in Firefox and Safari.
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Clears the unreadable value. The only thing that re-enables saving after corruption. */
export function discardStoredSession(key: string = STORAGE_KEY): SaveResult {
  try {
    window.localStorage.removeItem(key);
    return { status: 'ok' };
  } catch (err) {
    console.error('vsort: could not clear stored session:', err);
    return { status: 'failed', reason: 'unavailable', detail: describeError(err) };
  }
}
