export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Position {
  x: number;
  y: number;
}

/** Badge size in px; also the minimum spacing between two badges. */
export const BADGE = 18;
/** How far the badge hangs outside its element's top-left corner. */
const OVERHANG = 8;
const STEP = BADGE + 2;
const MAX_NUDGES = 24;

/**
 * Where each element's number badge goes: its top-left corner, hanging slightly outside. Nested
 * elements have corners a few px apart, so a badge that would sit on an earlier one is nudged
 * right along the edge until it is clear. A `null` box (not rendered / zero size) gets no badge.
 * Deterministic, so badges don't jump between renders.
 */
export function placeBadges(boxes: (Box | null)[]): (Position | null)[] {
  const placed: Position[] = [];
  return boxes.map((box) => {
    if (!box || (box.width === 0 && box.height === 0)) return null;
    const pos = { x: box.left - OVERHANG, y: box.top - OVERHANG };
    for (let i = 0; i < MAX_NUDGES && placed.some((p) => Math.abs(p.x - pos.x) < BADGE && Math.abs(p.y - pos.y) < BADGE); i++) {
      pos.x += STEP;
    }
    placed.push(pos);
    return pos;
  });
}
