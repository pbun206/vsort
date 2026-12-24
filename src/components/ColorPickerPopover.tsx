import React from 'react'
import { ColorThemeKey } from '../types'
import { getColorDef, COLOR_KEYS } from '../constants'
import { KeyRound, Trash2, Pencil } from './Icons'

interface ColorPickerPopoverProps {
  currentColor: ColorThemeKey;
  onSelectColor: (color: ColorThemeKey) => void;
  onConvertToLegend: () => void;
  onOpenDrawing: () => void;
  onDelete: () => void;
  zoom?: number;
  /** Flips the popup above the anchor instead of below, when there isn't room
   * below in the visible canvas (would otherwise be clipped by overflow-hidden). */
  openUpward?: boolean;
}

const CIRCLE = 35;
const COL_GAP = 23.5;
const ROW_GAP = 15;

// Single unified 4-column grid: 8 color swatches (rows 1-2) then draw / key / [gap] /
// trash (row 3) -- all in one box, not a separate swatch card plus a detached icon
// row below it. Matches the Figma "Pop-Up / Property 1=Default" component exactly.
export const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  currentColor,
  onSelectColor,
  onConvertToLegend,
  onOpenDrawing,
  onDelete,
  zoom = 1,
  openUpward = false,
}) => {
  const pointer = (
    <svg width="38.15" height="24.5" viewBox="0 0 38.15 24.5" className={`z-10 shrink-0 ${openUpward ? '-mt-[1px] rotate-180' : '-mb-[1px]'}`}>
      <polygon points="19.075,1 37.15,24 1,24" fill="#f3f3f3" stroke="#e4e4e4" strokeWidth="1" />
      <line x1="2" y1="24" x2="36.15" y2="24" stroke="#f3f3f3" strokeWidth="2" />
    </svg>
  );

  const card = (
    <div
      style={{ width: '234px', backgroundColor: '#f3f3f3', border: '1px solid #e4e4e4', borderRadius: '10px' }}
      className="shrink-0 p-[12px]"
    >
      <div
        className="grid"
        style={{ gridTemplateColumns: `repeat(4, ${CIRCLE}px)`, columnGap: `${COL_GAP}px`, rowGap: `${ROW_GAP}px` }}
      >
        {COLOR_KEYS.map((key) => {
          const def = getColorDef(key);
          const isSelected = key === currentColor;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectColor(key)}
              style={{
                width: `${CIRCLE}px`,
                height: `${CIRCLE}px`,
                backgroundColor: def.swatchHex,
                border: isSelected ? '3px solid #aad4f8' : '1px solid #bababa',
              }}
              className="rounded-full cursor-pointer hover:brightness-95 transition-colors"
              title={def.name}
            />
          );
        })}

        <button
          type="button"
          onClick={onOpenDrawing}
          style={{ width: `${CIRCLE}px`, height: `${CIRCLE}px`, backgroundColor: '#fbfbfb', border: '1px solid #bababa' }}
          className="rounded-full flex items-center justify-center cursor-pointer hover:bg-[#eaeaea] transition-colors text-[#6a6a6a]"
          title="draw"
        >
          <Pencil size={18} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={onConvertToLegend}
          style={{ width: `${CIRCLE}px`, height: `${CIRCLE}px`, backgroundColor: '#fbfbfb', border: '1px solid #bababa' }}
          className="rounded-full flex items-center justify-center cursor-pointer hover:bg-[#eaeaea] transition-colors text-[#6a6a6a]"
          title="make this a legend key"
        >
          <KeyRound size={18} strokeWidth={1.5} />
        </button>
        <div />
        <button
          type="button"
          onClick={onDelete}
          style={{ width: `${CIRCLE}px`, height: `${CIRCLE}px`, backgroundColor: '#fefafa', border: '1px solid #bababa' }}
          className="rounded-full flex items-center justify-center cursor-pointer hover:bg-[#eaeaea] transition-colors text-[#c06868]"
          title="delete"
        >
          <Trash2 size={18} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );

  return (
    <div
      style={{
        width: '234px',
        transform: `translateX(-50%) scale(${1 / (zoom || 1)})`,
        transformOrigin: openUpward ? 'bottom center' : 'top center',
      }}
      className={`absolute left-1/2 z-50 flex flex-col items-center select-none pointer-events-auto ${
        openUpward ? 'bottom-full mb-[2px]' : 'top-full mt-[2px]'
      }`}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {openUpward ? (
        <>
          {card}
          {pointer}
        </>
      ) : (
        <>
          {pointer}
          {card}
        </>
      )}
    </div>
  );
};
