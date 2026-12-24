import React from 'react'

interface ConfirmationDialogButton {
  label: string;
  onClick: () => void;
  /** Matches Figma's Button component, which has an icon slot -- populated for the
   * destructive action (e.g. a trash icon on "Delete Whiteboard") and empty for the
   * others. Optional since most callers' buttons don't use one. */
  icon?: React.ReactNode;
}

interface ConfirmationDialogProps {
  message: string;
  /** Rendered left-to-right in the order given. Matches Figma's "Confirmation
   * Dialog" component -- 3 buttons for the drawing-exit case ("Don't save" /
   * "Cancel" / "Save"), 2 for delete-board ("Cancel" / "Delete Whiteboard"). */
  buttons: ConfirmationDialogButton[];
}

// Real styled dialog matching the Figma "Confirmation Dialog" component, replacing
// the native window.confirm() used previously -- which can only express a single
// OK/Cancel choice and can't represent a 3-way "don't save / cancel / save" prompt.
// No backdrop-click-to-dismiss: a destructive/exit confirmation should require an
// explicit button press, not a stray click outside it.
export const ConfirmationDialog: React.FC<ConfirmationDialogProps> = ({ message, buttons }) => {
  return (
    <div className="fixed inset-0 z-[300000] flex items-center justify-center bg-black/40 select-none font-sans">
      <div
        style={{ width: '404px', maxWidth: '90vw', backgroundColor: '#f3f3f3', border: '1px solid #e4e4e4', borderRadius: '10px', padding: '20px' }}
        className="flex flex-col gap-[20px]"
      >
        <span style={{ fontSize: '15px', color: '#2e2e2e', fontWeight: 400, lineHeight: 1.4 }}>
          {message}
        </span>
        <div className="flex items-center justify-end gap-[10px]">
          {buttons.map((button, i) => (
            <button
              key={i}
              type="button"
              onClick={button.onClick}
              style={{ height: '46px', borderRadius: '15px', backgroundColor: '#fbfbfb', border: '1px solid #e4e4e4', padding: '0 18px' }}
              className="flex items-center gap-[7px] text-[15px] text-[#4b4b4b] font-normal hover:bg-[#eaeaea] transition-colors cursor-pointer whitespace-nowrap"
            >
              {button.icon}
              {button.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
