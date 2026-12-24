import React from 'react'
import { DrawingCard } from '../types'
import { DRAWING_WIDTH, DRAWING_HEIGHT, DRAWING_CARD_WIDTH, DRAWING_CARD_HEIGHT } from '../constants'
import { strokeToSegments } from '../utils/drawing'
import { UI } from '../theme'

interface DrawingCardItemProps {
  card: DrawingCard;
  isSelected: boolean;
  onStartDrag: (e: React.PointerEvent, id: string) => void;
}

export const DrawingCardItem: React.FC<DrawingCardItemProps> = ({ card, isSelected, onStartDrag }) => {
  return (
    <div
      data-note="true"
      data-note-id={card.id}
      style={{
        width: `${DRAWING_CARD_WIDTH}px`,
        height: `${DRAWING_CARD_HEIGHT}px`,
        backgroundColor: UI.surface,
        border: isSelected ? `3px solid ${UI.selection}` : `1px solid ${UI.borderStrong}`,
        touchAction: 'none',
      }}
      className="relative select-none cursor-grab active:cursor-grabbing overflow-hidden"
      onPointerDown={(e) => onStartDrag(e, card.id)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg
        viewBox={`0 0 ${DRAWING_WIDTH} ${DRAWING_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full pointer-events-none"
      >
        {card.strokes.map((stroke, i) =>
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
    </div>
  );
};
