import React, { useRef, useState, useEffect } from 'react'
import { Card, LegendKey, ColorThemeKey, Viewport } from '../types'
import { StickyNoteItem } from './StickyNoteItem'
import { LegendCardItem } from './LegendCardItem'
import { DrawingCardItem } from './DrawingCardItem'
import { ColorPickerPopover } from './ColorPickerPopover'
import { GroupActionPopover } from './GroupActionPopover'
import { ActionToast, ActionToastState } from './ActionToast'
import { cardWidth, cardHeight, MIN_ZOOM, MAX_ZOOM } from '../constants'

// Chosen so a trackpad pinch (deltaY ~1-10) keeps the feel it has always had, while a
// mouse notch (deltaY ~100-120) is clamped to roughly a 1.28x step instead of
// collapsing straight to MIN_ZOOM.
const ZOOM_SENSITIVITY = 0.01;
const MAX_WHEEL_DELTA = 25;

// Pointer capture is best-effort: it fails if the element is already detached or the
// pointer is gone. That is survivable because the window-level pointerup/pointercancel
// listeners end the gesture regardless -- but it is logged, never swallowed, because a
// silently failed capture is exactly what used to leave a drag stuck to the cursor.
function capturePointer(target: EventTarget | null, pointerId: number) {
  try {
    (target as HTMLElement | null)?.setPointerCapture?.(pointerId);
  } catch (err) {
    console.warn('vsort: could not capture pointer; relying on window fallback.', err);
  }
}

function releasePointer(target: EventTarget | null, pointerId: number) {
  try {
    (target as HTMLElement | null)?.releasePointerCapture?.(pointerId);
  } catch (err) {
    console.warn('vsort: could not release pointer capture.', err);
  }
}

interface CanvasProps {
  cards: Card[];
  selectedId: string | null;
  multiSelectedIds: Set<string>;
  viewport: Viewport;
  onSelectNote: (id: string | null) => void;
  onUpdateMultiSelection: (ids: Set<string>) => void;
  onCreateEmptyNote: (x: number, y: number) => void;
  onUpdateNoteText: (id: string, text: string) => void;
  onUpdateNoteColor: (id: string, color: ColorThemeKey) => void;
  onDeleteNote: (id: string) => void;
  onMoveNote: (id: string, newX: number, newY: number) => void;
  onConvertToLegend: (id: string) => void;
  onConvertLegendToSticky: (id: string, color: ColorThemeKey) => void;
  onOpenDrawing: (id: string) => void;
  onAlignSelection: () => void;
  onSpaceSelection: () => void;
  onColorSelection: (color: ColorThemeKey) => void;
  onDeleteSelection: () => void;
  onUpdateViewport: (viewport: Viewport) => void;
  onUpdateCards: (updater: (prev: Card[]) => Card[]) => void;
  actionToast: ActionToastState | null;
  onUndoAction: () => void;
}

