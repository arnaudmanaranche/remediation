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
/** Gap kept between two badges, and the row height when a badge wraps below another. */
const GAP = 2;
const ROW = BADGE + GAP;

/**
 * Where each element's number badge goes: its top-left corner, hanging slightly outside. Nested
 * elements have corners a few px apart, so a badge that would sit on an earlier one slides right
 * along the element's top edge, past whatever is in the way. If it runs out of element, it wraps
 * to the next row and carries on. It never gives up, so no two badges overlap however many
 * elements share a corner. A `null` box (not rendered / zero size) gets no badge. Deterministic,
 * so badges don't jump between renders.
 */
export function placeBadges(boxes: (Box | null)[]): (Position | null)[] {
  const placed: Position[] = [];
  const blocker = (x: number, y: number) =>
    placed.find((p) => Math.abs(p.x - x) < BADGE && Math.abs(p.y - y) < BADGE);

  return boxes.map((box) => {
    if (!box || (box.width === 0 && box.height === 0)) return null;
    const startX = box.left - OVERHANG;
    const rightmost = Math.max(startX, box.left + box.width - BADGE); // keep it along the element's own edge
    let x = startX;
    let y = box.top - OVERHANG;
    // Each pass either moves right past a blocker (bounded by `rightmost`) or drops to a new row,
    // and rows are finite because only finitely many badges are placed: so this terminates.
    for (let blocking = blocker(x, y); blocking; blocking = blocker(x, y)) {
      const next = blocking.x + BADGE + GAP;
      if (next <= rightmost) {
        x = next;
      } else {
        x = startX;
        y += ROW;
      }
    }
    const pos = { x, y };
    placed.push(pos);
    return pos;
  });
}
