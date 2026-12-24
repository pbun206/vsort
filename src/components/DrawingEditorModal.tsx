import React, { useState, useRef, useEffect, useCallback } from 'react'
import { Card, Stroke, StrokePoint } from '../types'
import { DRAWING_WIDTH, DRAWING_HEIGHT } from '../constants'
import { strokeToSegments } from '../utils/drawing'
import { Pencil, Eraser, Undo2, Redo2, Save } from './Icons'
import { UI } from '../theme'
import { ConfirmationDialog } from './ConfirmationDialog'

interface DrawingEditorModalProps {
  card: Card;
  onSave: (strokes: Stroke[]) => void;
  onCancel: () => void;
}

// Matches the Figma "Icon Button / Toggle" component: Off is the same
// bg/border as every other icon button; On is a filled dark circle (same
// fill-the-circle convention as the "Add Factoids" button's active state),
// not a colored border.
const toolButtonStyle = (active: boolean): React.CSSProperties => ({
  width: '34px',
  height: '34px',
  borderRadius: '50%',
  backgroundColor: active ? UI.accent : UI.surface,
  border: `1px solid ${UI.border}`,
});

export const DrawingEditorModal: React.FC<DrawingEditorModalProps> = ({ card, onSave, onCancel }) => {
  const initialStrokes = card.type === 'drawing' ? card.strokes : [];

  const [strokes, setStrokes] = useState<Stroke[]>(initialStrokes);
  const [currentStroke, setCurrentStroke] = useState<Stroke | null>(null);
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');

  const initialStrokesRef = useRef(initialStrokes);
  const [undoStack, setUndoStack] = useState<Stroke[][]>([]);
  const [redoStack, setRedoStack] = useState<Stroke[][]>([]);
  const svgRef = useRef<SVGSVGElement>(null);
  const drawingRef = useRef(false);

  // Mirrors state so commit/undo/redo can read "the value right now" synchronously,
  // outside of any setState updater function -- updater functions get double-invoked
  // under StrictMode, which would otherwise double-push onto the undo stack.
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const currentStrokeRef = useRef(currentStroke);
  currentStrokeRef.current = currentStroke;

  const isDirty = JSON.stringify(strokes) !== JSON.stringify(initialStrokesRef.current);

  const toLocalPoint = (e: React.PointerEvent): StrokePoint => {
    const rect = svgRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * DRAWING_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * DRAWING_HEIGHT,
      pressure: e.pressure || 0.5,
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    setCurrentStroke({
      tool,
      color: tool === 'eraser' ? UI.surface : UI.textDark,
      points: [toLocalPoint(e)],
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!drawingRef.current) return;
    setCurrentStroke((prev) => (prev ? { ...prev, points: [...prev.points, toLocalPoint(e)] } : prev));
  };

  const commitStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const finished = currentStrokeRef.current;
    setCurrentStroke(null);
    if (!finished || finished.points.length < 2) return;

    setUndoStack((s) => [...s, strokesRef.current]);
    setRedoStack([]);
    setStrokes((s) => [...s, finished]);
  };

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, strokesRef.current]);
    setUndoStack((s) => s.slice(0, -1));
    setStrokes(prev);
  }, [undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((s) => [...s, strokesRef.current]);
    setRedoStack((r) => r.slice(0, -1));
    setStrokes(next);
  }, [redoStack]);

  // Ctrl+Z/Ctrl+Shift+Z act on THIS editor's own history while it's open. App.tsx's
  // own board-level undo listener skips entirely while a drawing editor is open, so
  // there's no conflict between the two stacks.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isUndoKey = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z';
      if (!isUndoKey) return;
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  const [showExitConfirm, setShowExitConfirm] = useState(false);

  const requestClose = () => {
    if (isDirty) {
      setShowExitConfirm(true);
      return;
    }
    onCancel();
  };

  return (
    <div
      className="fixed inset-0 z-[200000] flex items-center justify-center bg-black/40 select-none font-sans"
      onClick={requestClose}
    >
      <div
        style={{
          width: '801px',
          maxWidth: '96vw',
          backgroundColor: UI.bg,
          border: `1px solid ${UI.border}`,
          borderRadius: '10px',
          padding: '20px 32px 11px',
        }}
        className="flex flex-col items-center gap-[10px]"
        onClick={(e) => e.stopPropagation()}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${DRAWING_WIDTH} ${DRAWING_HEIGHT}`}
          preserveAspectRatio="xMidYMid meet"
          style={{
            width: '100%',
            aspectRatio: `${DRAWING_WIDTH} / ${DRAWING_HEIGHT}`,
            backgroundColor: UI.surface,
            border: `1px solid ${UI.border}`,
            borderRadius: '10px',
            touchAction: 'none',
            cursor: 'crosshair',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={commitStroke}
          onPointerLeave={commitStroke}
          onPointerCancel={commitStroke}
        >
          {[...strokes, ...(currentStroke ? [currentStroke] : [])].map((stroke, i) =>
            strokeToSegments(stroke).map((seg, j) => (
              <line
                key={`${i}-${j}`}
                x1={seg.x1}
                y1={seg.y1}
                x2={seg.x2}
                y2={seg.y2}
                stroke={stroke.tool === 'eraser' ? UI.surface : stroke.color}
                strokeWidth={seg.width}
                strokeLinecap="round"
              />
            ))
          )}
        </svg>

        <div className="w-full flex items-center gap-2 py-3">
          <button type="button" onClick={() => setTool('pen')} title="pen" style={toolButtonStyle(tool === 'pen')} className={`flex items-center justify-center cursor-pointer ${tool === 'pen' ? 'text-[#fbfbfb]' : 'text-[#6a6a6a]'}`}>
            <Pencil size={18} strokeWidth={1.75} />
          </button>
          <button type="button" onClick={() => setTool('eraser')} title="eraser" style={toolButtonStyle(tool === 'eraser')} className={`flex items-center justify-center cursor-pointer ${tool === 'eraser' ? 'text-[#fbfbfb]' : 'text-[#6a6a6a]'}`}>
            <Eraser size={18} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="undo"
            style={toolButtonStyle(false)}
            className="flex items-center justify-center cursor-pointer text-[#6a6a6a] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Undo2 size={18} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="redo"
            style={toolButtonStyle(false)}
            className="flex items-center justify-center cursor-pointer text-[#6a6a6a] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Redo2 size={18} strokeWidth={1.75} />
          </button>

          <div className="flex-1" />

          <button type="button" onClick={() => onSave(strokes)} title="save" style={toolButtonStyle(false)} className="flex items-center justify-center cursor-pointer text-[#6a6a6a]">
            <Save size={18} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {showExitConfirm && (
        <ConfirmationDialog
          message="Are you sure you want to exit? Work will not be saved."
          buttons={[
            { label: "Don't save", onClick: onCancel },
            { label: 'Cancel', onClick: () => setShowExitConfirm(false) },
            { label: 'Save', onClick: () => onSave(strokes) },
          ]}
        />
      )}
    </div>
  );
};
