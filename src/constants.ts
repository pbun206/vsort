import { ColorThemeKey, Card, TextCard } from './types'

export interface ColorDefinition {
  name: string;
  swatchHex: string;   // Exact swatch color in 35x35 Pop-up circles
  noteBgHex: string;    // Exact note fill in Figma
  borderHex: string;    // Border color
  dotHex: string;       // Legend 10x10 dot
}

export const EXACT_COLORS: Record<ColorThemeKey, ColorDefinition> = {
  rose: {
    name: 'pink',
    swatchHex: '#eac0cc',
    noteBgHex: '#faf5f6',
    borderHex: '#d3d3d3',
    dotHex: '#eac0cc',
  },
  orange: {
    name: 'peach',
    swatchHex: '#e4c6b8',
    noteBgHex: '#fdf8f5',
    borderHex: '#d3d3d3',
    dotHex: '#e4c6b8',
  },
  amber: {
    name: 'yellow',
    swatchHex: '#e1cc92',
    noteBgHex: '#fefcee',
    borderHex: '#d3d3d3',
    dotHex: '#e1cc92',
  },
  emerald: {
    name: 'green',
    swatchHex: '#aede93',
    noteBgHex: '#eefbe7',
    borderHex: '#d3d3d3',
    dotHex: '#a5e283',
  },
  sky: {
    name: 'sky',
    swatchHex: '#b2d3e1',
    noteBgHex: '#f3f6fe',
    borderHex: '#d3d3d3',
    dotHex: '#b2d3e1',
  },
  indigo: {
    name: 'periwinkle',
    swatchHex: '#c3cde8',
    noteBgHex: '#f3f5fe',
    borderHex: '#d3d3d3',
    dotHex: '#c3cde8',
  },
  purple: {
    name: 'lavender',
    swatchHex: '#dac4e4',
    noteBgHex: '#fbf3fe',
    borderHex: '#d3d3d3',
    dotHex: '#dac4e4',
  },
  neutral: {
    name: 'neutral',
    swatchHex: '#ebebeb',
    noteBgHex: '#f1f1f1',
    borderHex: '#d3d3d3',
    dotHex: '#d7cdb0',
  },
};

export const COLOR_KEYS_ROW1: ColorThemeKey[] = ['rose', 'orange', 'amber', 'emerald'];
export const COLOR_KEYS_ROW2: ColorThemeKey[] = ['sky', 'indigo', 'purple', 'neutral'];
export const COLOR_KEYS: ColorThemeKey[] = [...COLOR_KEYS_ROW1, ...COLOR_KEYS_ROW2];

