import React, { useState, useRef, useEffect } from 'react'
import { TextCard } from '../types'
import { getColorDef, getNoteFontSize, NOTE_SIZE } from '../constants'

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
      // Guarantee text is saved immediately on deselect
      if (editTextRef.current !== committedTextRef.current) {
        onUpdateTextRef.current(factoid.id, editTextRef.current);
      }
    }
  }, [isSelected, factoid.id]);

  // Guarantee save on component unmount
  useEffect(() => {
    const id = factoid.id;
    return () => {
      if (editTextRef.current !== committedTextRef.current) {
        onUpdateTextRef.current(id, editTextRef.current);
      }
    };
  }, [factoid.id]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setEditText(val);
    editTextRef.current = val;
    // Persist immediately on input so state is never lost
    onUpdateText(factoid.id, val);
  };

  const handleBlur = () => {
    if (editTextRef.current !== factoid.text) {
      onUpdateText(factoid.id, editTextRef.current);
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

  // Follows exact OKLCH pattern for specified and unspecified colors
  const colorDef = getColorDef(factoid.color);

  const handlePointerDown = (e: React.PointerEvent) => {
    // Only handle mouse / pen pointer events; native touch listeners handle touch gestures
    if (e.pointerType === 'touch') return;
    // Only left-click drags or interacts with sticky notes
    if (e.button !== 0) return;
    if (e.target === textareaRef.current && isSelected) {
      return;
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
        height: 'auto',
        backgroundColor: colorDef.noteBgHex,
        border: isSelected || isGroupSelected ? '3px solid #aad4f8' : '1px solid #cfcfcf',
        borderRadius: 0,
        outline: 'none',
        padding: '10px',
        boxSizing: 'border-box',
        touchAction: 'none',
      }}
      className={`relative select-none flex items-center justify-center text-center cursor-grab active:cursor-grabbing ${
        isSelected ? 'z-30' : 'z-10'
      }`}
      onPointerDown={handlePointerDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 
        Text layer with permanent grid-overlay:
        The Sizing Ghost Span sizes the grid cell to the exact natural height of the text.
        The card extends vertically when text is long, so text never overflows.
        The permanent <textarea> matches that exact height and position at all times.
        There is zero mounting/unmounting of elements and zero upward shift on selection!
      */}
      <div className="grid place-items-center w-full">
        {/* Sizing ghost span ensures exact line-wrapping and height */}
        <span
          aria-hidden="true"
          style={{
            fontSize: `${dynamicFontSize}px`,
            color: 'transparent',
            lineHeight: '1.25',
            fontFamily: 'Inter, system-ui, sans-serif',
            gridArea: '1 / 1',
            padding: 0,
            margin: 0,
            border: 'none',
            boxSizing: 'border-box',
          }}
          className="invisible pointer-events-none select-none break-words whitespace-pre-wrap text-center font-normal p-0 m-0 leading-tight w-full"
        >
          {textVal || '\u00A0'}
        </span>

        {/* Permanent textarea: always rendered, perfectly centered, zero shift, extends with card */}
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
            gridArea: '1 / 1',
            minHeight: 0,
            padding: 0,
            margin: 0,
            border: 'none',
            outline: 'none',
            boxSizing: 'border-box',
          }}
          className={`w-full h-full bg-transparent resize-none border-none outline-none text-center font-normal p-0 m-0 overflow-hidden leading-tight break-words whitespace-pre-wrap ${
            isSelected
              ? 'pointer-events-auto select-text cursor-text'
              : 'pointer-events-none select-none cursor-grab'
          }`}
        />
      </div>
    </div>
  );
};
