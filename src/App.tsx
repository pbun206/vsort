import React, { useState, useEffect, useRef, useCallback } from 'react'
import { Card, TextCard, Stroke, Viewport, ColorThemeKey, SessionData, BoardSummary } from './types'
import { NOTE_SIZE, estimateNoteHeight, cardWidth, cardHeight } from './constants'
import { Sidebar } from './components/Sidebar'
import { Canvas } from './components/Canvas'
import { HelpModal } from './components/HelpModal'
import { DrawingEditorModal } from './components/DrawingEditorModal'
import {
  SyncConfig,
  loadSyncConfig,
  listRemoteBoards,
  pullBoard,
  pushBoard,
  mergeSessions,
  markCardsDeleted,
  stashPreMergeSnapshot,
  deleteBoardRemote,
} from './utils/sync'
import { ActionToastState } from './components/ActionToast'
import { SaveState, Notice } from './components/StatusBar'
import { exportSessionToJson, exportFactoidsToMarkdown } from './utils/export'
import {
  loadSession,
  saveSession,
  validateSession,
  defaultSession,
  downloadRawSession,
  discardStoredSession,
  SESSION_VERSION,
} from './utils/storage'
import {
  ensureRegistry,
  boardStorageKey,
  setActiveBoardId as persistActiveBoardId,
  touchBoard,
  createBoard,
  deleteBoard,
  renameBoard,
  importAsNewBoard,
  mergeRemoteBoardSummaries,
} from './utils/boards'

// Write 500ms after edits stop, but never go longer than SAVE_MAX_WAIT_MS without
// writing. Without the ceiling, continuous typing resets the debounce forever and
// nothing ever reaches storage.
const SAVE_DEBOUNCE_MS = 500;
const SAVE_MAX_WAIT_MS = 3000;

