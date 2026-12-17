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
 * Rendered width of a badge for a label: the 18px minimum, grown by its 5px side padding and about
 * 7.3px per digit (measured in Chrome at 11px / 600 / tabular numbers: 18, 24.6 and 31.9px for one,
 * two and three digits).
 */
export function badgeWidth(label: string): number {
  return Math.max(BADGE, Math.ceil(10 + 7.3 * label.length));
}

interface Placed extends Position {
  w: number;
}

/**
 * Where each element's number badge goes: its top-left corner, hanging slightly outside. Nested
 * elements have corners a few px apart, so a badge that would sit on an earlier one slides right
 * along the element's top edge, past whatever is in the way. If it runs out of element, it wraps
 * to the next row and carries on. It never gives up, so no two badges overlap however many
 * elements share a corner. `widths` are the badges' rendered widths (see `badgeWidth`; default
 * 18px each). A `null` box (not rendered / zero size) gets no badge. Deterministic, so badges
 * don't jump between renders.
 */
export function placeBadges(boxes: (Box | null)[], widths: number[] = []): (Position | null)[] {
  const placed: Placed[] = [];
  const blocker = (x: number, y: number, w: number) =>
    placed.find((p) => x < p.x + p.w && p.x < x + w && Math.abs(p.y - y) < BADGE);

  return boxes.map((box, i) => {
    if (!box || (box.width === 0 && box.height === 0)) return null;
    const w = widths[i] ?? BADGE;
    const startX = box.left - OVERHANG;
    const rightmost = Math.max(startX, box.left + box.width - w); // keep it along the element's own edge
    let x = startX;
    let y = box.top - OVERHANG;
    // Each pass either moves right past a blocker (bounded by `rightmost`) or drops to a new row,
    // and rows are finite because only finitely many badges are placed: so this terminates.
    for (let blocking = blocker(x, y, w); blocking; blocking = blocker(x, y, w)) {
      const next = blocking.x + blocking.w + GAP;
      if (next <= rightmost) {
        x = next;
      } else {
        x = startX;
        y += ROW;
      }
    }
    placed.push({ x, y, w });
    return { x, y };
  });
}