// OKLCH Conversion functions
// Converts OKLCH to sRGB hex
export function oklchToHex(l: number, c: number, h: number): string {
  const hRad = (h * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b = c * Math.sin(hRad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  const r = +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const bl = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

  function linearToSrgb(val: number) {
    const clamped = Math.max(0, Math.min(1, val));
    return clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  }

  const r255 = Math.round(linearToSrgb(r) * 255);
  const g255 = Math.round(linearToSrgb(g) * 255);
  const b255 = Math.round(linearToSrgb(bl) * 255);

  return '#' + [r255, g255, b255].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// Convert arbitrary hex color to OKLCH hue (0..360)
export function hexToHue(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length < 6) return 180;
  const bigint = parseInt(clean.slice(0, 6), 16);
  let r = ((bigint >> 16) & 255) / 255;
  let g = ((bigint >> 8) & 255) / 255;
  let b = (bigint & 255) / 255;

  const srgbToLinear = (c: number) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  r = srgbToLinear(r);
  g = srgbToLinear(g);
  b = srgbToLinear(b);

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const b_ = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  let h = Math.atan2(b_, a) * (180 / Math.PI);
  if (h < 0) h += 360;
  return h;
}

// Generates color definition following the exact OKLCH pattern from Figma:
// Swatches & dots: Lightness 0.85, Chroma 0.06
// Notepad background: Lightness 0.975, Chroma 0.015
export function createOklchColorDef(hue: number, name?: string): ColorDefinition {
  const swatchHex = oklchToHex(0.85, 0.06, hue);
  const noteBgHex = oklchToHex(0.975, 0.015, hue);
  return {
    name: name || `color-${Math.round(hue)}`,
    swatchHex,
    noteBgHex,
    borderHex: '#d3d3d3',
    dotHex: swatchHex,
  };
}

// Get color definition for any color key or unspecified color (default factoids are yellow/amber)
export function getColorDef(key?: string): ColorDefinition {
  if (!key) return EXACT_COLORS.amber;
  if (EXACT_COLORS[key as ColorThemeKey]) {
    return EXACT_COLORS[key as ColorThemeKey];
  }

  // Parse hue from key if formatted like "oklch-180" or "#..." or generate from string
  let hue = 180;
  if (key.startsWith('oklch-')) {
    hue = parseFloat(key.replace('oklch-', '')) || 180;
  } else if (key.startsWith('#')) {
    hue = hexToHue(key);
  } else {
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = (hash << 5) - hash + key.charCodeAt(i);
      hash |= 0;
    }
    hue = Math.abs(hash) % 360;
  }

  return createOklchColorDef(hue, key);
}

// Exact dimensions from Figma file:
export const NOTE_SIZE = 125; // 125x125 px
export const SIDEBAR_WIDTH = 300; // 300 px
export const POPUP_WIDTH = 234; // 234 px
export const POPUP_HEIGHT = 100; // 100 px

// Zoom boundaries: allows deep zoom out to 2% and zoom in to 500%
export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 5.0;

// The single source of truth for note type scale. StickyNoteItem renders at this size
// and estimateNoteHeight sizes the card for it; when these two disagree, text either
// clips or floats in an oversized card.
// Short (<= 8 chars, e.g. J-pop): 20px
// Normal (9-28 chars, e.g. City Pop, Shibuya-kei): 15px
// Long (> 28 chars): 14px
export function getNoteFontSize(text: string): number {
  const len = text.length;
  if (len === 0) return 15;
  if (len <= 8) return 20;
  if (len <= 28) return 15;
  return 14;
}

// Calculate or estimate note height based on text content (minimum NOTE_SIZE = 125)
// Extends vertically when text is long so it never overflows or clips
export function estimateNoteHeight(text: string): number {
  if (!text || !text.trim()) return NOTE_SIZE;

  const fontSize = getNoteFontSize(text);
  const linePx = fontSize * 1.25;
  // Usable note width: 125px minus 20px horizontal padding = 105px
  // Average characters per line in Inter: 20px -> ~9, 15px -> ~12, 14px -> ~13
  const maxCharsPerLine = fontSize === 20 ? 9 : fontSize === 15 ? 12 : 13;

  const paragraphs = text.split('\n');
  let totalLines = 0;

  for (const para of paragraphs) {
    if (para.length === 0) {
      totalLines += 1;
      continue;
    }
    const words = para.split(' ');
    let currentLineLen = 0;
    for (const word of words) {
      if (word.length === 0) continue;
      if (currentLineLen === 0) {
        currentLineLen = word.length;
      } else if (currentLineLen + 1 + word.length <= maxCharsPerLine) {
        currentLineLen += 1 + word.length;
      } else {
        totalLines += 1;
        currentLineLen = word.length;
      }
      while (currentLineLen > maxCharsPerLine) {
        totalLines += 1;
        currentLineLen -= maxCharsPerLine;
      }
    }
    if (currentLineLen > 0) {
      totalLines += 1;
    }
  }

  // 10px top + 10px bottom vertical padding = 20px
  const contentHeight = Math.ceil(totalLines * linePx) + 20;
  return Math.max(NOTE_SIZE, contentHeight);
}

// Start empty - no preset text cards
export const INITIAL_TEXT_CARDS: TextCard[] = [];

export const INITIAL_CARDS: Card[] = [];

export const STORAGE_KEY = 'vsort_session_state_1to1';
export const BOARD_REGISTRY_KEY = 'vsort_board_registry';
export const BOARD_STORAGE_PREFIX = 'vsort_board_';

// Drawing cards store stroke points in a fixed coordinate space independent of the
// card's on-canvas display size, so the drawing stays crisp at any zoom level.
// 16:9-ish, matching the Figma "Drawing Editor" canvas (737.9 x 416.6) rather than a
// square -- drawing cards are their own shape, not the sticky-note square.
export const DRAWING_WIDTH = 640;
export const DRAWING_HEIGHT = 360;

// Drawing card footprint on the whiteboard, from the Figma "Drawing Card" component
// (249.4 x 160) -- a wide rectangle, not the NOTE_SIZE square text/legend cards use.
export const DRAWING_CARD_WIDTH = 249;
export const DRAWING_CARD_HEIGHT = 160;

// Single source of truth for a card's on-canvas footprint, since drawing cards are a
// different shape than text/legend cards -- used anywhere layout math (collision,
// marquee selection, align/space, popover positioning) needs a card's size.
export function cardWidth(card: Card): number {
  return card.type === 'drawing' ? DRAWING_CARD_WIDTH : NOTE_SIZE;
}
export function cardHeight(card: Card): number {
  if (card.type === 'text') return estimateNoteHeight(card.text);
  if (card.type === 'drawing') return DRAWING_CARD_HEIGHT;
  return NOTE_SIZE;
}

const PEN_MIN_WIDTH = 2;
const PEN_MAX_WIDTH = 16;
export const ERASER_WIDTH = 28;

// Non-linear on purpose: stays thin longer at light pressure and ramps up more
// aggressively near full pressure, which reads as pencil/fineliner-like rather than a
// marker with a flat width response. Mice report a constant 0.5 while a button is
// held (the Pointer Events spec's fallback for non-pressure-sensitive devices), which
// lands comfortably in the middle of this curve.
export function pressureToWidth(pressure: number): number {
  const p = Math.max(0, Math.min(1, pressure));
  const eased = Math.pow(p, 1.6);
  return PEN_MIN_WIDTH + eased * (PEN_MAX_WIDTH - PEN_MIN_WIDTH);
}
