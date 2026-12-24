import React from 'react'
import { Undo2 } from './Icons'

export interface ActionToastState {
  text: string;
}

interface ActionToastProps {
  toast: ActionToastState | null;
  onUndo: () => void;
}

// Floating confirmation for a just-completed batch action (e.g. "7 cards deleted"),
// with its own Undo button alongside the global Ctrl+Z -- both do the same thing.
// Matches the Figma "Notification" component: light card, Undo as its own bordered
// pill button (not a dark toast with a text link).
export const ActionToast: React.FC<ActionToastProps> = ({ toast, onUndo }) => {
  return (
    <div
      className={`absolute bottom-[20px] left-1/2 -translate-x-1/2 z-[100000] transition-all duration-200 ${
        toast ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-2 pointer-events-none'
      }`}
    >
      <div
        style={{ backgroundColor: '#f3f3f3', border: '1px solid #e4e4e4', borderRadius: '10px' }}
        className="flex items-center gap-3 px-4 py-2.5 select-none"
      >
        <span className="text-[15px] text-[#4b4b4b] font-normal whitespace-nowrap">
          {toast?.text ?? ''}
        </span>
        <button
          type="button"
          onClick={onUndo}
          style={{ backgroundColor: '#fbfbfb', border: '1px solid #e4e4e4', borderRadius: '10px' }}
          className="flex items-center gap-1.5 px-3 py-1.5 text-[15px] text-[#4b4b4b] hover:bg-[#eaeaea] transition-colors cursor-pointer whitespace-nowrap"
        >
          Undo
          <Undo2 size={15} strokeWidth={1.5} className="text-[#6a6a6a]" />
        </button>
      </div>
    </div>
  );
};
