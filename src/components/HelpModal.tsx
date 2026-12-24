import React from 'react'
import { X } from './Icons'

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const items = [
    {
      title: 'splitting lines into multiple factoids',
      desc: 'if you split up the line in the sidebar textarea, you get multiple factoids on the canvas.',
    },
    {
      title: 'right click creates empty factoid',
      desc: 'right click anywhere on empty whiteboard canvas to create an empty factoid note at that spot.',
    },
    {
      title: 'sticky note color dialog & edit mode',
      desc: 'the color dialog opens when you click on a sticky note. it opens edit mode to edit text and select from the 8 colors.',
    },
    {
      title: 'adaptive font size',
      desc: 'if the text becomes longer, it dynamically scales font size (20px -> 15px -> 14px) to stay centered inside the note.',
    },
    {
      title: 'left click drag & middle click pan',
      desc: 'click and drag with left click (or middle click) on empty canvas to pan across the canvas whiteboard.',
    },
    {
      title: 'zoom in and zoom out',
      desc: 'pinch on a touchpad or touch screen to zoom. with a mouse, hold ctrl and scroll — scrolling on its own pans the canvas instead.',
    },
    {
      title: 'touch screen gestures',
      desc: 'drag a sticky note with one finger, pan the canvas by dragging the background, and pinch with two fingers to zoom.',
    },
    {
      title: 'selecting multiple cards',
      desc: 'shift+drag on empty canvas draws a selection rectangle — any card it touches gets selected. shift+click a card to add or remove it from the selection.',
    },
    {
      title: 'batch actions on a selection',
      desc: 'with multiple cards selected, a pop-up lets you align them into a grid, clear space by pushing nearby cards out of the way, recolor the whole selection, or delete it — each shows an undo toast.',
    },
    {
      title: 'drawing cards',
      desc: 'the pencil icon on a card opens the drawing editor and converts it to a drawing card once you save. pressure from a stylus controls line thickness; the eraser is a fixed-size round brush. drawings are the one exception to autosave — closing without hitting save discards the sketch, and undo/redo inside the editor is separate from the board\'s.',
    },
    {
      title: 'legend cards',
      desc: 'the key icon on a card turns it into a legend card in place, seeded with its color. legend cards are independent — a board can have several, and each defines its own color-to-label keys.',
    },
    {
      title: 'deleting a sticky note',
      desc: 'select a note and press delete, or clear its text and press backspace once more. press ctrl+z (cmd+z) to undo it.',
    },
    {
      title: 'undo & redo',
      desc: 'ctrl+z (cmd+z) undoes the last action — moving, editing, recoloring, or deleting a card. ctrl+shift+z redoes it. undo history is kept per whiteboard.',
    },
    {
      title: 'cross-device sync',
      desc: 'set up a server url and token in the sync panel (bottom of the sidebar) to sync a board across your devices. it runs on reconnect or "sync now", merging card-by-card by whichever side edited more recently. not real-time collaboration.',
    },
    {
      title: 'auto save, export & import',
      desc: 'the session saves as you work. use export as to download a session file or a markdown list. importing a session file always creates a new whiteboard rather than replacing the current one.',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px] p-4 select-none font-sans"
      onClick={onClose}
    >
      <div
        style={{
          width: '460px',
          maxWidth: '100%',
          backgroundColor: '#ffffff',
          border: '1px solid #dddddd',
          borderRadius: '10px',
        }}
        className="flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#eeeeee]">
          <span className="text-[15px] font-medium text-[#161616]">
            help & gestures
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full text-[#777777] hover:text-[#161616] hover:bg-[#f2f2f2] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 max-h-[75vh] overflow-y-auto flex flex-col gap-3">
          {items.map((item, i) => (
            <div key={i} className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-[#222222]">
                {item.title}
              </span>
              <p className="text-sm font-normal text-[#555555] leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#eeeeee] flex justify-end bg-[#fafafa]">
          <button
            type="button"
            onClick={onClose}
            style={{
              height: '32px',
              borderRadius: '15px',
              backgroundColor: '#636363',
            }}
            className="px-4 text-sm font-normal text-white hover:bg-[#525252] transition-colors"
          >
            close
          </button>
        </div>
      </div>
    </div>
  );
};
