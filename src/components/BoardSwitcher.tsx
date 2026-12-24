import React, { useState, useRef, useEffect } from 'react'
import { BoardSummary } from '../types'
import { ChevronDown, ChevronUp, Search, PlusIcon } from './Icons'

interface BoardSwitcherProps {
  boards: BoardSummary[];
  activeBoardId: string;
  onSwitch: (id: string) => void;
  onCreate: () => void;
}

// A long name during search front-truncates with a "..." prefix instead of the usual
// end-ellipsis -- confirmed directly from Figma: a search result row for a long name
// reads "... of the Silent Witch", not "Chapter 12: In Search of the Silent..." --
// keeping the tail (and so the match, usually) visible instead of it being the first
// thing cut off. Scoped to the searching state specifically (CSS `truncate` still
// end-ellipsizes the plain unfiltered list).
const SEARCH_MAX_CHARS = 26;

// Bolds the substring of `name` that matched `query` -- confirmed from Figma's own
// characterStyleOverrides on a search-result row ("... of the Silent Witch" searched
// as "Silent Witch" has that span at fontWeight 700, the rest at 400).
function highlightMatch(name: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return name;
  const display =
    name.length > SEARCH_MAX_CHARS ? `...${name.slice(name.length - (SEARCH_MAX_CHARS - 3))}` : name;
  const start = display.toLowerCase().indexOf(trimmed.toLowerCase());
  if (start === -1) return display;
  const end = start + trimmed.length;
  return (
    <>
      {display.slice(0, start)}
      <span style={{ fontWeight: 700 }}>{display.slice(start, end)}</span>
      {display.slice(end)}
    </>
  );
}

function timeAgo(at: number): string {
  const seconds = Math.round((Date.now() - at) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  return `${months}mo ago`;
}

// Matches the Figma "Board Name Dropdown" component: "Make New Whiteboard" row
// first, then search, then the board list -- each row 223x26 with a bottom
// divider (last row has none). 225px panel, #cfcfcf border. Rows show only a
// name and a timestamp -- no rename/duplicate/delete icons exist in spec. The
// trigger (Board Name Title) grows a bordered box and shrinks to 13px text
// while open, per the "Opened" variant, and its chevron swaps icon (not a
// rotate) between down/up.
export const BoardSwitcher: React.FC<BoardSwitcherProps> = ({
  boards,
  activeBoardId,
  onSwitch,
  onCreate,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  const activeBoard = boards.find((b) => b.id === activeBoardId);

  useEffect(() => {
    if (!isOpen) return;
    const onClickAway = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickAway);
    return () => document.removeEventListener('mousedown', onClickAway);
  }, [isOpen]);

  const filtered = boards
    .filter((b) => b.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.lastEditedAt - a.lastEditedAt);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        style={{
          width: '225px',
          height: isOpen ? '26px' : '24px',
          backgroundColor: isOpen ? '#fbfbfb' : 'transparent',
          border: isOpen ? '1px solid #cfcfcf' : '1px solid transparent',
          borderRadius: 0,
          padding: '0 5px',
          gap: '10px',
        }}
        className="flex items-center justify-center cursor-pointer shrink-0"
      >
        <span
          style={{ fontSize: isOpen ? '13px' : '15px', color: '#4b4b4b', fontWeight: isOpen ? 400 : 500 }}
          className="leading-none truncate"
        >
          {activeBoard?.name ?? 'Untitled'}
        </span>
        {isOpen ? (
          <ChevronUp size={14} className="shrink-0 text-[#4b4b4b]" />
        ) : (
          <ChevronDown size={14} className="shrink-0 text-[#4b4b4b]" />
        )}
      </button>

      <div
        className={`absolute left-0 top-full w-[225px] z-50 flex flex-col overflow-hidden origin-top transition-all duration-150 ${
          isOpen ? 'opacity-100 scale-100 pointer-events-auto' : 'opacity-0 scale-95 pointer-events-none'
        }`}
        style={{ backgroundColor: '#fbfbfb', border: '1px solid #cfcfcf' }}
      >
        <button
          type="button"
          onClick={() => {
            onCreate();
            setIsOpen(false);
          }}
          className="flex items-center justify-center gap-[10px] px-[10px] h-[26px] text-[13px] text-[#4b4b4b] hover:bg-[#f2f2f2] transition-colors border-b border-[#bababa]"
        >
          Make New Whiteboard
          <PlusIcon size={9} stroke="#6a6a6a" />
        </button>

        <div className="flex items-center gap-[10px] px-[10px] h-[26px] border-b border-[#bababa]">
          <Search size={15} className="text-[#6a6a6a] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="search..."
            className="flex-1 bg-transparent outline-none border-none text-[12px] text-[#4b4b4b] placeholder-[#a6a6a6] min-w-0"
          />
        </div>

        <div className="max-h-[260px] overflow-y-auto">
          {filtered.map((board, i) => (
            <button
              key={board.id}
              type="button"
              onClick={() => {
                onSwitch(board.id);
                setIsOpen(false);
              }}
              className={`flex items-center gap-[10px] px-[10px] h-[26px] text-[12px] hover:bg-[#f2f2f2] transition-colors text-left ${
                i < filtered.length - 1 ? 'border-b border-[#bababa]' : ''
              }`}
            >
              <span className="truncate text-[#4b4b4b] shrink-0">{highlightMatch(board.name, query)}</span>
              <span className="flex-1 text-[#838383] text-right">{timeAgo(board.lastEditedAt)}</span>
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-2 py-3 text-[12px] text-[#a6a6a6]">no whiteboards found</div>
          )}
        </div>
      </div>
    </div>
  );
};
