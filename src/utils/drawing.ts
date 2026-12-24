import { Stroke } from '../types'
import { pressureToWidth, ERASER_WIDTH } from '../constants'

export interface StrokeSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

// SVG can't vary a single path's stroke-width along its length, so a stroke is drawn
// as a chain of short round-capped segments instead -- each one's width comes from
// the pressure at its endpoints, which is what actually produces the pressure-taper
// look. The eraser ignores pressure and uses one fixed (larger) width throughout,
// the conventional eraser feel.
export function strokeToSegments(stroke: Stroke): StrokeSegment[] {
  const segments: StrokeSegment[] = [];
  for (let i = 0; i < stroke.points.length - 1; i++) {
    const a = stroke.points[i];
    const b = stroke.points[i + 1];
    const width =
      stroke.tool === 'eraser' ? ERASER_WIDTH : pressureToWidth((a.pressure + b.pressure) / 2);
    segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, width });
  }
  return segments;
}
