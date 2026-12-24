import React from 'react'
import { X } from './Icons'

/** How persistence is currently behaving. `paused` means nothing is being written. */
export type SaveState =
  | { kind: 'idle' }
  | { kind: 'saved'; at: number }
  | { kind: 'paused'; reason: string; raw: string | null }
  | { kind: 'failed'; reason: 'quota' | 'unavailable'; detail: string };

/** A message about something the user just did. Never auto-dismisses. */
export interface Notice {
  tone: 'info' | 'error';
  text: string;
}

interface StatusBarProps {
  saveState: SaveState;
  notice: Notice | null;
  onDismissNotice: () => void;
  onDownloadRaw: () => void;
  onDiscardStored: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  saveState,
  notice,
  onDismissNotice,
  onDownloadRaw,
  onDiscardStored,
}) => {
  return (
    <div className="flex flex-col gap-1.5 font-sans">
      {notice && (
        <div
          style={{
            borderRadius: '10px',
            border: `1px solid ${notice.tone === 'error' ? '#e3b7b7' : '#dddddd'}`,
            backgroundColor: notice.tone === 'error' ? '#fdf6f6' : '#f9f9f9',
            padding: '8px 10px',
          }}
          className="flex items-start gap-2"
        >
          <span
            style={{
              fontSize: '12px',
              lineHeight: '1.4',
              color: notice.tone === 'error' ? '#8a3a3a' : '#555555',
            }}
            className="flex-1 font-normal"
          >
            {notice.text}
          </span>
          <button
            type="button"
            onClick={onDismissNotice}
            title="dismiss"
            className="shrink-0 text-[#999999] hover:text-[#333333] transition-colors p-0.5"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {saveState.kind === 'paused' && (
        <div
          style={{
            borderRadius: '10px',
            border: '1px solid #e0c08a',
            backgroundColor: '#fdf9f0',
            padding: '8px 10px',
          }}
          className="flex flex-col gap-2"
        >
          <span
            style={{ fontSize: '12px', lineHeight: '1.4', color: '#7a5a1e' }}
            className="font-medium"
          >
            saving is paused
          </span>
          <span
            style={{ fontSize: '12px', lineHeight: '1.4', color: '#7a5a1e' }}
            className="font-normal"
          >
            {saveState.reason} Your previous data is still on disk and has not been
            touched. Nothing will be written until you choose below.
          </span>
          <div className="flex items-center gap-1.5">
            {saveState.raw !== null && (
              <button
                type="button"
                onClick={onDownloadRaw}
                style={{ borderRadius: '8px', border: '1px solid #e0c08a' }}
                className="px-2 py-1 text-[12px] text-[#7a5a1e] hover:bg-[#f7eeda] transition-colors font-normal"
              >
                download it
              </button>
            )}
            <button
              type="button"
              onClick={onDiscardStored}
              style={{ borderRadius: '8px', border: '1px solid #e0c08a' }}
              className="px-2 py-1 text-[12px] text-[#7a5a1e] hover:bg-[#f7eeda] transition-colors font-normal"
            >
              discard &amp; resume saving
            </button>
          </div>
        </div>
      )}

      {saveState.kind === 'failed' && (
        <div
          style={{
            borderRadius: '10px',
            border: '1px solid #e3b7b7',
            backgroundColor: '#fdf6f6',
            padding: '8px 10px',
          }}
          className="flex flex-col gap-1"
        >
          <span
            style={{ fontSize: '12px', lineHeight: '1.4', color: '#8a3a3a' }}
            className="font-medium"
          >
            {saveState.reason === 'quota'
              ? 'out of storage space — not saving'
              : 'storage unavailable — not saving'}
          </span>
          <span
            style={{ fontSize: '12px', lineHeight: '1.4', color: '#8a3a3a' }}
            className="font-normal"
          >
            {saveState.reason === 'quota'
              ? 'Export your session now, then delete some notes to free space.'
              : 'Export your session now so the work is not lost.'}
          </span>
        </div>
      )}
    </div>
  );
};
