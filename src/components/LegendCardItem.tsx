import React, { useState, useEffect, useRef } from 'react'
import { LegendCard, LegendKey, ColorThemeKey } from '../types'
import { getColorDef, COLOR_KEYS } from '../constants'
import { X } from './Icons'

interface LegendCardItemProps {
  card: LegendCard;
  /** True single-select/focus -- this is what drives edit mode, same as a Sticky
   * Note's Focused state. Not the same as being part of a multi-selection. */
  isSelected: boolean;
  /** Part of a multi-selection -- shows the same border as isSelected, but never
   * enters edit mode (only one card can be focused/editable at a time). */
  isGroupSelected?: boolean;
  onUpdateKeys: (id: string, keys: LegendKey[]) => void;
  onStartDrag: (e: React.PointerEvent, id: string) => void;
}

// Exact layout pulled from Figma's own auto-layout properties (padding/itemSpacing/
// alignment), not inferred from bounding boxes:
// - Card: itemSpacing 10 between Titlebar/Contents/Add-key. View state has 10px
//   padding on all sides; Edit* states have ZERO outer padding -- each inner section
//   carries its own padding instead.
// - Titlebar (edit only): 10px padding all sides, full width.
// - Each key row: 13px left/right, 7px top/bottom padding, 10px gap between the dot
//   and the label/pill. Zero gap BETWEEN rows (Contents itself has no itemSpacing --
//   the row padding is what creates the visual spacing).
// - Add key box: full width (flush to the card edge), 10px padding top/bottom ONLY
//   (no left/right), content centered, its own 1px #cfcfcf border.
export const LegendCardItem: React.FC<LegendCardItemProps> = ({
  card,
  isSelected,
  isGroupSelected = false,
  onUpdateKeys,
  onStartDrag,
}) => {
  const [draftKeys, setDraftKeys] = useState<LegendKey[]>(card.keys);
  const [focusIndex, setFocusIndex] = useState<number | null>(null);
  const inputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const draftKeysRef = useRef(draftKeys);
  draftKeysRef.current = draftKeys;

  // Load the draft when focus begins, commit it when focus ends -- the exact same
  // boundary StickyNoteItem uses for its own text.
  useEffect(() => {
    if (isSelected) {
      setDraftKeys(card.keys);
    } else {
      onUpdateKeys(card.id, draftKeysRef.current.filter((k) => k.label.trim() !== ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSelected]);

  useEffect(() => {
    if (focusIndex !== null) inputRefs.current[focusIndex]?.focus();
  }, [focusIndex]);

  const handleLabelChange = (index: number, newLabel: string) => {
    setDraftKeys((prev) => prev.map((k, i) => (i === index ? { ...k, label: newLabel } : k)));
  };

  const handleDeleteKey = (index: number) => {
    setDraftKeys((prev) => prev.filter((_, i) => i !== index));
  };

  const availableColors = COLOR_KEYS.filter((c) => !draftKeys.some((k) => k.color === c));

  const handleAddKey = (color: ColorThemeKey) => {
    setDraftKeys((prev) => [...prev, { color, label: '' }]);
    setFocusIndex(draftKeys.length);
  };

  const showFocusBorder = isSelected || isGroupSelected;
  const rows = isSelected ? draftKeys : card.keys;

  return (
    <div
      data-note="true"
      data-note-id={card.id}
      style={{
        // Fixed 140px to start; Figma only lets the card grow past that once it has
        // 2+ keys (EditTwo/EditThree drop the fixed width and hug content instead).
        width: isSelected && draftKeys.length >= 2 ? 'auto' : '140px',
        minWidth: '140px',
        backgroundColor: '#f3f3f3',
        border: showFocusBorder ? '3px solid #aad4f8' : '1px solid #e4e4e4',
        borderRadius: 0,
        boxSizing: 'border-box',
        padding: isSelected ? 0 : '10px',
      }}
      className="relative select-none flex flex-col cursor-grab active:cursor-grabbing font-sans"
      onPointerDown={(e) => onStartDrag(e, card.id)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="flex flex-col" style={{ gap: '10px' }}>
        {/* Titlebar */}
        <div style={isSelected ? { padding: '10px', boxSizing: 'border-box' } : undefined}>
          <span style={{ fontSize: '15px', color: '#141414', fontWeight: 500 }} className="leading-none select-none">
            Legend
          </span>
        </div>

        {/* Contents: rows have their own padding, zero gap between them */}
        <div className="flex flex-col">
          {rows.map((item, index) => {
            const def = getColorDef(item.color);
            return (
              <div
                key={index}
                className="flex items-center"
                style={{ padding: '7px 13px', gap: '10px', boxSizing: 'border-box' }}
              >
                <div
                  style={{ width: '15px', height: '15px', backgroundColor: def.dotHex, border: '1px solid #bababa' }}
                  className="rounded-full shrink-0"
                />
                {isSelected ? (
                  // Figma: "text box" has a BOTTOM border only (an underline), not a
                  // bordered pill/box -- the empty/actively-typed key gets a fixed
                  // 90px width, a committed one with text just hugs its content.
                  <div
                    className={`flex items-center ${item.label ? 'shrink-0' : 'w-[90px]'}`}
                    style={{ borderBottom: '1px solid #cfcfcf', gap: '10px', boxSizing: 'border-box' }}
                  >
                    <input
                      ref={(el) => { inputRefs.current[index] = el; }}
                      type="text"
                      value={item.label}
                      onChange={(e) => handleLabelChange(index, e.target.value)}
                      onPointerDown={(e) => e.stopPropagation()}
                      placeholder="|"
                      size={Math.max(1, item.label.length)}
                      className="min-w-0 bg-transparent outline-none text-[15px] text-[#141414] font-normal"
                    />
                    <button
                      type="button"
                      onClick={() => handleDeleteKey(index)}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="text-[#6a6a6a] hover:text-[#141414] cursor-pointer shrink-0"
                      title="remove"
                    >
                      <X size={14} strokeWidth={1.5} />
                    </button>
                  </div>
                ) : (
                  <span style={{ fontSize: '15px', color: '#141414', fontWeight: 400 }} className="leading-none truncate">
                    {item.label}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Add key -- full width, flush to the card edge, top/bottom padding only */}
        {isSelected && (
          <div
            className="flex flex-col items-center w-full"
            style={{ padding: '10px 0', gap: '10px', borderTop: '1px solid #cfcfcf', boxSizing: 'border-box' }}
          >
            <span style={{ fontSize: '15px', color: '#316e9f', fontWeight: 400 }} className="leading-none">
              Add key
            </span>
            <div className="flex items-center justify-center flex-wrap" style={{ gap: '10px' }}>
              {availableColors.map((key) => {
                const def = getColorDef(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleAddKey(key)}
                    onPointerDown={(e) => e.stopPropagation()}
                    style={{ width: '23px', height: '23px', backgroundColor: def.swatchHex, border: '1px solid #bababa' }}
                    className="rounded-full cursor-pointer hover:brightness-95 transition-colors shrink-0"
                    title={def.name}
                  />
                );
              })}
              {availableColors.length === 0 && (
                <span className="text-[12px] text-[#a6a6a6]">no colors left</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
