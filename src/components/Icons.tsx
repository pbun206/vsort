import React from 'react'
import {
  Presentation,
  Download,
  ArrowRightFromLine,
  SquarePen,
  X,
  ChevronDown,
  ChevronUp,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Copy,
  Trash2,
  Grid2x2,
  Expand,
  KeyRound,
  Undo2,
  Pencil,
  RefreshCw,
  Eraser,
  Redo2,
  Save,
} from 'lucide-react'

export {
  Presentation,
  Download,
  ArrowRightFromLine,
  SquarePen,
  X,
  ChevronDown,
  ChevronUp,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Copy,
  Trash2,
  Grid2x2,
  Expand,
  KeyRound,
  Undo2,
  Pencil,
  RefreshCw,
  Eraser,
  Redo2,
  Save,
}

export const PlusIcon: React.FC<{ size?: number; className?: string; stroke?: string }> = ({
  size = 8,
  className = '',
  stroke = 'currentColor',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 8 8"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M4 0.5V7.5M0.5 4H7.5"
      stroke={stroke}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
