export type ColorThemeKey =
  | 'rose'
  | 'orange'
  | 'amber'
  | 'emerald'
  | 'sky'
  | 'indigo'
  | 'purple'
  | 'neutral'
  | (string & {});

interface CardBase {
  id: string;
  x: number;
  y: number;
  color: ColorThemeKey;
  createdAt: number;
  updatedAt: number;
}

export interface TextCard extends CardBase {
  type: 'text';
  text: string;
}

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
}

export interface Stroke {
  tool: 'pen' | 'eraser';
  color: string;
  points: StrokePoint[];
}

export interface DrawingCard extends CardBase {
  type: 'drawing';
  strokes: Stroke[];
}

export interface LegendKey {
  color: ColorThemeKey;
  label: string;
}

export interface LegendCard extends CardBase {
  type: 'legend';
  keys: LegendKey[];
}

export type Card = TextCard | DrawingCard | LegendCard;

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface SessionData {
  version: number;
  cards: Card[];
  viewport: Viewport;
  savedAt: number;
}

export interface BoardSummary {
  id: string;
  name: string;
  lastEditedAt: number;
}