export const App: React.FC = () => {
  // One read, one parse, one verdict. Previously this was four independent reads that
  // could each fall back to defaults on their own.
  const [boot] = useState(() => {
    const registry = ensureRegistry();
    const result = loadSession(boardStorageKey(registry.activeId));
    return {
      registry,
      result,
      session: result.status === 'ok' ? result.data : defaultSession(),
    };
  });

  const [cards, setCards] = useState<Card[]>(() => boot.session.cards);
  const [viewport, setViewport] = useState<Viewport>(boot.session.viewport);
  const [boards, setBoards] = useState<BoardSummary[]>(boot.registry.boards);
  const [activeBoardId, setActiveBoardId] = useState<string>(boot.registry.activeId);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [drawingEditorCardId, setDrawingEditorCardId] = useState<string | null>(null);
  const [syncConfig, setSyncConfig] = useState<SyncConfig | null>(null);
  const syncConfigRef = useRef(syncConfig);
  syncConfigRef.current = syncConfig;

  // Resolved exactly once. Both the initial boot and any later switchToBoard call
  // await this same promise, so they get a consistent, authoritative answer to "is
  // sync on" -- instead of racing the loadSyncConfig() fetch below, which only
  // updates `syncConfig` state once it resolves and could otherwise be read as
  // still-null by a switch that happens before that state update lands.
  const syncConfigPromiseRef = useRef<Promise<SyncConfig | null> | null>(null);
  if (syncConfigPromiseRef.current === null) {
    syncConfigPromiseRef.current = loadSyncConfig();
  }

  useEffect(() => {
    syncConfigPromiseRef.current!.then(setSyncConfig);
  }, []);

  // True while a board with nothing stored locally yet is waiting on a sync pull to
  // find out whether it's really new or one that was created elsewhere and just
  // hasn't synced to this device before. Nothing renders (not even the sidebar)
  // during this window -- showing the untitled/empty state at all is what let a
  // real, not-yet-arrived board look safe to delete.
  const [isBoardLoading, setIsBoardLoading] = useState(boot.result.status === 'empty');

  // Loads `id`'s session for display, same empty-vs-pull logic the boot effect and
  // switchToBoard both need. A pull failure still falls back to an empty board, but
  // returns a notice so that's visibly a fallback, not a confirmed-empty board.
  const resolveBoardSession = useCallback(async (
    id: string
  ): Promise<{ session: SessionData; saveState: SaveState; notice: Notice | null }> => {
    let loaded = loadSession(boardStorageKey(id));

    if (loaded.status === 'empty') {
      const config = await syncConfigPromiseRef.current;
      if (config) {
        const remote = await pullBoard(config, id);
        if (remote.status === 'ok') {
          saveSession(remote.session, boardStorageKey(id));
          loaded = loadSession(boardStorageKey(id));
        } else if (remote.status === 'error') {
          return {
            session: defaultSession(),
            saveState: { kind: 'idle' },
            notice: {
              tone: 'error',
              text: `Could not reach the sync server (${remote.error}). Showing this board as empty for now.`,
            },
          };
        }
        // 'not_found' means this is genuinely a new board -- nothing to alert about.
      }
    }

    const session = loaded.status === 'ok' ? loaded.data : defaultSession();
    const saveState: SaveState =
      loaded.status === 'corrupt'
        ? { kind: 'paused', reason: loaded.reason, raw: loaded.raw }
        : loaded.status === 'unavailable'
        ? { kind: 'paused', reason: loaded.reason, raw: null }
        : { kind: 'idle' };
    const notice: Notice | null =
      loaded.status === 'ok' && loaded.repairs.length > 0
        ? { tone: 'info', text: `Restored with fixes. ${loaded.repairs.join(' ')}` }
        : null;

    return { session, saveState, notice };
  }, []);

  // Resolves the boot board the same way, if it wasn't already available locally --
  // boot.session only used defaultSession() as a placeholder in that case, and
  // isBoardLoading (seeded true above) is what keeps that placeholder off-screen
  // until this settles.
  useEffect(() => {
    if (boot.result.status !== 'empty') return;
    let cancelled = false;
    resolveBoardSession(boot.registry.activeId).then(({ session, saveState, notice }) => {
      if (cancelled) return;
      setCards(session.cards);
      setViewport(session.viewport);
      setSaveState(saveState);
      setNotice(notice);
      setIsBoardLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [multiSelectedIds, setMultiSelectedIds] = useState<Set<string>>(new Set());
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  // Brings multi-selected cards to the front of the z-stack, same as single-select
  // already does -- just a render-order change, not an undoable content edit.
  const handleUpdateMultiSelection = useCallback((ids: Set<string>) => {
    setMultiSelectedIds(ids);
    if (ids.size === 0) return;
    setCards((prev) => {
      const selected = prev.filter((c) => ids.has(c.id));
      if (selected.length === 0) return prev;
      const rest = prev.filter((c) => !ids.has(c.id));
      return [...rest, ...selected];
    });
  }, []);

  // If the stored data could not be used, saving stays off so the original survives.
  const [saveState, setSaveState] = useState<SaveState>(() => {
    if (boot.result.status === 'corrupt') {
      return { kind: 'paused', reason: boot.result.reason, raw: boot.result.raw };
    }
    if (boot.result.status === 'unavailable') {
      return { kind: 'paused', reason: boot.result.reason, raw: null };
    }
    return { kind: 'idle' };
  });

  const [notice, setNotice] = useState<Notice | null>(() => {
    if (boot.result.status === 'ok' && boot.result.repairs.length > 0) {
      return {
        tone: 'info',
        text: `Your session was restored with fixes. ${boot.result.repairs.join(' ')}`,
      };
    }
    return null;
  });

  // Delete card
  const handleDeleteCard = useCallback((id: string) => {
    setCards((prev) => prev.filter((c) => c.id !== id));
    setSelectedId((current) => (current === id ? null : current));
    markCardsDeleted(activeBoardIdRef.current, [id]);
  }, []);

  // --- Persistence -------------------------------------------------------------

  const canSave = saveState.kind !== 'paused';
  const canSaveRef = useRef(canSave);
  canSaveRef.current = canSave;

  // commit()/switchToBoard() are stable callbacks, so they read the board they should
  // act on through a ref rather than closing over a stale `activeBoardId`.
  const activeBoardIdRef = useRef(activeBoardId);
  activeBoardIdRef.current = activeBoardId;

  const boardsRef = useRef(boards);
  boardsRef.current = boards;

  // --- Undo/redo -----------------------------------------------------------------

  // Mirrors `cards` so handlers can read "the state right before this action" without
  // waiting for a render. Snapshot-based undo (storing whole card arrays) rather than
  // diff-based, since boards are small enough that this is simple AND correct, and
  // correctness here matters more than squeezing memory.
  const cardsRef = useRef(cards);
  cardsRef.current = cards;

  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  // New cards pick up whatever color was last focused, rather than a fixed default --
  // updated whenever a card is selected or the selected card's color changes.
  const lastColorRef = useRef<ColorThemeKey>('amber');

  // One stack per board, keyed by board id, so undo history survives switching away
  // and back (per the plan: undo is per-board, not a single global stack). These are
  // refs, not state -- undo/redo never need to trigger a render on their own, only
  // the `setCards` call that applies them does.
  const undoStacksRef = useRef<Record<string, Card[][]>>({});
  const redoStacksRef = useRef<Record<string, Card[][]>>({});
  const MAX_UNDO_DEPTH = 100;

  // Call BEFORE mutating `cards`, with the pre-mutation array, to make that mutation
  // undoable. Granularity is per focus/unfocus session for text edits (callers only
  // snapshot when a card is newly selected, not per keystroke) and per discrete
  // action for everything else (create, delete, convert-to-legend, legend key edits).
  const pushUndoSnapshot = useCallback((prevCards: Card[]) => {
    const boardId = activeBoardIdRef.current;
    const stack = undoStacksRef.current[boardId] ?? [];
    stack.push(prevCards);
    if (stack.length > MAX_UNDO_DEPTH) stack.shift();
    undoStacksRef.current[boardId] = stack;
    redoStacksRef.current[boardId] = [];
  }, []);

  const handleUndo = useCallback(() => {
    const boardId = activeBoardIdRef.current;
    const stack = undoStacksRef.current[boardId];
    if (!stack || stack.length === 0) return;
    const prev = stack.pop()!;
    const redoStack = redoStacksRef.current[boardId] ?? [];
    redoStack.push(cardsRef.current);
    redoStacksRef.current[boardId] = redoStack;
    setCards(prev);
    setSelectedId(null);
    setMultiSelectedIds(new Set());
  }, []);

  const handleRedo = useCallback(() => {
    const boardId = activeBoardIdRef.current;
    const stack = redoStacksRef.current[boardId];
    if (!stack || stack.length === 0) return;
    const next = stack.pop()!;
    const undoStack = undoStacksRef.current[boardId] ?? [];
    undoStack.push(cardsRef.current);
    undoStacksRef.current[boardId] = undoStack;
    setCards(next);
    setSelectedId(null);
    setMultiSelectedIds(new Set());
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      // The Drawing Editor owns Ctrl+Z/Ctrl+Shift+Z while it's open, acting on its own
      // stroke-level undo stack instead of the board's.
      if (drawingEditorCardId !== null) return;
      const isUndoKey = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z';
      if (!isUndoKey) return;
      e.preventDefault();
      if (e.shiftKey) {
        handleRedo();
      } else {
        handleUndo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, drawingEditorCardId]);

  // The flush handlers must read live state, not a stale closure.
  const sessionRef = useRef<SessionData>(boot.session);
  sessionRef.current = {
    version: SESSION_VERSION,
    cards,
    viewport,
    savedAt: Date.now(),
  };

  const debounceRef = useRef<number | null>(null);
  const ceilingRef = useRef<number | null>(null);
  const pendingRef = useRef(false);

  // Cancels a pending debounced write without flushing it to disk. Used when the
  // board being left is about to be deleted — writing its old content back out from
  // under the deletion is exactly the kind of silent resurrection the app otherwise
  // goes out of its way to avoid.
  const discardPendingSave = useCallback(() => {
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (ceilingRef.current !== null) {
      clearTimeout(ceilingRef.current);
      ceilingRef.current = null;
    }
    pendingRef.current = false;
  }, []);

  const commit = useCallback(() => {
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (ceilingRef.current !== null) {
      clearTimeout(ceilingRef.current);
      ceilingRef.current = null;
    }
    if (!canSaveRef.current || !pendingRef.current) return;
    pendingRef.current = false;

    const savedAt = Date.now();
    const boardId = activeBoardIdRef.current;
    const result = saveSession({ ...sessionRef.current, savedAt }, boardStorageKey(boardId));
    if (result.status === 'ok') {
      setSaveState({ kind: 'saved', at: savedAt });
      setBoards((prev) => touchBoard(prev, boardId, savedAt));
    } else {
      setSaveState({ kind: 'failed', reason: result.reason, detail: result.detail });
    }
  }, []);

  // Skip the write that would otherwise fire on mount. Combined with the paused state
  // above, this is what stops a failed load from being persisted over good data.
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (!canSave) return;

    pendingRef.current = true;

    if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(commit, SAVE_DEBOUNCE_MS);

    if (ceilingRef.current === null) {
      ceilingRef.current = window.setTimeout(commit, SAVE_MAX_WAIT_MS);
    }

    return () => {
      if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    };
  }, [cards, viewport, canSave, commit]);

  // Tab close, navigation, and mobile backgrounding all have to land the pending write.
  useEffect(() => {
    const flush = () => {
      if (pendingRef.current) commit();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [commit]);

  const handleDownloadRaw = useCallback(() => {
    if (saveState.kind === 'paused' && saveState.raw !== null) {
      downloadRawSession(saveState.raw);
      setNotice({ tone: 'info', text: 'Downloaded the unreadable data.' });
    }
  }, [saveState]);

  const handleDiscardStored = useCallback(() => {
    const confirmed = window.confirm(
      'Discard the unreadable stored data and start saving again? This cannot be undone.'
    );
    if (!confirmed) return;

    const result = discardStoredSession(boardStorageKey(activeBoardIdRef.current));
    if (result.status === 'ok') {
      setSaveState({ kind: 'idle' });
      pendingRef.current = true;
      setNotice({ tone: 'info', text: 'Stored data discarded. Saving is on again.' });
    } else {
      setSaveState({ kind: 'failed', reason: result.reason, detail: result.detail });
    }
  }, []);

  // --- Boards --------------------------------------------------------------------

  // Loads another board's session into memory. `flush` controls whether the board
  // being left gets its pending edits saved first — true for an ordinary switch,
  // false when the board being left is being deleted out from under us.
  const switchToBoard = useCallback(async (id: string, flush: boolean = true) => {
    // An empty, never-renamed board left behind is clutter nobody meant to keep --
    // switching away from one quietly deletes it instead of letting these pile up.
    // A board still mid-edit, or one that's already been given a real name, is left
    // alone. `leavingBoard` comes back undefined (skipping this) both when switching
    // to the already-active board and when handleDeleteBoard already removed it from
    // the registry before calling switchToBoard itself.
    const leavingId = activeBoardIdRef.current;
    const leavingBoard = leavingId !== id ? boardsRef.current.find((b) => b.id === leavingId) : undefined;
    if (leavingBoard && leavingBoard.name === 'Untitled' && cardsRef.current.length === 0) {
      discardPendingSave();
      setBoards((prev) => deleteBoard(prev, leavingId));
      if (syncConfigRef.current) void deleteBoardRemote(syncConfigRef.current, leavingId);
    } else if (flush) {
      commit();
    } else {
      discardPendingSave();
    }

    // A board with nothing stored locally yet -- it may be one discovered from the
    // sync server (created on another device) that's never been opened here before --
    // shows nothing (see isBoardLoading) until resolveBoardSession finds out whether
    // that's really true or just not synced here yet. A board that already has local
    // content skips the gate entirely and switches instantly, same as before.
    const hasLocalContent = loadSession(boardStorageKey(id)).status !== 'empty';
    if (!hasLocalContent) setIsBoardLoading(true);

    const { session, saveState, notice } = await resolveBoardSession(id);

    setCards(session.cards);
    setViewport(session.viewport);
    setSelectedId(null);
    setMultiSelectedIds(new Set());
    setActiveBoardId(id);
    persistActiveBoardId(id);
    setSaveState(saveState);
    setNotice(notice);
    setIsBoardLoading(false);
  }, [commit, discardPendingSave, resolveBoardSession]);

  const handleCreateBoard = useCallback(() => {
    // Computed from `prev`, not boardsRef.current -- a board-list write that lands
    // concurrently (e.g. a sync's remote-list merge, or a delete) would otherwise
    // silently clobber or get clobbered by a stale snapshot. See handleDeleteBoard.
    let createdId = '';
    setBoards((prev) => {
      const created = createBoard(prev, 'Untitled');
      createdId = created.id;
      return created.boards;
    });
    switchToBoard(createdId);
  }, [switchToBoard]);

  const handleRenameBoard = useCallback((id: string) => {
    const current = boardsRef.current.find((b) => b.id === id);
    const name = window.prompt('Rename whiteboard', current?.name ?? 'Untitled');
    if (name === null) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    setBoards((prev) => renameBoard(prev, id, trimmed));
  }, []);

  // Duplicates a board into a new one on this device. Flushes first if it's the
  // active board, so the copy includes whatever hasn't been debounced to storage yet.
  const handleDuplicateBoard = useCallback((id: string) => {
    if (id === activeBoardIdRef.current) commit();
    const loaded = loadSession(boardStorageKey(id));
    const session = loaded.status === 'ok' ? loaded.data : defaultSession();
    // Computed from `prev`, not boardsRef.current -- see handleCreateBoard.
    let createdId = '';
    setBoards((prev) => {
      const sourceName = prev.find((b) => b.id === id)?.name ?? 'Untitled';
      const created = importAsNewBoard(prev, session, `${sourceName} copy`);
      createdId = created.id;
      return created.boards;
    });
    switchToBoard(createdId);
  }, [commit, switchToBoard]);

  // Removes a board from this device, and marks it dead server-side (best-effort --
  // see deleteBoardRemote) so a client with no local memory of this delete doesn't
  // just see it as new again. Never undoable. If the active board is the one being
  // removed, falls back to another board, creating a fresh one if that was the last
  // board left.
  const handleDeleteBoard = useCallback((id: string) => {
    // Computed from `prev`, not boardsRef.current -- a sync's remote-list merge can
    // land around the same moment (the periodic/focus polling makes this common
    // now), and reading a stale snapshot here would let whichever setBoards call
    // lands second silently overwrite the other, undoing either the delete or the
    // merge. See handleCreateBoard for the same fix.
    let next: BoardSummary[] = [];
    setBoards((prev) => {
      next = deleteBoard(prev, id);
      return next;
    });
    if (syncConfigRef.current) void deleteBoardRemote(syncConfigRef.current, id);

    if (id !== activeBoardIdRef.current) return;

    if (next.length > 0) {
      switchToBoard(next[0].id, false);
    } else {
      let createdId = '';
      setBoards(() => {
        const created = createBoard([], 'Untitled');
        createdId = created.id;
        return created.boards;
      });
      switchToBoard(createdId, false);
    }
  }, [switchToBoard]);

  const handleToggleSidebarCollapse = useCallback(() => {
    setIsSidebarCollapsed((v) => !v);
  }, []);

  // --- Sync ------------------------------------------------------------------------

  // Keyed by board id, not a single flag -- switching boards mid-sync must not block
  // the new board's own sync from starting.
  const boardsSyncingRef = useRef<Set<string>>(new Set());

  // On a fresh profile/device, ensureRegistry() picks (or creates) a board to show
  // before sync has even run, purely from local state. Once the first sync completes
  // and the real board list comes in, jump to whichever board was actually edited
  // most recently -- but only if the user hasn't already navigated away from that
  // initial board themselves, and only once per app load.
  const hasAutoJumpedToRecentRef = useRef(false);
  const launchBoardIdRef = useRef(activeBoardId);

  // Pulls the active board, merges it with local state (per-card, newest `updatedAt`
  // wins, union by id -- see utils/sync.ts), stashes the pre-merge local state as a
  // recovery snapshot, then pushes the merged result back. Also pulls the remote
  // board list so boards created on another device show up here.
  const handleSyncActiveBoard = useCallback(async () => {
    const config = syncConfigRef.current;
    const boardId = activeBoardIdRef.current;
    if (!config || boardsSyncingRef.current.has(boardId)) return;
    boardsSyncingRef.current.add(boardId);

    try {
      const boardMeta = boardsRef.current.find((b) => b.id === boardId);
      const localSession: SessionData = {
        version: SESSION_VERSION,
        cards: cardsRef.current,
        viewport,
        savedAt: Date.now(),
      };

      const remote = await pullBoard(config, boardId);
      if (remote.status === 'error') return;

      // If this board was deleted locally while the pull above was in flight, stop
      // here -- merging/pushing/listing past this point would write a fresh session
      // and `lastEditedAt` for a board that's supposed to be gone, and this same
      // sync's own remote-list merge later on would then read that as "edited after
      // the delete" and revive it on the spot.
      if (!boardsRef.current.some((b) => b.id === boardId)) return;

      let finalSession = localSession;
      if (remote.status === 'ok') {
        stashPreMergeSnapshot(boardId, localSession);
        // activeBoardIdRef may have moved on to a different board while we were awaiting
        // the pull above -- merge against whatever is actually live for `boardId` instead
        // of blindly trusting the pre-await snapshot either way.
        const stillActive = activeBoardIdRef.current === boardId;
        const latestSession: SessionData = stillActive
          ? { ...localSession, cards: cardsRef.current }
          : localSession;
        finalSession = mergeSessions(boardId, latestSession, remote.session);
        // Only write into `cards` state if the user is still looking at this board --
        // otherwise this would stomp whatever board they've since switched to. If they've
        // switched away, persist the merge straight to that board's own storage instead,
        // so it's there next time they open it rather than being lost until the next sync.
        if (stillActive) {
          setCards(finalSession.cards);
        } else {
          saveSession(finalSession, boardStorageKey(boardId));
        }
      }

      const pushResult = await pushBoard(config, boardId, boardMeta?.name ?? 'Untitled', finalSession);
      if (pushResult.status === 'error') return;

      setBoards((prev) => touchBoard(prev, boardId, finalSession.savedAt));

      const remoteList = await listRemoteBoards(config);
      if (remoteList) {
        // Computed from `prev`, not boardsRef.current -- this runs after an awaited
        // network round-trip, during which a delete (or any other board-list write)
        // easily lands first. Reading a stale ref snapshot here would silently
        // resurrect a board that was just deleted, by re-merging it back in from
        // `remote` against an outdated local list that still looks like it's missing.
        let merged: BoardSummary[] = [];
        setBoards((prev) => {
          merged = mergeRemoteBoardSummaries(prev, remoteList);
          return merged;
        });

        if (
          !hasAutoJumpedToRecentRef.current &&
          activeBoardIdRef.current === launchBoardIdRef.current &&
          merged.length > 0
        ) {
          hasAutoJumpedToRecentRef.current = true;
          const mostRecent = merged.reduce((best, b) => (b.lastEditedAt > best.lastEditedAt ? b : best));
          if (mostRecent.id !== activeBoardIdRef.current) {
            switchToBoard(mostRecent.id);
          }
        }
      }
    } finally {
      boardsSyncingRef.current.delete(boardId);
    }
  }, [viewport, switchToBoard]);

  // Sync opportunistically: once on launch (if already online), whenever the browser
  // regains connectivity, and whenever the active board changes -- no service worker
  // needed, since the app makes no other network calls during normal use.
  useEffect(() => {
    if (!syncConfig) return;
    if (navigator.onLine) handleSyncActiveBoard();
    window.addEventListener('online', handleSyncActiveBoard);
    return () => window.removeEventListener('online', handleSyncActiveBoard);
  }, [syncConfig, activeBoardId, handleSyncActiveBoard]);

  // Close enough to "live" without a websocket: re-sync every 60s while the tab is
  // actually visible (paused in the background so an ignored tab doesn't keep
  // polling), plus immediately whenever it regains focus/visibility -- that second
  // part is the one that matters most in practice, since "I just switched back to
  // this tab" is exactly when you want the other device's edits to show up.
  useEffect(() => {
    if (!syncConfig) return;

    const onVisible = () => {
      if (document.visibilityState === 'visible') handleSyncActiveBoard();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') handleSyncActiveBoard();
    }, 60_000);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.clearInterval(intervalId);
    };
  }, [syncConfig, handleSyncActiveBoard]);

  // --- Cards -------------------------------------------------------------------

  // Add multiple text cards from split lines in sidebar (go to bottom & dodge existing cards)
  const handleAddFactoids = useCallback((lines: string[]) => {
    if (lines.length === 0) return;

    pushUndoSnapshot(cardsRef.current);
    setCards((prev) => {
      const GAP = 20;
      const allCards: Card[] = [...prev];
      const newCards: TextCard[] = [];

      let baseX: number;
      let baseY: number;

      if (prev.length === 0) {
        baseX = Math.round((-viewport.x + 360) / viewport.zoom);
        baseY = Math.round((-viewport.y + 120) / viewport.zoom);
      } else {
        // Place below all existing cards
        const minX = Math.min(...prev.map((c) => c.x));
        const maxY = Math.max(...prev.map((c) => c.y + estimateNoteHeight('text' in c && c.type === 'text' ? c.text : '')));
        baseX = minX;
        baseY = maxY + GAP;
      }

      // Check collision with any existing card or already placed new card
      const collidesWithAny = (x: number, y: number, w: number, h: number, others: Card[]) => {
        const CLEARANCE = 15;
        for (const c of others) {
          const cH = estimateNoteHeight(c.type === 'text' ? c.text : '');
          if (
            x < c.x + NOTE_SIZE + CLEARANCE &&
            x + w + CLEARANCE > c.x &&
            y < c.y + cH + CLEARANCE &&
            y + h + CLEARANCE > c.y
          ) {
            return true;
          }
        }
        return false;
      };

      // Dodge existing cards across columns and rows
      let curY = baseY;
      for (let idx = 0; idx < lines.length; idx++) {
        const text = lines[idx];
        const noteH = estimateNoteHeight(text);
        let placed = false;

        while (!placed) {
          for (let col = 0; col < 3; col++) {
            const candX = baseX + col * (NOTE_SIZE + GAP);
            if (!collidesWithAny(candX, curY, NOTE_SIZE, noteH, allCards)) {
              const newCard: TextCard = {
                id: `note-${Date.now()}-${idx}`,
                type: 'text',
                text,
                color: lastColorRef.current,
                x: candX,
                y: curY,
                createdAt: Date.now() + idx,
                updatedAt: Date.now() + idx,
              };
              allCards.push(newCard);
              newCards.push(newCard);
              placed = true;
              break;
            }
          }
          if (!placed) {
            curY += NOTE_SIZE + GAP;
          }
        }
      }

      if (newCards.length > 0) {
        setSelectedId(newCards[0].id);

        // Smoothly ensure newly added cards are in view
        const lastCard = newCards[newCards.length - 1];
        const lastBottomScreen = (lastCard.y + estimateNoteHeight(lastCard.text)) * viewport.zoom + viewport.y;
        const screenHeight = window.innerHeight;
        if (lastBottomScreen > screenHeight - 60) {
          const targetY = screenHeight - 100 - (lastCard.y + estimateNoteHeight(lastCard.text)) * viewport.zoom;
          setViewport((vp) => ({
            ...vp,
            y: Math.min(vp.y, targetY),
          }));
        }
      }

      return allCards;
    });
  }, [viewport, pushUndoSnapshot]);

  // Create an empty text card on canvas right-click
  const handleCreateEmptyNote = useCallback((x: number, y: number) => {
    const newCard: TextCard = {
      id: `note-${Date.now()}`,
      type: 'text',
      text: '',
      color: lastColorRef.current,
      x: x - NOTE_SIZE / 2,
      y: y - NOTE_SIZE / 2,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    pushUndoSnapshot(cardsRef.current);
    setCards((prev) => [...prev, newCard]);
    setSelectedId(newCard.id);
  }, [pushUndoSnapshot]);

  // Select card and bring it to top layer. Selecting a DIFFERENT card marks the start
  // of an edit/move session for undo purposes -- one snapshot here covers whatever
  // text edits, color changes, or dragging happen while this card stays selected.
  const handleSelectNote = useCallback((id: string | null) => {
    if (id && id !== selectedIdRef.current) {
      pushUndoSnapshot(cardsRef.current);
    }
    setSelectedId(id);
    if (id) {
      setCards((prev) => {
        const target = prev.find((c) => c.id === id);
        if (!target) return prev;
        lastColorRef.current = target.color;
        if (prev[prev.length - 1]?.id === id) return prev;
        return [...prev.filter((c) => c.id !== id), target];
      });
    }
  }, [pushUndoSnapshot]);

  // Update text card's text
  const handleUpdateNoteText = useCallback((id: string, text: string) => {
    setCards((prev) =>
      prev.map((c) => (c.id === id && c.type === 'text' ? { ...c, text, updatedAt: Date.now() } : c))
    );
  }, []);

  // Update any card's color
  const handleUpdateNoteColor = useCallback((id: string, color: ColorThemeKey) => {
    if (id === selectedIdRef.current) lastColorRef.current = color;
    setCards((prev) =>
      prev.map((c) => (c.id === id ? { ...c, color, updatedAt: Date.now() } : c))
    );
  }, []);

  // Move single card
  const handleMoveNote = useCallback((id: string, newX: number, newY: number) => {
    setCards((prev) =>
      prev.map((c) => (c.id === id ? { ...c, x: newX, y: newY } : c))
    );
  }, []);

  // Replace a card in place with a new legend card. Mirrors the Figma "key" action:
  // convert, not duplicate. Starts with zero keys (Figma's "EditEmpty" state) rather
  // than seeding one from the source card's color -- that color is usually just the
  // unset default (every text card has *some* ColorThemeKey value, so there's no way
  // to tell "deliberately chosen" from "never touched"), which showed up as a washed-
  // out, unintended-looking key. Explicitly adding a key afterward is a real choice.
  const handleConvertToLegend = useCallback((id: string) => {
    pushUndoSnapshot(cardsRef.current);
    setCards((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const now = Date.now();
        return {
          id: c.id,
          type: 'legend',
          color: c.color,
          x: c.x,
          y: c.y,
          createdAt: c.createdAt,
          updatedAt: now,
          keys: [],
        };
      })
    );
  }, [pushUndoSnapshot]);

  // The reverse of handleConvertToLegend -- picking a color on a selected Legend
  // converts it, in place, into a sticky note of that color (its keys don't carry
  // over, same as converting a sticky to a legend only keeps its one color/text).
  const handleConvertLegendToSticky = useCallback((id: string, color: ColorThemeKey) => {
    pushUndoSnapshot(cardsRef.current);
    setCards((prev) =>
      prev.map((c) => {
        if (c.id !== id || c.type !== 'legend') return c;
        const now = Date.now();
        return {
          id: c.id,
          type: 'text',
          color,
          x: c.x,
          y: c.y,
          createdAt: c.createdAt,
          updatedAt: now,
          text: '',
        };
      })
    );
  }, [pushUndoSnapshot]);

  // --- Drawing editor --------------------------------------------------------------

  // Opening never mutates anything -- drawings are the one deliberate exception to
  // universal autosave, so nothing about this card changes until Save is clicked.
  const handleOpenDrawing = useCallback((id: string) => {
    setDrawingEditorCardId(id);
  }, []);

  const handleCancelDrawing = useCallback(() => {
    setDrawingEditorCardId(null);
  }, []);

  // Converts the card to a drawing card (if it wasn't already one) and sets its
  // strokes, as a single undoable board-level action -- the same "convert, don't
  // duplicate" pattern as the legend key icon.
  const handleSaveDrawing = useCallback((id: string, strokes: Stroke[]) => {
    pushUndoSnapshot(cardsRef.current);
    const now = Date.now();
    setCards((prev) =>
      prev.map((c) =>
        c.id === id
          ? { id: c.id, type: 'drawing', color: c.color, x: c.x, y: c.y, createdAt: c.createdAt, updatedAt: now, strokes }
          : c
      )
    );
    setDrawingEditorCardId(null);
  }, [pushUndoSnapshot]);

  // Generic card-array update used by Canvas for things that don't have their own
  // dedicated handler yet (legend key edits today). Always snapshots first, same as
  // every other discrete action.
  const handleUpdateCards = useCallback((updater: (prev: Card[]) => Card[]) => {
    pushUndoSnapshot(cardsRef.current);
    setCards(updater);
  }, [pushUndoSnapshot]);

  // --- Batch actions on a multi-selection ----------------------------------------

  const [actionToast, setActionToast] = useState<ActionToastState | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);

  const showToast = useCallback((text: string) => {
    if (toastTimeoutRef.current !== null) clearTimeout(toastTimeoutRef.current);
    setActionToast({ text });
    toastTimeoutRef.current = window.setTimeout(() => setActionToast(null), 5000);
  }, []);

  // The toast's own "Undo" button does exactly what Ctrl+Z does -- the action it's
  // reporting on is necessarily the most recent undo-stack entry.
  const handleUndoToast = useCallback(() => {
    handleUndo();
    setActionToast(null);
  }, [handleUndo]);

  const multiSelectedIdsRef = useRef(multiSelectedIds);
  multiSelectedIdsRef.current = multiSelectedIds;

  // Each selected card snaps to its OWN closest grid cell (per the original design
  // note: "always 25 padding, the idea is each sticky finds the closest spot in a
  // grid") rather than being reflowed into reading-order rows from scratch. Cards
  // contesting the same cell are resolved closest-card-first; a card that loses the
  // contest spirals outward to the nearest free cell. That outward search is what
  // makes the group expand when there's no room, and because it searches equally in
  // every direction it naturally stays square/compact instead of stretching into a
  // line.
  const handleAlignSelection = useCallback(() => {
    const ids = multiSelectedIdsRef.current;
    if (ids.size === 0) return;
    const all = cardsRef.current;
    const selected = all.filter((c) => ids.has(c.id));
    if (selected.length === 0) return;

    pushUndoSnapshot(all);

    const GAP = 25;
    const cellW = Math.max(...selected.map(cardWidth)) + GAP;
    const cellH = Math.max(...selected.map(cardHeight)) + GAP;
    const originX = Math.min(...selected.map((c) => c.x));
    const originY = Math.min(...selected.map((c) => c.y));

    const desired = selected.map((c) => {
      const col = Math.round((c.x - originX) / cellW);
      const row = Math.round((c.y - originY) / cellH);
      const dx = c.x - (originX + col * cellW);
      const dy = c.y - (originY + row * cellH);
      return { card: c, col, row, distSq: dx * dx + dy * dy };
    });
    // Whoever is already closest to a cell gets first claim on it.
    desired.sort((a, b) => a.distSq - b.distSq);

    const occupied = new Set<string>();
    const findFreeCell = (col: number, row: number): [number, number] => {
      if (!occupied.has(`${col},${row}`)) return [col, row];
      for (let r = 1; r < 50; r++) {
        let best: [number, number] | null = null;
        let bestDist = Infinity;
        for (let dc = -r; dc <= r; dc++) {
          for (let dr = -r; dr <= r; dr++) {
            if (Math.max(Math.abs(dc), Math.abs(dr)) !== r) continue;
            const key = `${col + dc},${row + dr}`;
            if (occupied.has(key)) continue;
            const d = dc * dc + dr * dr;
            if (d < bestDist) {
              bestDist = d;
              best = [col + dc, row + dr];
            }
          }
        }
        if (best) return best;
      }
      return [col, row];
    };

    const positions = new Map<string, { x: number; y: number }>();
    for (const { card, col, row } of desired) {
      const [c, r] = findFreeCell(col, row);
      occupied.add(`${c},${r}`);
      positions.set(card.id, { x: originX + c * cellW, y: originY + r * cellH });
    }

    const now = Date.now();
    setCards((prev) =>
      prev.map((c) => {
        const pos = positions.get(c.id);
        return pos ? { ...c, x: pos.x, y: pos.y, updatedAt: now } : c;
      })
    );
    showToast(`${selected.length} cards aligned`);
  }, [pushUndoSnapshot, showToast]);

  // Doesn't move the selected cards at all -- pushes nearby UNselected cards out of
  // the selection's territory so a following Align has room to work with.
  const handleSpaceSelection = useCallback(() => {
    const ids = multiSelectedIdsRef.current;
    if (ids.size === 0) return;
    const all = cardsRef.current;
    const selected = all.filter((c) => ids.has(c.id));
    if (selected.length === 0) return;

    const GAP = 25;
    const minX = Math.min(...selected.map((c) => c.x)) - GAP;
    const minY = Math.min(...selected.map((c) => c.y)) - GAP;
    const maxX = Math.max(...selected.map((c) => c.x + cardWidth(c))) + GAP;
    const maxY = Math.max(...selected.map((c) => c.y + cardHeight(c))) + GAP;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    pushUndoSnapshot(all);

    let movedCount = 0;
    const now = Date.now();
    const next = all.map((c) => {
      if (ids.has(c.id)) return c;
      const w = cardWidth(c);
      const h = cardHeight(c);
      const overlaps = c.x < maxX && c.x + w > minX && c.y < maxY && c.y + h > minY;
      if (!overlaps) return c;

      const cardCenterX = c.x + w / 2;
      const cardCenterY = c.y + h / 2;
      const dx = cardCenterX - centerX;
      const dy = cardCenterY - centerY;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const pushDist = Math.max(maxX - minX, maxY - minY) / 2 + Math.max(w, h) / 2 + GAP;

      movedCount += 1;
      return {
        ...c,
        x: centerX + ux * pushDist - w / 2,
        y: centerY + uy * pushDist - h / 2,
        updatedAt: now,
      };
    });

    setCards(next);
    showToast(movedCount > 0 ? `${movedCount} cards moved out of the way` : 'nothing was in the way');
  }, [pushUndoSnapshot, showToast]);

  const handleColorSelection = useCallback((color: ColorThemeKey) => {
    const ids = multiSelectedIdsRef.current;
    if (ids.size === 0) return;
    pushUndoSnapshot(cardsRef.current);
    const count = ids.size;
    const now = Date.now();
    setCards((prev) => prev.map((c) => (ids.has(c.id) ? { ...c, color, updatedAt: now } : c)));
    showToast(`${count} cards recolored`);
  }, [pushUndoSnapshot, showToast]);

  const handleDeleteSelection = useCallback(() => {
    const ids = multiSelectedIdsRef.current;
    if (ids.size === 0) return;
    pushUndoSnapshot(cardsRef.current);
    const count = ids.size;
    setCards((prev) => prev.filter((c) => !ids.has(c.id)));
    setMultiSelectedIds(new Set());
    markCardsDeleted(activeBoardIdRef.current, [...ids]);
    showToast(`${count} cards deleted`);
  }, [pushUndoSnapshot, showToast]);

  // --- Export / import ---------------------------------------------------------

  const handleExportJson = useCallback(() => {
    const result = exportSessionToJson({
      version: SESSION_VERSION,
      cards,
      viewport,
      savedAt: Date.now(),
    });
    if (!result.ok) {
      setNotice({ tone: 'error', text: `Export failed: ${result.error}` });
    }
  }, [cards, viewport]);

  const handleExportMarkdown = useCallback(() => {
    const result = exportFactoidsToMarkdown(cards.filter((c): c is TextCard => c.type === 'text'));
    if (!result.ok) {
      setNotice({ tone: 'error', text: `Export failed: ${result.error}` });
    }
  }, [cards]);

  const handleImportJson = useCallback((file: File) => {
    const reader = new FileReader();

    reader.onerror = () => {
      setNotice({ tone: 'error', text: `Could not read "${file.name}".` });
    };

    reader.onload = (e) => {
      const text = e.target?.result;
      if (typeof text !== 'string') {
        setNotice({ tone: 'error', text: `Could not read "${file.name}".` });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        setNotice({
          tone: 'error',
          text: `"${file.name}" is not valid JSON, so nothing was imported.`,
        });
        return;
      }

      const validated = validateSession(parsed);
      if (validated === null) {
        setNotice({
          tone: 'error',
          text: `"${file.name}" is valid JSON but not a vsort session, so nothing was imported.`,
        });
        return;
      }

      // Import always lands as a brand-new whiteboard, leaving whatever's
      // currently open untouched.
      const incoming = validated.data.cards.length;
      const name = file.name.replace(/\.vsort\.json$|\.json$/i, '') || 'Imported';
      // Computed from `prev`, not boardsRef.current -- see handleCreateBoard.
      let createdId = '';
      setBoards((prev) => {
        const created = importAsNewBoard(prev, validated.data, name);
        createdId = created.id;
        return created.boards;
      });
      switchToBoard(createdId);

      const repairNote =
        validated.repairs.length > 0 ? ` ${validated.repairs.join(' ')}` : '';
      setNotice({
        tone: 'info',
        text: `Imported ${incoming} cards into a new board, "${name}".${repairNote}`,
      });
    };

    reader.readAsText(file);
  }, [switchToBoard]);

  // --- Keyboard ----------------------------------------------------------------

  // Delete/Backspace removes the selected card; Escape deselects. Note that modifier
  // combinations are deliberately NOT handled: Ctrl+Backspace is delete-previous-word
  // and Cmd+Backspace is delete-to-line-start, and intercepting them destroyed notes
  // during ordinary typing.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Escape must come before the input/textarea guard below -- that guard exists
      // so Delete/Backspace don't get intercepted while typing, but it was also
      // silently swallowing Escape while a sticky's textarea had focus, which is
      // exactly when you'd want it to unfocus/deselect.
      if (e.key === 'Escape') {
        setSelectedId(null);
        setMultiSelectedIds(new Set());
        if (e.target instanceof HTMLElement) e.target.blur();
        return;
      }

      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId) {
          e.preventDefault();
          handleDeleteCard(selectedId);
        } else if (multiSelectedIds.size > 0) {
          e.preventDefault();
          handleDeleteSelection();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedId, handleDeleteCard, multiSelectedIds, handleDeleteSelection]);

  // Nothing else renders during this window -- no sidebar, so there's no Delete
  // Whiteboard button to even click on the board this is resolving for.
  if (isBoardLoading) {
    return (
      <div className="flex w-screen h-screen items-center justify-center bg-[#fbfbfb] text-[#151515] font-sans antialiased">
        <span style={{ fontSize: '15px' }}>Loading board…</span>
      </div>
    );
  }

  return (
    <div className="flex w-screen h-screen overflow-hidden bg-[#fbfbfb] text-[#151515] font-sans antialiased">
      {/* Left Sidebar (exact 300px) */}
      <Sidebar
        onAddFactoids={handleAddFactoids}
        onOpenHelp={() => setIsHelpOpen(true)}
        onExportJson={handleExportJson}
        onExportMarkdown={handleExportMarkdown}
        onImportJson={handleImportJson}
        saveState={saveState}
        notice={notice}
        onDismissNotice={() => setNotice(null)}
        onDownloadRaw={handleDownloadRaw}
        onDiscardStored={handleDiscardStored}
        boards={boards}
        activeBoardId={activeBoardId}
        onSwitchBoard={switchToBoard}
        onCreateBoard={handleCreateBoard}
        onDeleteBoard={handleDeleteBoard}
        onRenameBoard={handleRenameBoard}
        onDuplicateBoard={handleDuplicateBoard}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebarCollapse}
      />

      {/* Main Whiteboard Canvas */}
      <Canvas
        cards={cards}
        selectedId={selectedId}
        multiSelectedIds={multiSelectedIds}
        viewport={viewport}
        onSelectNote={handleSelectNote}
        onUpdateMultiSelection={handleUpdateMultiSelection}
        onCreateEmptyNote={handleCreateEmptyNote}
        onUpdateNoteText={handleUpdateNoteText}
        onUpdateNoteColor={handleUpdateNoteColor}
        onDeleteNote={handleDeleteCard}
        onMoveNote={handleMoveNote}
        onConvertToLegend={handleConvertToLegend}
        onConvertLegendToSticky={handleConvertLegendToSticky}
        onOpenDrawing={handleOpenDrawing}
        onAlignSelection={handleAlignSelection}
        onSpaceSelection={handleSpaceSelection}
        onColorSelection={handleColorSelection}
        onDeleteSelection={handleDeleteSelection}
        onUpdateViewport={setViewport}
        onUpdateCards={handleUpdateCards}
        actionToast={actionToast}
        onUndoAction={handleUndoToast}
      />

      {/* Help Modal */}
      <HelpModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />

      {/* Drawing Editor - open for at most one card at a time */}
      {drawingEditorCardId && (() => {
        const card = cards.find((c) => c.id === drawingEditorCardId);
        if (!card) return null;
        return (
          <DrawingEditorModal
            card={card}
            onSave={(strokes) => handleSaveDrawing(card.id, strokes)}
            onCancel={handleCancelDrawing}
          />
        );
      })()}
    </div>
  );
};

export default App;
