import React from 'react'
import { ColorThemeKey } from '../types'
import { getColorDef, COLOR_KEYS } from '../constants'
import { KeyRound, Trash2, Pencil } from './Icons'

interface ColorPickerPopoverProps {
  /** Which ring shows as "current": a sticky's color genuinely is its identity, but a
   * drawing or legend's `color` field is just whatever it happened to carry over from
   * before conversion -- ringing a swatch for those would claim a color they don't
   * actually have. Ring the icon for their real type instead (pencil for drawing, key
   * for legend); text still rings its actual color swatch. */
  cardType: 'text' | 'drawing' | 'legend';
  currentColor: ColorThemeKey;
  onSelectColor: (color: ColorThemeKey) => void;
  onConvertToLegend: () => void;
  onOpenDrawing: () => void;
  onDelete: () => void;
  zoom?: number;
}

const CIRCLE = 35;
const COL_GAP = 23.5;
const ROW_GAP = 15;

// Single unified 4-column grid: 8 color swatches (rows 1-2) then draw / key / [gap] /
// trash (row 3) -- all in one box, not a separate swatch card plus a detached icon
// row below it. Matches the Figma "Pop-Up / Property 1=Default" component exactly.
export const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  cardType,
  currentColor,
  onSelectColor,
  onConvertToLegend,
  onOpenDrawing,
  onDelete,
  zoom = 1,
}) => {
  const pointer = (
    <svg width="38.15" height="24.5" viewBox="0 0 38.15 24.5" className="z-10 shrink-0 -mb-[1px]">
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
          const isSelected = cardType === 'text' && key === currentColor;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectColor(key)}
              onMouseDown={(e) => e.preventDefault()}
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
          onMouseDown={(e) => e.preventDefault()}
          style={{
            width: `${CIRCLE}px`,
            height: `${CIRCLE}px`,
            backgroundColor: '#fbfbfb',
            border: cardType === 'drawing' ? '3px solid #aad4f8' : '1px solid #bababa',
          }}
          className="rounded-full flex items-center justify-center cursor-pointer hover:bg-[#eaeaea] transition-colors text-[#6a6a6a]"
          title="draw"
        >
          <Pencil size={18} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={onConvertToLegend}
          onMouseDown={(e) => e.preventDefault()}
          style={{
            width: `${CIRCLE}px`,
            height: `${CIRCLE}px`,
            backgroundColor: '#fbfbfb',
            border: cardType === 'legend' ? '3px solid #aad4f8' : '1px solid #bababa',
          }}
          className="rounded-full flex items-center justify-center cursor-pointer hover:bg-[#eaeaea] transition-colors text-[#6a6a6a]"
          title="make this a legend key"
        >
          <KeyRound size={18} strokeWidth={1.5} />
        </button>
        <div />
        <button
          type="button"
          onClick={onDelete}
          onMouseDown={(e) => e.preventDefault()}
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
        transformOrigin: 'top center',
      }}
      className="absolute left-1/2 top-full mt-[2px] z-50 flex flex-col items-center select-none pointer-events-auto"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {pointer}
      {card}
    </div>
  );
};
