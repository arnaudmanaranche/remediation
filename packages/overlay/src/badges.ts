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

/**
 * Keeps a badge fully inside `bounds` (the layer's visible extent, in the badge's own coordinates), `edge`
 * px from every side, so one for an element at the far right or bottom is not cut off. Without bounds
 * (no layout, e.g. jsdom) only the left/top sides, which can go negative, are held.
 */
export function clampBadge(pos: Position, width: number, bounds: Box | null, edge: number): Position {
  const maxX = bounds ? Math.max(edge, bounds.left + bounds.width - width - edge) : Infinity;
  const maxY = bounds ? Math.max(edge, bounds.top + bounds.height - BADGE - edge) : Infinity;
  return { x: Math.min(Math.max(pos.x, edge), maxX), y: Math.min(Math.max(pos.y, edge), maxY) };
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
  // Placed badges by band of height BADGE: one that blocks a spot at `y` has a y within BADGE of it, so
  // it is in the band of `y` or a neighbour. Looking only there keeps each check short when many
  // badges are placed.
  const bands = new Map<number, Placed[]>();
  const blocker = (x: number, y: number, w: number) => {
    const band = Math.floor(y / BADGE);
    for (let b = band - 1; b <= band + 1; b++) {
      const hit = bands.get(b)?.find((p) => x < p.x + p.w && p.x < x + w && Math.abs(p.y - y) < BADGE);
      if (hit) return hit;
    }
    return undefined;
  };
  // Where the last badge with the same start, width and reach ended up. Placed badges are never
  // removed, so every spot that one walked past is still blocked for the next: it can resume there
  // (without this, N badges on one corner would each re-walk all the rows before them).
  const resume = new Map<string, Position>();

  return boxes.map((box, i) => {
    if (!box || (box.width === 0 && box.height === 0)) return null;
    const w = widths[i] ?? BADGE;
    const startX = box.left - OVERHANG;
    const rightmost = Math.max(startX, box.left + box.width - w); // keep it along the element's own edge
    const top = box.top - OVERHANG;
    const hint = `${startX}|${top}|${w}|${rightmost}`;
    let { x, y } = resume.get(hint) ?? { x: startX, y: top };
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
    const at = { x, y, w };
    const band = Math.floor(y / BADGE);
    const inBand = bands.get(band);
    if (inBand) inBand.push(at);
    else bands.set(band, [at]);
    resume.set(hint, { x, y });
    return { x, y };
  });
}
