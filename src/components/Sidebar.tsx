import React, { useState, useRef } from 'react'
import { Download, ArrowRightFromLine, PlusIcon, PanelLeftClose, PanelLeftOpen, Trash2, Copy, Pencil } from './Icons'
import { StatusBar, SaveState, Notice } from './StatusBar'
import { BoardSwitcher } from './BoardSwitcher'
import { BoardSummary } from '../types'
import { UI } from '../theme'
import { ConfirmationDialog } from './ConfirmationDialog'

interface SidebarProps {
  onAddFactoids: (lines: string[]) => void;
  onOpenHelp: () => void;
  onExportJson: () => void;
  onExportMarkdown: () => void;
  onImportJson: (file: File) => void;
  saveState: SaveState;
  notice: Notice | null;
  onDismissNotice: () => void;
  onDownloadRaw: () => void;
  onDiscardStored: () => void;
  boards: BoardSummary[];
  activeBoardId: string;
  onSwitchBoard: (id: string) => void;
  onCreateBoard: () => void;
  onDeleteBoard: (id: string) => void;
  onRenameBoard: (id: string) => void;
  onDuplicateBoard: (id: string) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  onAddFactoids,
  onOpenHelp,
  onExportJson,
  onExportMarkdown,
  onImportJson,
  saveState,
  notice,
  onDismissNotice,
  onDownloadRaw,
  onDiscardStored,
  boards,
  activeBoardId,
  onSwitchBoard,
  onCreateBoard,
  onDeleteBoard,
  onRenameBoard,
  onDuplicateBoard,
  isCollapsed,
  onToggleCollapse,
}) => {
  const [inputText, setInputText] = useState('');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasInput = inputText.trim().length > 0;

  if (isCollapsed) {
    return (
      <aside
        style={{ width: '50px', minWidth: '50px', backgroundColor: UI.bg, border: '1px solid #cfcfcf' }}
        className="h-full flex flex-col items-center pt-[10px] shrink-0 transition-all duration-200"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          title="expand sidebar"
          className="w-[22px] h-[22px] flex items-center justify-center rounded-full hover:bg-[#eaeaea] transition-colors cursor-pointer text-[#161616]"
        >
          <PanelLeftOpen size={16} strokeWidth={1.75} />
        </button>
      </aside>
    );
  }

  const handleAdd = () => {
    if (!hasInput) return;
    const lines = inputText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length > 0) {
      onAddFactoids(lines);
      setInputText('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleAdd();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportJson(file);
      e.target.value = '';
    }
  };

  return (
    <aside
      style={{
        width: '312px',
        minWidth: '312px',
        maxWidth: '312px',
        backgroundColor: UI.bg,
        borderRight: '1px solid #cfcfcf',
      }}
      className="h-full flex flex-col justify-between select-none shrink-0 p-[10px] relative z-30 font-sans"
      onClick={() => setShowExportMenu(false)}
    >
      {/* Top Section */}
      <div className="flex flex-col">
        {/* Frame 5: Header */}
        <div
          className="flex items-center gap-[10px] h-[24px]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Help Button comes BEFORE the board name in spec */}
          <button
            type="button"
            onClick={onOpenHelp}
            style={{
              width: '22px',
              height: '22px',
              borderRadius: '15px',
              backgroundColor: UI.surface,
              border: `1px solid ${UI.border}`,
            }}
            className="flex items-center justify-center cursor-pointer hover:bg-[#eaeaea] transition-colors shrink-0"
            title="help"
          >
            <span
              style={{ fontSize: '14px', color: UI.textDark }}
              className="leading-none select-none"
            >
              ?
            </span>
          </button>

          <BoardSwitcher
            boards={boards}
            activeBoardId={activeBoardId}
            onSwitch={onSwitchBoard}
            onCreate={onCreateBoard}
          />

          <button
            type="button"
            onClick={onToggleCollapse}
            title="collapse sidebar"
            className="ml-auto p-1 text-[#6a6a6a] hover:text-[#141414] cursor-pointer shrink-0"
          >
            <PanelLeftClose size={16} strokeWidth={1.75} />
          </button>
        </div>

        {/* Frame 3: Factoids Textarea (278px x 200px, rounded 10px) */}
        <div
          style={{
            width: '291px',
            height: '200px',
            borderRadius: '10px',
            backgroundColor: UI.surface,
            border: `1px solid ${UI.border}`,
            marginTop: '10px',
            padding: '10px',
            boxSizing: 'border-box',
          }}
          className="flex flex-col"
        >
          <textarea
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="type factoids..."
            style={{ fontSize: '14px', color: UI.textDark, lineHeight: '1.5' }}
            className="w-full h-full bg-transparent resize-none outline-none border-none placeholder-[#6a6a6a] leading-relaxed p-0 m-0"
          />
        </div>

        {/* Frame 6 / AddFactoidButtun: (126px x 40px, rounded 15px) */}
        <button
          type="button"
          onClick={handleAdd}
          disabled={!hasInput}
          style={{
            width: '131px',
            height: '40px',
            borderRadius: '15px',
            backgroundColor: hasInput ? UI.accent : UI.bg,
            border: `1px solid ${UI.border}`,
            marginTop: '10px',
            paddingLeft: '10px',
            paddingRight: '10px',
          }}
          className={`flex items-center justify-center gap-[7px] transition-colors ${
            hasInput ? 'cursor-pointer hover:bg-[#5a5a5a]' : 'cursor-not-allowed'
          }`}
        >
          <PlusIcon size={8} stroke={hasInput ? UI.accentText : UI.textDisabled} />
          <span
            style={{
              fontSize: '15px',
              fontWeight: 400,
              color: hasInput ? UI.accentText : UI.textDisabled,
            }}
            className="leading-none"
          >
            add factoids
          </span>
        </button>
      </div>

      {/* Frame 13: Bottom Section */}
      <div className="flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
        <StatusBar
          saveState={saveState}
          notice={notice}
          onDismissNotice={onDismissNotice}
          onDownloadRaw={onDownloadRaw}
          onDiscardStored={onDiscardStored}
        />

        {/* Hidden File Input for session import */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Delete/Export/Import sit in their own 16px inset on top of the sidebar's
            normal 10px padding (26px total from the edge) -- confirmed via Figma's
            "bottom buttons" GRID layout paddingLeft/paddingRight: 16. */}
        <div style={{ padding: '0 16px' }}>
        <div className="flex items-center gap-[10px] relative">
          {/* Rename / Make a Copy -- not in the Figma spec, added as quick per-board
              actions. Kept the "Whiteboard" suffix so these read the same as Delete
              Whiteboard rather than being ambiguous on their own -- stacked full-width
              since the sidebar isn't wide enough to fit three of these side by side. */}
          <button
            type="button"
            onClick={() => onRenameBoard(activeBoardId)}
            style={{
              width: '182px',
              height: '46px',
              borderRadius: '15px',
              backgroundColor: UI.surface,
              border: `1px solid ${UI.border}`,
            }}
            className="flex items-center justify-center gap-[7px] cursor-pointer hover:bg-[#eaeaea] transition-colors"
          >
            <Pencil size={18} color={UI.text} strokeWidth={1.75} className="shrink-0" />
            <span style={{ fontSize: '15px', color: UI.text, fontWeight: 400 }} className="leading-none">
              Rename Whiteboard
            </span>
          </button>
        </div>

        <div className="flex items-center gap-[10px] relative mt-[10px]">
          <button
            type="button"
            onClick={() => onDuplicateBoard(activeBoardId)}
            style={{
              width: '182px',
              height: '46px',
              borderRadius: '15px',
              backgroundColor: UI.surface,
              border: `1px solid ${UI.border}`,
            }}
            className="flex items-center justify-center gap-[7px] cursor-pointer hover:bg-[#eaeaea] transition-colors"
          >
            <Copy size={18} color={UI.text} strokeWidth={1.75} className="shrink-0" />
            <span style={{ fontSize: '15px', color: UI.text, fontWeight: 400 }} className="leading-none">
              Copy Whiteboard
            </span>
          </button>
        </div>

        <div className="flex items-center gap-[10px] relative mt-[10px]">
          {/* Delete Whiteboard button (182px x 46px, rounded 15px) */}
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            style={{
              width: '182px',
              height: '46px',
              borderRadius: '15px',
              backgroundColor: UI.surface,
              border: `1px solid ${UI.border}`,
            }}
            className="flex items-center justify-center gap-[7px] cursor-pointer hover:bg-[#eaeaea] transition-colors"
          >
            <Trash2 size={18} color={UI.danger} strokeWidth={1.75} className="shrink-0" />
            <span style={{ fontSize: '15px', color: UI.text, fontWeight: 400 }} className="leading-none">
              Delete Whiteboard
            </span>
          </button>
        </div>

        <div className="flex items-center gap-[16px] relative mt-[16px]">
          {/* Frame 26:77: export as button (116px x 46px, rounded 15px) */}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowExportMenu((prev) => !prev);
              }}
              style={{
                width: '116px',
                height: '46px',
                borderRadius: '15px',
                backgroundColor: UI.surface,
                border: `1px solid ${UI.border}`,
              }}
              className="flex items-center justify-center gap-[7px] cursor-pointer hover:bg-[#eaeaea] transition-colors"
            >
              <ArrowRightFromLine size={13} color={UI.text} strokeWidth={2} className="shrink-0" />
              <span
                style={{ fontSize: '15px', color: UI.text, fontWeight: 400 }}
                className="leading-none"
              >
                export as
              </span>
            </button>

            {/* Export Dropdown Popover (opens upward) */}
            {showExportMenu && (
              <div
                className="absolute bottom-full left-0 mb-2 w-44 rounded-[10px] p-1.5 z-50 flex flex-col gap-1 shadow-none"
                style={{ backgroundColor: UI.surface, border: `1px solid ${UI.border}` }}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    onExportJson();
                    setShowExportMenu(false);
                  }}
                  className="w-full text-left px-3 py-1.5 text-[14px] text-[#4b4b4b] hover:bg-[#f2f2f2] rounded-md transition-colors font-normal"
                >
                  session json
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportMarkdown();
                    setShowExportMenu(false);
                  }}
                  className="w-full text-left px-3 py-1.5 text-[14px] text-[#4b4b4b] hover:bg-[#f2f2f2] rounded-md transition-colors font-normal"
                >
                  markdown list
                </button>
              </div>
            )}
          </div>

          {/* import button (104px x 46px, rounded 15px) */}
          <button
            type="button"
            onClick={() => {
              setShowExportMenu(false);
              fileInputRef.current?.click();
            }}
            style={{
              width: '104px',
              height: '46px',
              borderRadius: '15px',
              backgroundColor: UI.surface,
              border: `1px solid ${UI.border}`,
            }}
            className="flex items-center justify-center gap-[7px] cursor-pointer hover:bg-[#eaeaea] transition-colors"
            title="import a session file as a new whiteboard"
          >
            <Download size={13} color={UI.text} strokeWidth={2} className="shrink-0" />
            <span
              style={{ fontSize: '15px', color: UI.text, fontWeight: 400 }}
              className="leading-none"
            >
              import
            </span>
          </button>
        </div>
        </div>
      </div>

      {showDeleteConfirm && (
        <ConfirmationDialog
          message={`Are you sure you want to delete "${boards.find((b) => b.id === activeBoardId)?.name ?? 'this whiteboard'}"? This is permanent and cannot be undone.`}
          buttons={[
            { label: 'Cancel', onClick: () => setShowDeleteConfirm(false) },
            {
              label: 'Delete Whiteboard',
              icon: <Trash2 size={18} color={UI.danger} strokeWidth={1.75} className="shrink-0" />,
              onClick: () => {
                onDeleteBoard(activeBoardId);
                setShowDeleteConfirm(false);
              },
            },
          ]}
        />
      )}
    </aside>
  );
};
