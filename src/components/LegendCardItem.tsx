import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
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

  // Hold-and-drag a key's color dot to reorder it, while editing. Each key's color is
  // already unique within a legend (handleAddKey only offers unused ones), so it also
  // doubles as a stable identity for rows across reorders -- using the array index as
  // a key would make React keep each DOM/input node in place and just swap its props
  // when rows move, which can mix up stray focus/selection on whichever element used
  // to be at that position.
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const rowElsRef = useRef<Record<number, HTMLDivElement | null>>({});

  const moveKey = (from: number, to: number) => {
    if (from === to) return;
    setDraftKeys((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setDragIndex(to);
  };

  const handleDotPointerDown = (e: React.PointerEvent, index: number) => {
    if (!isSelected) return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDragIndex(index);
  };

  const handleDotPointerMove = (e: React.PointerEvent) => {
    if (dragIndex === null) return;
    e.stopPropagation();
    for (const [key, el] of Object.entries(rowElsRef.current)) {
      const idx = Number(key);
      if (!el || idx === dragIndex) continue;
      const rect = el.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      if ((idx < dragIndex && e.clientY < mid) || (idx > dragIndex && e.clientY > mid)) {
        moveKey(dragIndex, idx);
        break;
      }
    }
  };

  const handleDotPointerUp = (e: React.PointerEvent) => {
    if (dragIndex === null) return;
    e.stopPropagation();
    setDragIndex(null);
  };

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

  // Sizes each label input to its actual rendered text width, not the HTML `size`
  // attribute (character count * an average glyph width) that used to drive it --
  // "size" is inherently approximate for a proportional font, and badly overestimates
  // a label with lots of narrow letters (i/l/t), leaving a visible gap of empty
  // underline before the X. Same collapse-then-measure technique as StickyNoteItem's
  // height fix: scrollWidth never reads smaller than the element's current width, so
  // it's reset to 0 first or a shrink (deleting characters) would never be reflected.
  useLayoutEffect(() => {
    for (const el of Object.values(inputRefs.current)) {
      if (!el) continue;
      el.style.width = '0px';
      el.style.width = `${el.scrollWidth}px`;
    }
  }, [draftKeys]);

  const handleLabelChange = (index: number, newLabel: string) => {
    setDraftKeys((prev) => prev.map((k, i) => (i === index ? { ...k, label: newLabel } : k)));
  };

  const handleDeleteKey = (index: number) => {
    setDraftKeys((prev) => prev.filter((_, i) => i !== index));
  };

  const availableColors = COLOR_KEYS.filter((c) => !draftKeys.some((k) => k.color === c));
  // Figma's "Add key" swatches are two explicit rows ("top row"/"bottom row"), split
  // evenly regardless of how many are left (8 -> 4+4, 7 -> 4+3, 6 -> 3+3, 5 -> 3+2),
  // not a reflowing wrap. A flex-wrap row only wraps once it runs OUT of width, so
  // once the card was free to grow wide for a long key label, nothing forced a second
  // row at all -- all of them sat on one line and dragged the whole card wide with it.
  const topRowColors = availableColors.slice(0, Math.ceil(availableColors.length / 2));
  const bottomRowColors = availableColors.slice(Math.ceil(availableColors.length / 2));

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
        // Always hugs content, 140px minimum -- per Figma's own comment on this
        // component ("no line breaks in keys -> instead grow right"), a long key
        // label should widen the card, not get truncated with an ellipsis or wrapped.
        // That applies in the view state too, not just while editing with 2+ keys.
        width: 'auto',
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
                key={item.color}
                ref={(el) => { rowElsRef.current[index] = el; }}
                className="flex items-center"
                style={{
                  padding: '7px 13px',
                  gap: '10px',
                  boxSizing: 'border-box',
                  backgroundColor: isSelected && dragIndex === index ? '#e9e9e9' : undefined,
                }}
              >
                <div
                  style={{
                    width: '15px',
                    height: '15px',
                    backgroundColor: def.dotHex,
                    border: '1px solid #bababa',
                    touchAction: isSelected ? 'none' : undefined,
                  }}
                  className={`rounded-full shrink-0 ${isSelected ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  onPointerDown={(e) => handleDotPointerDown(e, index)}
                  onPointerMove={handleDotPointerMove}
                  onPointerUp={handleDotPointerUp}
                  onPointerCancel={handleDotPointerUp}
                  title={isSelected ? 'drag to reorder' : undefined}
                />
                {isSelected ? (
                  <>
                    {/* Figma: "text box" has a BOTTOM border only (an underline), not a
                        bordered pill/box -- the actively-typed key gets a MINIMUM 90px
                        width (not fixed: it still grows past that for a longer label,
                        rather than clipping), a committed one just hugs its content.
                        minWidth, not a width check on item.label being empty -- that
                        snapped the underline from 90px straight down to one character's
                        width the instant you typed, instead of it staying put/stretching. */}
                    <div
                      className="flex items-center shrink-0"
                      style={{
                        borderBottom: '1px solid #cfcfcf',
                        boxSizing: 'border-box',
                        minWidth: focusIndex === index ? '90px' : undefined,
                      }}
                    >
                      <input
                        ref={(el) => { inputRefs.current[index] = el; }}
                        type="text"
                        value={item.label}
                        onChange={(e) => handleLabelChange(index, e.target.value)}
                        onFocus={() => setFocusIndex(index)}
                        onPointerDown={(e) => e.stopPropagation()}
                        placeholder="|"
                        className="min-w-0 bg-transparent outline-none text-[15px] text-[#141414] font-normal"
                      />
                    </div>
                    {/* A sibling of the underlined label box, not nested inside it, with
                        ml-auto pushing it flush to the row's right edge -- otherwise its
                        position tracked the label's width, landing in a different column
                        on every row instead of a single aligned one down the list. */}
                    <button
                      type="button"
                      onClick={() => handleDeleteKey(index)}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="ml-auto text-[#6a6a6a] hover:text-[#141414] cursor-pointer shrink-0"
                      title="remove"
                    >
                      <X size={14} strokeWidth={1.5} />
                    </button>
                  </>
                ) : (
                  <span style={{ fontSize: '15px', color: '#141414', fontWeight: 400 }} className="leading-none whitespace-nowrap">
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
            {availableColors.length === 0 ? (
              <span className="text-[12px] text-[#a6a6a6]">no colors left</span>
            ) : (
              [topRowColors, bottomRowColors].filter((row) => row.length > 0).map((row, rowIndex) => (
                <div key={rowIndex} className="flex items-center justify-center" style={{ gap: '10px' }}>
                  {row.map((key) => {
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
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
