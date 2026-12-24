import React, { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { TextCard } from '../types'
import { getColorDef, getNoteFontSize, NOTE_SIZE } from '../constants'

const NOTE_PADDING = 10;

// Resolves once Inter has actually finished loading. Cards that mount before then
// (typically right on page load -- exactly when a sync has just populated several
// cards) get measured against a fallback font's metrics first; Inter then swaps in
// with different character widths, which can change the wrap point, but nothing
// else would trigger a remeasure afterward. Shared across instances since it's one
// page-wide load event, not a per-card one.
const fontsReady: Promise<void> =
  typeof document !== 'undefined' && document.fonts ? document.fonts.ready.then(() => {}) : Promise.resolve();

interface StickyNoteItemProps {
  factoid: TextCard;
  isSelected: boolean;
  /** Part of a multi-selection -- shows the same focus border as isSelected,
   * but does NOT enter text-edit mode (only one card can be focused/editable
   * at a time). */
  isGroupSelected?: boolean;
  onUpdateText: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  onStartDrag: (e: React.PointerEvent, id: string) => void;
}

export const StickyNoteItem: React.FC<StickyNoteItemProps> = ({
  factoid,
  isSelected,
  isGroupSelected = false,
  onUpdateText,
  onDelete,
  onStartDrag,
}) => {
  const [editText, setEditText] = useState(factoid.text);
  const editTextRef = useRef(factoid.text);
  editTextRef.current = editText;

  const onUpdateTextRef = useRef(onUpdateText);
  onUpdateTextRef.current = onUpdateText;

  // Mirrors the committed text so the effects below can compare against it without
  // listing factoid.text as a dependency, which made their cleanups run per keystroke.
  const committedTextRef = useRef(factoid.text);
  committedTextRef.current = factoid.text;

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Sync external text updates when not actively selected
  useEffect(() => {
    if (!isSelected) {
      setEditText(factoid.text);
      editTextRef.current = factoid.text;
    }
  }, [factoid.text, isSelected]);

  // Focus textarea when note is selected, and persist immediately when deselected
  useEffect(() => {
    if (isSelected) {
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          // Place cursor at the end of text
          const len = textareaRef.current.value.length;
          textareaRef.current.setSelectionRange(len, len);
        }
      }, 30);
    } else {
      // Guarantee text is saved immediately on deselect -- trimmed, so leaving a note
      // doesn't leave leading/trailing blank lines or spaces baked into its content
      // (e.g. from pasting, or hitting Enter then clicking away).
      const trimmed = editTextRef.current.trim();
      if (trimmed !== committedTextRef.current) {
        onUpdateTextRef.current(factoid.id, trimmed);
      }
    }
  }, [isSelected, factoid.id]);

  // Guarantee save on component unmount
  useEffect(() => {
    const id = factoid.id;
    return () => {
      const trimmed = editTextRef.current.trim();
      if (trimmed !== committedTextRef.current) {
        onUpdateTextRef.current(id, trimmed);
      }
    };
  }, [factoid.id]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setEditText(val);
    editTextRef.current = val;
    // Persist immediately on input so state is never lost -- untrimmed here on
    // purpose, so a trailing space/newline isn't yanked out from under you mid-type;
    // trimming only happens when you actually leave the note (blur/deselect/unmount).
    onUpdateText(factoid.id, val);
  };

  const handleBlur = () => {
    const trimmed = editTextRef.current.trim();
    if (trimmed !== factoid.text) {
      onUpdateText(factoid.id, trimmed);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Only an already-empty note is removed this way. Modifier combinations are left
    // alone on purpose: Ctrl+Backspace is delete-previous-word and Cmd+Backspace is
    // delete-to-line-start, so claiming them destroyed notes during ordinary typing.
    if ((e.key === 'Backspace' || e.key === 'Delete') && editText.trim() === '') {
      e.preventDefault();
      onDelete(factoid.id);
      return;
    }

    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.currentTarget.blur();
    }
  };

  const textVal = isSelected ? editText : factoid.text;
  const dynamicFontSize = getNoteFontSize(textVal);

  // The card's content height is measured straight from the textarea's own
  // scrollHeight rather than estimated from a same-size sibling <span> -- a span and
  // a textarea can wrap text at slightly different points even with identical
  // font/width, which clipped text at certain lengths since the textarea's overflow
  // was hidden and sized off the span's (occasionally wrong) guess instead of its
  // own real content.
  const [contentHeight, setContentHeight] = useState(NOTE_SIZE - NOTE_PADDING * 2);

  // Lets a remeasure be forced (fonts finishing load) without that being a real
  // change to the state shown below.
  const [remeasureTick, setRemeasureTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fontsReady.then(() => {
      if (!cancelled) setRemeasureTick((t) => t + 1);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    // scrollHeight never reads smaller than the element's current height -- it's
    // "how tall would this need to be to show all content without scrolling," which
    // is trivially satisfied once the box is already that tall or taller. Collapse
    // it first so a shrink (e.g. deleting a long note back down to one line) is
    // actually measured, instead of permanently echoing back whatever the tallest
    // past content needed.
    el.style.height = '0px';
    const measured = el.scrollHeight;
    // Set it back imperatively rather than only through the `height` style prop below --
    // if `measured` happens to equal the previous contentHeight (common; most keystrokes
    // don't change the line count), React bails out of re-rendering on an unchanged
    // state value, which would leave the element stuck at the 0px we just set it to.
    el.style.height = `${measured}px`;
    // Any lingering scroll offset would hide whatever it scrolled past, even though
    // overflow is hidden (hidden only suppresses the scrollbar, not scrolling itself) --
    // the box is always sized to show everything, so it should never need one.
    el.scrollTop = 0;
    setContentHeight(measured);
    // isSelected/isGroupSelected matter here because the border width changes between
    // states (1px vs 3px) and the card's overall width is fixed with box-sizing:
    // border-box -- selecting a note narrows its actual content width by 4px, which
    // can change where text wraps. Without remeasuring on that transition, the box
    // stayed sized for the old (wider) wrap and clipped whichever word no longer fit.
  }, [textVal, dynamicFontSize, isSelected, isGroupSelected, remeasureTick]);

  // Follows exact OKLCH pattern for specified and unspecified colors
  const colorDef = getColorDef(factoid.color);

  const handlePointerDown = (e: React.PointerEvent) => {
    // Only handle mouse / pen pointer events; native touch listeners handle touch gestures
    if (e.pointerType === 'touch') return;
    // Only left-click drags or interacts with sticky notes
    if (e.button !== 0) return;
    // Shift+click always means "toggle multi-select," even when clicking directly on
    // the currently-active textarea -- without this check first, that click would hit
    // the "let the browser place the cursor" branch below instead and never reach
    // onStartDrag's shift handling, since from here it looks identical to a normal
    // click-to-position-cursor.
    if (!e.shiftKey && e.target === textareaRef.current && isSelected) {
      return;
    }
    // The textarea's own box is only as tall as its content (so short text stays
    // visually centered), leaving padding above/below it that's part of the card but
    // not the textarea element. Selecting an unselected note already force-focuses
    // the textarea regardless of click position (see the isSelected effect above),
    // but clicking elsewhere on an ALREADY-selected note doesn't retrigger that --
    // without this, you'd need to land a click inside that thin content strip to get
    // the cursor back after it's lost focus for any reason.
    if (!e.shiftKey && isSelected) {
      textareaRef.current?.focus();
    }
    onStartDrag(e, factoid.id);
  };

  return (
    <div
      data-note="true"
      data-note-id={factoid.id}
      style={{
        width: `${NOTE_SIZE}px`,
        minWidth: `${NOTE_SIZE}px`,
        maxWidth: `${NOTE_SIZE}px`,
        minHeight: `${NOTE_SIZE}px`,
        height: `${Math.max(NOTE_SIZE, contentHeight + NOTE_PADDING * 2)}px`,
        backgroundColor: colorDef.noteBgHex,
        border: isSelected || isGroupSelected ? '3px solid #aad4f8' : '1px solid #cfcfcf',
        borderRadius: 0,
        outline: 'none',
        padding: `${NOTE_PADDING}px`,
        boxSizing: 'border-box',
        touchAction: 'none',
      }}
      className={`relative select-none flex items-center justify-center text-center cursor-grab active:cursor-grabbing ${
        isSelected ? 'z-30' : 'z-10'
      }`}
      onPointerDown={handlePointerDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* The card's height above is measured straight off this textarea's own
          scrollHeight (see the contentHeight effect), so its own height here just
          matches that exactly -- no sibling element's wrapping has to agree with it. */}
      <textarea
        ref={textareaRef}
        rows={1}
        value={isSelected ? editText : factoid.text}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
        readOnly={!isSelected}
        placeholder={isSelected ? 'type text...' : ''}
        style={{
          fontSize: `${dynamicFontSize}px`,
          color: '#141414',
          lineHeight: '1.25',
          fontFamily: 'Inter, system-ui, sans-serif',
          height: `${contentHeight}px`,
          padding: 0,
          margin: 0,
          border: 'none',
          outline: 'none',
          boxSizing: 'border-box',
        }}
        className={`w-full bg-transparent resize-none border-none outline-none text-center font-normal p-0 m-0 overflow-hidden leading-tight break-words whitespace-pre-wrap ${
          isSelected
            ? 'pointer-events-auto select-text cursor-text'
            : 'pointer-events-none select-none cursor-grab'
        }`}
      />
    </div>
  );
};