// A card counts as "in" a marquee the instant any part of it overlaps the rectangle --
// deliberately simpler than Figma's own direction-dependent contained-vs-touching rule.
function rectsIntersect(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export const Canvas: React.FC<CanvasProps> = ({
  cards,
  selectedId,
  multiSelectedIds,
  viewport,
  onSelectNote,
  onUpdateMultiSelection,
  onCreateEmptyNote,
  onUpdateNoteText,
  onUpdateNoteColor,
  onDeleteNote,
  onMoveNote,
  onConvertToLegend,
  onConvertLegendToSticky,
  onOpenDrawing,
  onAlignSelection,
  onSpaceSelection,
  onColorSelection,
  onDeleteSelection,
  onUpdateViewport,
  onUpdateCards,
  actionToast,
  onUndoAction,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Real rendered size of whichever card is currently selected, used to position the
  // color picker popover. Already in world-space px as-is -- ResizeObserver's
  // contentRect ignores ancestor CSS transforms (the world layer's zoom scale among
  // them), so it must not be further divided/multiplied by zoom. Not cardWidth/
  // cardHeight: those are fixed-formula estimates that only make sense for a sticky
  // note's wrapped-text height, and were never accurate for a Legend, whose selected
  // size depends on its key count/label lengths and genuinely isn't predictable from a
  // formula. Measuring the actual DOM node is correct for every card type and stays
  // correct as a Legend grows live while typing.
  const selectedCardElRef = useRef<HTMLDivElement | null>(null);
  const [selectedCardRect, setSelectedCardRect] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    const el = selectedCardElRef.current;
    if (!el) {
      setSelectedCardRect(null);
      return;
    }
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setSelectedCardRect({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [selectedId]);

  // Marquee (Shift+drag) multi-select state, in screen-space pixels relative to the
  // container -- rendered outside the panned/zoomed "world layer" so it never gets
  // transformed, then converted to world space to test against card bounds.
  const [marqueeRect, setMarqueeRect] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const marqueeRectRef = useRef<typeof marqueeRect>(null);
  const marqueeActiveRef = useRef(false);
  const justFinishedMarqueeRef = useRef(false);
  // Same "suppress the next ghost click" pattern as justFinishedMarqueeRef -- the
  // browser synthesizes a click event after any tap (touch or mouse), and without
  // this, that click bubbled up to handleCanvasClick right after a double-tap created
  // a note, which immediately deselected it again (handleCanvasClick has no idea a
  // note was just created there -- to it this just looks like a tap on empty canvas).
  const justCreatedNoteViaTapRef = useRef(false);
  // Same pattern again -- selecting a card (on pointerdown, in handleStartDrag) can
  // itself trigger layout changes (a Legend's padding/border change dramatically
  // between view and edit state, much more than a sticky note's border-only change).
  // The browser's click event fires after that reflow has already happened, so
  // e.target at click time can land on whatever the card's edge moved away from --
  // the canvas background revealed behind it -- instead of the card you just selected,
  // making handleCanvasClick immediately deselect it. Legend's reflow is large enough
  // for this to show up reliably; a sticky note's is usually too small to notice.
  const justSelectedCardRef = useRef(false);

  // Pan state
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; vpX: number; vpY: number }>({
    x: 0,
    y: 0,
    vpX: 0,
    vpY: 0,
  });
  const hasPanMovedRef = useRef(false);

  // Dragging note state
  const [dragState, setDragState] = useState<{
    noteId: string;
    startX: number;
    startY: number;
    initialX: number;
    initialY: number;
    hasMoved: boolean;
    // Set when the dragged card is part of the current multi-selection -- every id's
    // initial position is captured so the same delta can be applied to all of them,
    // keeping the whole group moving (and selected) together instead of the old
    // behavior of collapsing the selection down to just the one card you grabbed.
    group?: Record<string, { x: number; y: number }>;
  } | null>(null);

  // Mutable refs for high-frequency gesture event listeners
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  const onUpdateViewportRef = useRef(onUpdateViewport);
  onUpdateViewportRef.current = onUpdateViewport;

  const dragStateRef = useRef(dragState);
  dragStateRef.current = dragState;

  const onMoveNoteRef = useRef(onMoveNote);
  onMoveNoteRef.current = onMoveNote;

  const isPinchingRef = useRef(false);
  const lastPinchEndTimeRef = useRef(0);
  const pinchStateRef = useRef<{
    initialDist: number;
    initialZoom: number;
    worldX: number;
    worldY: number;
  } | null>(null);

  const singleTouchPanRef = useRef<{
    startX: number;
    startY: number;
    vpX: number;
    vpY: number;
    hasMoved: boolean;
  } | null>(null);

  const singleTouchDragRef = useRef<{
    noteId: string;
    startX: number;
    startY: number;
    initialX: number;
    initialY: number;
    hasMoved: boolean;
    // Same as dragState.group on the mouse path below -- this one was missed when
    // group-drag was first added, since touch has its own separate drag tracking.
    group?: Record<string, { x: number; y: number }>;
  } | null>(null);

  // Double-tap-to-create, the touch equivalent of right-click -- touch devices have
  // no right-click, so without this there was no touch gesture for creating a note.
  const lastCanvasTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const DOUBLE_TAP_MS = 350;
  const DOUBLE_TAP_SLOP = 30;

  const cardsRef = useRef(cards);
  cardsRef.current = cards;

  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  const multiSelectedIdsRef = useRef(multiSelectedIds);
  multiSelectedIdsRef.current = multiSelectedIds;

  const onSelectNoteRef = useRef(onSelectNote);
  onSelectNoteRef.current = onSelectNote;

  const onCreateEmptyNoteRef = useRef(onCreateEmptyNote);
  onCreateEmptyNoteRef.current = onCreateEmptyNote;

  // Screen to world coordinates
  const screenToWorld = (screenX: number, screenY: number) => {
    if (!containerRef.current) return { x: screenX, y: screenY };
    const rect = containerRef.current.getBoundingClientRect();
    const relX = screenX - rect.left;
    const relY = screenY - rect.top;
    const worldX = (relX - viewport.x) / viewport.zoom;
    const worldY = (relY - viewport.y) / viewport.zoom;
    return { x: worldX, y: worldY };
  };

  // Left-click drag on empty canvas (or middle-click) pans the whiteboard canvas
  const handlePointerDown = (e: React.PointerEvent) => {
    // Only handle mouse / pen pointer events; native touch listeners handle touch gestures
    if (e.pointerType === 'touch') return;

    // If a pinch gesture is active or recently completed, suppress pointer down
    if (isPinchingRef.current || Date.now() - lastPinchEndTimeRef.current < 350) {
      return;
    }

    const target = e.target as HTMLElement;
    const isOnNote = target.closest('[data-note]') !== null;
    const isInteractive = target.closest('button, textarea, input, select') !== null;
    if (isInteractive) return;

    // Shift+left-drag on empty canvas starts a marquee selection instead of panning.
    // Single-select and multi-select are mutually exclusive -- starting a marquee
    // drops whatever single card was selected/being edited.
    if (!isOnNote && e.button === 0 && e.shiftKey) {
      if (selectedId) onSelectNote(null);
      marqueeActiveRef.current = true;
      {
        const initial = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY };
        marqueeRectRef.current = initial;
        setMarqueeRect(initial);
      }
      capturePointer(e.target, e.pointerId);
      return;
    }

    // Left-click (button 0) on empty canvas or middle-click (button 1) -> PAN CANVAS
    if (!isOnNote && (e.button === 0 || e.button === 1)) {
      setIsPanning(true);
      hasPanMovedRef.current = false;
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        vpX: viewport.x,
        vpY: viewport.y,
      };
      capturePointer(e.target, e.pointerId);
      return;
    }
  };

  // Recomputes which cards the current marquee rectangle touches and reports the
  // result live, so the selection highlight updates as the rectangle grows.
  const updateMarqueeSelection = (rect: { x0: number; y0: number; x1: number; y1: number }) => {
    if (!containerRef.current) return;
    const screenLeft = Math.min(rect.x0, rect.x1);
    const screenTop = Math.min(rect.y0, rect.y1);
    const screenRight = Math.max(rect.x0, rect.x1);
    const screenBottom = Math.max(rect.y0, rect.y1);

    const topLeft = screenToWorld(screenLeft, screenTop);
    const bottomRight = screenToWorld(screenRight, screenBottom);
    const worldRect = {
      x: topLeft.x,
      y: topLeft.y,
      w: bottomRight.x - topLeft.x,
      h: bottomRight.y - topLeft.y,
    };

    const touched = new Set<string>();
    for (const card of cards) {
      if (rectsIntersect(worldRect, { x: card.x, y: card.y, w: cardWidth(card), h: cardHeight(card) })) {
        touched.add(card.id);
      }
    }
    onUpdateMultiSelection(touched);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;

    if (isPinchingRef.current || Date.now() - lastPinchEndTimeRef.current < 350) {
      return;
    }

    if (marqueeActiveRef.current && marqueeRectRef.current) {
      const next = { ...marqueeRectRef.current, x1: e.clientX, y1: e.clientY };
      marqueeRectRef.current = next;
      setMarqueeRect(next);
      updateMarqueeSelection(next);
      return;
    }

    if (isPanning) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        hasPanMovedRef.current = true;
      }
      onUpdateViewport({
        ...viewport,
        x: panStartRef.current.vpX + dx,
        y: panStartRef.current.vpY + dy,
      });
      return;
    }

    if (dragState) {
      const dx = (e.clientX - dragState.startX) / viewport.zoom;
      const dy = (e.clientY - dragState.startY) / viewport.zoom;

      if (!dragState.hasMoved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        setDragState((prev) => (prev ? { ...prev, hasMoved: true } : null));
      }

      const draggedNote = cards.find((c) => c.id === dragState.noteId);
      if (!draggedNote) return;

      if (dragState.group) {
        for (const [gid, init] of Object.entries(dragState.group)) {
          onMoveNote(gid, init.x + dx, init.y + dy);
        }
      } else {
        const newX = dragState.initialX + dx;
        const newY = dragState.initialY + dy;
        onMoveNote(dragState.noteId, newX, newY);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;

    if (isPinchingRef.current || Date.now() - lastPinchEndTimeRef.current < 350) {
      setIsPanning(false);
      setDragState(null);
      return;
    }

    if (marqueeActiveRef.current) {
      marqueeActiveRef.current = false;
      justFinishedMarqueeRef.current = true;
      marqueeRectRef.current = null;
      setMarqueeRect(null);
      releasePointer(e.target, e.pointerId);
      return;
    }

    if (isPanning) {
      setIsPanning(false);
      releasePointer(e.target, e.pointerId);
      return;
    }

    if (dragState) {
      releasePointer(e.target, e.pointerId);
      setDragState(null);
    }
  };

  // Left-click on empty canvas deselects (does NOT create notes - right-click creates!)
  const handleCanvasClick = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (justCreatedNoteViaTapRef.current) {
      justCreatedNoteViaTapRef.current = false;
      return;
    }
    if (justSelectedCardRef.current) {
      justSelectedCardRef.current = false;
      return;
    }
    if (isPinchingRef.current || Date.now() - lastPinchEndTimeRef.current < 350) {
      return;
    }
    if (hasPanMovedRef.current) {
      hasPanMovedRef.current = false;
      return;
    }
    if (justFinishedMarqueeRef.current) {
      justFinishedMarqueeRef.current = false;
      return;
    }

    const target = e.target as HTMLElement;
    const isOnNote = target.closest('[data-note]') !== null;
    const isInteractive = target.closest('button, textarea, input, select') !== null;
    if (isOnNote || isInteractive) return;

    if (dragState?.hasMoved) return;

    // Deselect if note was selected; left click does NOT create notes
    if (selectedId) {
      onSelectNote(null);
    }
    if (multiSelectedIds.size > 0) {
      onUpdateMultiSelection(new Set());
    }
  };

  // Right-click on empty canvas creates an empty factoid
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault(); // Always suppress default browser context menu

    const target = e.target as HTMLElement;
    const isOnNote = target.closest('[data-note]') !== null;
    const isInteractive = target.closest('button, textarea, input, select') !== null;
    if (isOnNote || isInteractive) return;

    // Right-click on empty canvas creates an empty factoid note at that spot
    const { x, y } = screenToWorld(e.clientX, e.clientY);
    onCreateEmptyNote(Math.round(x), Math.round(y));
  };

  // Double-click on empty canvas also creates a note -- the mouse/trackpad equivalent
  // of touch's double-tap, alongside the existing right-click.
  const handleDoubleClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    const isOnNote = target.closest('[data-note]') !== null;
    const isInteractive = target.closest('button, textarea, input, select') !== null;
    if (isOnNote || isInteractive) return;

    const { x, y } = screenToWorld(e.clientX, e.clientY);
    onCreateEmptyNote(Math.round(x), Math.round(y));
  };

  // Multi-touch hand pinch-to-zoom, 1-finger canvas pan, 1-finger note drag, and trackpad wheel zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        // Multi-touch pinch zoom started
        isPinchingRef.current = true;
        singleTouchPanRef.current = null;

        // If a single-touch note drag was active, revert note
        if (singleTouchDragRef.current) {
          if (singleTouchDragRef.current.hasMoved) {
            if (singleTouchDragRef.current.group) {
              for (const [gid, init] of Object.entries(singleTouchDragRef.current.group)) {
                onMoveNoteRef.current(gid, init.x, init.y);
              }
            } else {
              onMoveNoteRef.current(
                singleTouchDragRef.current.noteId,
                singleTouchDragRef.current.initialX,
                singleTouchDragRef.current.initialY
              );
            }
          }
          singleTouchDragRef.current = null;
        }

        if (dragStateRef.current) {
          if (dragStateRef.current.hasMoved) {
            if (dragStateRef.current.group) {
              for (const [gid, init] of Object.entries(dragStateRef.current.group)) {
                onMoveNoteRef.current(gid, init.x, init.y);
              }
            } else {
              onMoveNoteRef.current(
                dragStateRef.current.noteId,
                dragStateRef.current.initialX,
                dragStateRef.current.initialY
              );
            }
          }
          setDragState(null);
        }

        setIsPanning(false);
        hasPanMovedRef.current = false;

        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        const rect = el.getBoundingClientRect();
        const relX = midX - rect.left;
        const relY = midY - rect.top;

        const vp = viewportRef.current;
        const worldX = (relX - vp.x) / vp.zoom;
        const worldY = (relY - vp.y) / vp.zoom;

        pinchStateRef.current = {
          initialDist: Math.max(dist, 1),
          initialZoom: vp.zoom,
          worldX,
          worldY,
        };

        if (e.cancelable) e.preventDefault();
      } else if (e.touches.length === 1) {
        // Single-finger touch
        const target = e.target as HTMLElement;
        const noteEl = target.closest('[data-note]') as HTMLElement | null;
        const isInteractive = target.closest('button, select') !== null;

        if (isInteractive) return;

        // If touching an interactive input or textarea, allow native typing/focus
        if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') {
          return;
        }

        if (noteEl) {
          // Finger touch on sticky note: bring to top layer and start finger drag!
          const noteId = noteEl.getAttribute('data-note-id');
          const note = cardsRef.current.find((c) => c.id === noteId);
          if (note && noteId) {
            // Touching a note that's already part of the group selection drags the
            // whole group together and keeps it selected -- same rule as the mouse
            // path in handleStartDrag, just tracked separately since touch has its
            // own drag state.
            const inGroup = multiSelectedIdsRef.current.size > 0 && multiSelectedIdsRef.current.has(noteId);
            let group: Record<string, { x: number; y: number }> | undefined;
            if (inGroup) {
              group = {};
              for (const c of cardsRef.current) {
                if (multiSelectedIdsRef.current.has(c.id)) group[c.id] = { x: c.x, y: c.y };
              }
            } else {
              onSelectNoteRef.current(noteId);
            }
            singleTouchDragRef.current = {
              noteId,
              startX: e.touches[0].clientX,
              startY: e.touches[0].clientY,
              initialX: note.x,
              initialY: note.y,
              hasMoved: false,
              group,
            };
            if (e.cancelable) e.preventDefault();
          }
        } else {
          // Finger touch on canvas background: start finger pan!
          const t = e.touches[0];
          singleTouchPanRef.current = {
            startX: t.clientX,
            startY: t.clientY,
            vpX: viewportRef.current.x,
            vpY: viewportRef.current.y,
            hasMoved: false,
          };
          if (e.cancelable) e.preventDefault();
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        if (e.cancelable) e.preventDefault();

        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        const rect = el.getBoundingClientRect();
        const relX = midX - rect.left;
        const relY = midY - rect.top;

        if (!pinchStateRef.current) {
          const vp = viewportRef.current;
          pinchStateRef.current = {
            initialDist: Math.max(dist, 1),
            initialZoom: vp.zoom,
            worldX: (relX - vp.x) / vp.zoom,
            worldY: (relY - vp.y) / vp.zoom,
          };
          return;
        }

        const scale = dist / pinchStateRef.current.initialDist;
        let newZoom = pinchStateRef.current.initialZoom * scale;

        // Clamp zoom between MIN_ZOOM and MAX_ZOOM
        if (newZoom > MAX_ZOOM) {
          newZoom = MAX_ZOOM;
          pinchStateRef.current.initialDist = dist;
          pinchStateRef.current.initialZoom = MAX_ZOOM;
        } else if (newZoom < MIN_ZOOM) {
          newZoom = MIN_ZOOM;
          pinchStateRef.current.initialDist = dist;
          pinchStateRef.current.initialZoom = MIN_ZOOM;
        }

        const newX = relX - pinchStateRef.current.worldX * newZoom;
        const newY = relY - pinchStateRef.current.worldY * newZoom;

        onUpdateViewportRef.current({
          x: newX,
          y: newY,
          zoom: newZoom,
        });
      } else if (e.touches.length === 1) {
        const t = e.touches[0];

        if (singleTouchDragRef.current) {
          // Dragging note with finger
          if (e.cancelable) e.preventDefault();
          const vp = viewportRef.current;
          const dx = (t.clientX - singleTouchDragRef.current.startX) / vp.zoom;
          const dy = (t.clientY - singleTouchDragRef.current.startY) / vp.zoom;

          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
            singleTouchDragRef.current.hasMoved = true;
          }

          if (singleTouchDragRef.current.group) {
            for (const [gid, init] of Object.entries(singleTouchDragRef.current.group)) {
              onMoveNoteRef.current(gid, init.x + dx, init.y + dy);
            }
          } else {
            const newX = singleTouchDragRef.current.initialX + dx;
            const newY = singleTouchDragRef.current.initialY + dy;
            onMoveNoteRef.current(singleTouchDragRef.current.noteId, newX, newY);
          }
        } else if (singleTouchPanRef.current) {
          // Panning canvas with finger
          if (e.cancelable) e.preventDefault();
          const dx = t.clientX - singleTouchPanRef.current.startX;
          const dy = t.clientY - singleTouchPanRef.current.startY;

          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
            singleTouchPanRef.current.hasMoved = true;
            hasPanMovedRef.current = true;
          }

          onUpdateViewportRef.current({
            ...viewportRef.current,
            x: singleTouchPanRef.current.vpX + dx,
            y: singleTouchPanRef.current.vpY + dy,
          });
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        if (singleTouchDragRef.current) {
          // A quick tap (no movement) on a card that was already part of the group
          // selection leaves the group as-is, same as the mouse path -- it was
          // already not single-selected at touchstart (see the `inGroup` branch
          // there), so there's nothing to re-select here either.
          if (!singleTouchDragRef.current.hasMoved && !singleTouchDragRef.current.group) {
            // Quick tap on note -> select note
            onSelectNoteRef.current(singleTouchDragRef.current.noteId);
          }
          singleTouchDragRef.current = null;
        }

        if (singleTouchPanRef.current) {
          if (!singleTouchPanRef.current.hasMoved) {
            // Quick tap on empty canvas with finger -> deselect note if selected,
            // unless it lands close enough in time/space to the previous tap, in
            // which case it's a double-tap: the touch equivalent of right-click,
            // creating a note instead.
            const touch = e.changedTouches[0];
            const now = Date.now();
            const last = lastCanvasTapRef.current;
            const isDoubleTap =
              touch &&
              last &&
              now - last.time <= DOUBLE_TAP_MS &&
              Math.hypot(touch.clientX - last.x, touch.clientY - last.y) <= DOUBLE_TAP_SLOP;

            if (isDoubleTap && touch) {
              lastCanvasTapRef.current = null;
              justCreatedNoteViaTapRef.current = true;
              const rect = el.getBoundingClientRect();
              const vp = viewportRef.current;
              const worldX = (touch.clientX - rect.left - vp.x) / vp.zoom;
              const worldY = (touch.clientY - rect.top - vp.y) / vp.zoom;
              onCreateEmptyNoteRef.current(Math.round(worldX), Math.round(worldY));
            } else {
              if (touch) lastCanvasTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
              if (selectedIdRef.current) {
                onSelectNoteRef.current(null);
              }
            }
          }
          singleTouchPanRef.current = null;
        }

        if (isPinchingRef.current) {
          isPinchingRef.current = false;
          pinchStateRef.current = null;
          lastPinchEndTimeRef.current = Date.now();
        }
      } else if (e.touches.length < 2) {
        if (isPinchingRef.current) {
          pinchStateRef.current = null;
        }
      }
    };

    // Wheel and touchpad zoom/pan
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const vp = viewportRef.current;

      if (e.ctrlKey || e.metaKey || e.altKey) {
        // Touchpad pinch zoom or wheel zoom with Ctrl / Cmd / Alt.
        // Exponential scaling is symmetric between zooming in and out and can never
        // reach zero; the old `1 + (-deltaY * 0.01)` hit zero at deltaY = 100 and went
        // negative beyond it, so a single mouse notch snapped the board to 2%.
        const delta = Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, e.deltaY));
        const newZoom = Math.min(
          MAX_ZOOM,
          Math.max(MIN_ZOOM, vp.zoom * Math.exp(-delta * ZOOM_SENSITIVITY))
        );
        const rect = el.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const newX = mouseX - ((mouseX - vp.x) / vp.zoom) * newZoom;
        const newY = mouseY - ((mouseY - vp.y) / vp.zoom) * newZoom;

        onUpdateViewportRef.current({
          x: newX,
          y: newY,
          zoom: newZoom,
        });
      } else {
        // 2-finger pan on touchpad or wheel pan
        onUpdateViewportRef.current({
          ...vp,
          x: vp.x - e.deltaX,
          y: vp.y - e.deltaY,
        });
      }
    };

    const preventSafariGestures = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: false });
    window.addEventListener('touchcancel', onTouchEnd, { passive: false });

    el.addEventListener('wheel', onWheel, { passive: false });

    el.addEventListener('gesturestart', preventSafariGestures);
    el.addEventListener('gesturechange', preventSafariGestures);
    el.addEventListener('gestureend', preventSafariGestures);

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);

      el.removeEventListener('wheel', onWheel);

      el.removeEventListener('gesturestart', preventSafariGestures);
      el.removeEventListener('gesturechange', preventSafariGestures);
      el.removeEventListener('gestureend', preventSafariGestures);
    };
  }, []);

  // setPointerCapture can fail, and a release outside the container never reaches the
  // React handlers. Either way the drag would stay live and the note would keep
  // following the cursor with no button held, then be autosaved wherever it was
  // abandoned. These fire after the React handlers, so click-to-select still works.
  useEffect(() => {
    const endGesture = () => {
      setIsPanning(false);
      setDragState(null);
    };
    window.addEventListener('pointerup', endGesture);
    window.addEventListener('pointercancel', endGesture);
    return () => {
      window.removeEventListener('pointerup', endGesture);
      window.removeEventListener('pointercancel', endGesture);
    };
  }, []);

  const handleStartDrag = (e: React.PointerEvent, id: string) => {
    // Only handle mouse / pen pointer events; native touch listeners handle touch gestures
    if (e.pointerType === 'touch') return;

    // Left-click drags note with mouse
    if (e.button !== 0) return;
    if (isPinchingRef.current || Date.now() - lastPinchEndTimeRef.current < 350) {
      return;
    }

    const note = cards.find((c) => c.id === id);
    if (!note) return;

    // Shift+click toggles this card in the multi-selection instead of starting a drag
    // or entering single-select/edit mode. Mutually exclusive with single-select --
    // this drops whatever card was individually selected/being edited.
    if (e.shiftKey) {
      if (selectedId) onSelectNote(null);
      const next = new Set(multiSelectedIds);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      onUpdateMultiSelection(next);
      return;
    }

    // Grabbing a card that's already part of the current group selection drags the
    // whole group together and keeps it selected, instead of collapsing down to just
    // this one card -- a plain click on a card OUTSIDE the group still collapses it,
    // same as before.
    if (multiSelectedIds.size > 0 && multiSelectedIds.has(id)) {
      const group: Record<string, { x: number; y: number }> = {};
      for (const c of cards) {
        if (multiSelectedIds.has(c.id)) group[c.id] = { x: c.x, y: c.y };
      }
      setDragState({
        noteId: id,
        startX: e.clientX,
        startY: e.clientY,
        initialX: note.x,
        initialY: note.y,
        hasMoved: false,
        group,
      });
      return;
    }

    // A plain click on a single card collapses any existing group selection.
    if (multiSelectedIds.size > 0) {
      onUpdateMultiSelection(new Set());
    }

    // Bring clicked sticky note to top layer immediately
    justSelectedCardRef.current = true;
    onSelectNote(id);

    setDragState({
      noteId: id,
      startX: e.clientX,
      startY: e.clientY,
      initialX: note.x,
      initialY: note.y,
      hasMoved: false,
    });

    capturePointer(e.target, e.pointerId);
  };

  return (
    <div
      ref={containerRef}
      style={{ backgroundColor: '#fbfbfb' }}
      className={`relative flex-1 h-full overflow-hidden select-none touch-none ${
        isPanning ? 'cursor-grabbing' : 'cursor-default'
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onClick={handleCanvasClick}
      onContextMenu={handleContextMenu}
      onDoubleClick={handleDoubleClick}
    >
      {/* Marquee selection rectangle -- screen space, outside the pan/zoom transform */}
      {marqueeRect && containerRef.current && (() => {
        const bounds = containerRef.current.getBoundingClientRect();
        const left = Math.min(marqueeRect.x0, marqueeRect.x1) - bounds.left;
        const top = Math.min(marqueeRect.y0, marqueeRect.y1) - bounds.top;
        const width = Math.abs(marqueeRect.x1 - marqueeRect.x0);
        const height = Math.abs(marqueeRect.y1 - marqueeRect.y0);
        return (
          <div
            className="absolute border border-[#aad4f8] bg-[#aad4f8]/15 pointer-events-none z-[9999]"
            style={{ left, top, width, height }}
          />
        );
      })()}

      {/* World layer */}
      <div
        className="absolute inset-0 origin-top-left pointer-events-none"
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
        }}
      >
        {/* Render All Cards Independently with layer stacking */}
        {cards.map((card, index) => {
          const isSelected = selectedId === card.id;
          const isMultiSelected = multiSelectedIds.has(card.id);
          const sizeStyle =
            card.type === 'legend'
              ? {}
              : { width: `${cardWidth(card)}px`, minHeight: `${cardHeight(card)}px` };
          // Group-selected cards get the exact same "Focused" border treatment as a
          // single selected card (confirmed via Figma's own componentProperties on
          // the "selected group" sticky notes) -- not a separate ring style.
          const showFocusBorder = isSelected || isMultiSelected;
          return (
            <div
              key={card.id}
              ref={isSelected ? selectedCardElRef : undefined}
              className="absolute pointer-events-auto"
              style={{
                left: `${card.x}px`,
                top: `${card.y}px`,
                ...sizeStyle,
                zIndex: isSelected || isMultiSelected ? 1000 : 10 + index,
              }}
            >
              {card.type === 'text' && (
                <StickyNoteItem
                  factoid={card}
                  isSelected={isSelected}
                  isGroupSelected={isMultiSelected}
                  onUpdateText={onUpdateNoteText}
                  onDelete={onDeleteNote}
                  onStartDrag={handleStartDrag}
                />
              )}
              {card.type === 'drawing' && (
                <DrawingCardItem card={card} isSelected={showFocusBorder} onStartDrag={handleStartDrag} />
              )}
              {card.type === 'legend' && (
                <LegendCardItem
                  card={card}
                  isSelected={showFocusBorder}
                  onStartDrag={handleStartDrag}
                  onUpdateKeys={(id: string, keys: LegendKey[]) =>
                    onUpdateCards((prev) =>
                      prev.map((c) => (c.id === id && c.type === 'legend' ? { ...c, keys, updatedAt: Date.now() } : c))
                    )
                  }
                />
              )}
            </div>
          );
        })}

        {/* Selected Note Color Picker Popover - ALWAYS TOP LAYER */}
        {(() => {
          const selectedNote = cards.find((c) => c.id === selectedId);
          if (!selectedNote) return null;
          // Prefer the real measured size (see selectedCardRect above); the formula
          // estimate is only a fallback for the one render before the ResizeObserver
          // has reported anything yet. ResizeObserver's contentRect is defined to
          // ignore ancestor CSS transforms (that's why a scale() transform never
          // triggers it at all) -- ours already reports the card's own world-space
          // size, not a zoom-scaled screen size, so it must NOT be divided by zoom
          // again here (that inflated/shrank it depending on zoom level).
          const noteW = selectedCardRect ? selectedCardRect.width : cardWidth(selectedNote);
          const noteH = selectedCardRect ? selectedCardRect.height : cardHeight(selectedNote);
          return (
            <div
              key={`popover-${selectedNote.id}`}
              className="absolute pointer-events-none"
              style={{
                left: `${selectedNote.x}px`,
                top: `${selectedNote.y}px`,
                width: `${noteW}px`,
                height: `${noteH}px`,
                zIndex: 999999,
              }}
            >
              <div className="relative w-full h-full pointer-events-none">
                <ColorPickerPopover
                  cardType={selectedNote.type}
                  currentColor={selectedNote.color}
                  onSelectColor={(color) =>
                    selectedNote.type === 'legend'
                      ? onConvertLegendToSticky(selectedNote.id, color)
                      : onUpdateNoteColor(selectedNote.id, color)
                  }
                  onConvertToLegend={() => {
                    // Converting an already-legend card would wipe its existing keys --
                    // handleConvertToLegend assumes it's starting from a sticky note.
                    if (selectedNote.type !== 'legend') onConvertToLegend(selectedNote.id);
                  }}
                  onOpenDrawing={() => onOpenDrawing(selectedNote.id)}
                  onDelete={() => onDeleteNote(selectedNote.id)}
                  zoom={viewport.zoom}
                />
              </div>
            </div>
          );
        })()}

        {/* Group bounding-box outline + action Pop-Up */}
        {multiSelectedIds.size > 0 && (() => {
          const selected = cards.filter((c) => multiSelectedIds.has(c.id));
          if (selected.length === 0) return null;
          const minX = Math.min(...selected.map((c) => c.x));
          const minY = Math.min(...selected.map((c) => c.y));
          const maxX = Math.max(...selected.map((c) => c.x + cardWidth(c)));
          const maxY = Math.max(...selected.map((c) => c.y + cardHeight(c)));
          const centerX = (minX + maxX) / 2;

          return (
            <>
              {/* Bounding-box outline around the whole selection (Figma: stroke-only,
                  no fill, #d0e7fb, sharp corners -- separate from each card's own
                  #aad4f8 border and from the drag marquee rectangle). */}
              <div
                className="absolute pointer-events-none"
                style={{
                  left: `${minX}px`,
                  top: `${minY}px`,
                  width: `${maxX - minX}px`,
                  height: `${maxY - minY}px`,
                  border: '3px solid #d0e7fb',
                  boxSizing: 'border-box',
                }}
              />

              <div
                className="absolute pointer-events-none"
                style={{ left: `${centerX}px`, top: `${maxY}px`, zIndex: 999999 }}
              >
                <div className="relative pointer-events-none">
                  <GroupActionPopover
                    onAlign={onAlignSelection}
                    onSpace={onSpaceSelection}
                    onSelectColor={onColorSelection}
                    onDelete={onDeleteSelection}
                    zoom={viewport.zoom}
                  />
                </div>
              </div>
            </>
          );
        })()}
      </div>

      <ActionToast toast={actionToast} onUndo={onUndoAction} />
    </div>
  );
};
