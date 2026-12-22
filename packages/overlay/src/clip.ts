import type { Box } from './badges.js';

interface Info {
  /** The ancestor's visible (padding-box, scrollbar-excluded) area, when it clips its contents. */
  clip: Box | null;
  position: string;
  /**
   * Makes this element the containing block for `fixed` (and `absolute`) descendants even though it
   * is not positioned: a transform, perspective or filter, `will-change` of those, layout/paint
   * containment, or a size container.
   */
  boxForming: boolean;
  /** `opacity: 0` on this element: it and everything inside is invisible. */
  transparent: boolean;
}

const NONE = new Set(['', 'none', 'normal', 'auto']);
function formsContainingBlock(style: CSSStyleDeclaration): boolean {
  const set = (value: string | undefined) => !NONE.has((value ?? '').trim());
  return (
    set(style.transform) ||
    set(style.perspective) ||
    set(style.filter) ||
    set(style.getPropertyValue('backdrop-filter')) ||
    set(style.getPropertyValue('translate')) ||
    set(style.getPropertyValue('rotate')) ||
    set(style.getPropertyValue('scale')) ||
    /\b(transform|perspective|filter)\b/.test(style.getPropertyValue('will-change')) ||
    /\b(layout|paint|strict|content)\b/.test(style.getPropertyValue('contain')) ||
    /\b(size|inline-size)\b/.test(style.getPropertyValue('container-type'))
  );
}

export function intersect(a: Box, b: Box): Box | null {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.left + a.width, b.left + b.width);
  const bottom = Math.min(a.top + a.height, b.top + b.height);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

/**
 * Where something can ever be seen, in viewport coordinates: the whole scrollable page, and the
 * window. `null` when the document has no layout (jsdom, detached documents): nothing to limit to.
 */
export function viewLimits(win: Window = window): { page: Box | null; viewport: Box | null } {
  const root = win.document.documentElement;
  const page: Box | null =
    root.scrollWidth > 0 && root.scrollHeight > 0
      ? {
          left: 0 - win.scrollX, // (not -scrollX: that is -0 when unscrolled)
          top: 0 - win.scrollY,
          width: Math.max(root.scrollWidth, win.innerWidth),
          height: Math.max(root.scrollHeight, win.innerHeight),
        }
      : null;
  const viewport: Box | null = win.innerWidth > 0 && win.innerHeight > 0 ? { left: 0, top: 0, width: win.innerWidth, height: win.innerHeight } : null;
  return { page, viewport };
}

/**
 * The part of each element that is actually on screen: its box intersected with every ancestor
 * that clips it (scroll containers and `overflow: hidden`). `null` when none of it is visible, so
 * the overlay doesn't put a number over unrelated content for an item scrolled out of a list.
 *
 * Containing-block rules are respected: a `fixed` element is clipped only by an ancestor that is
 * its containing block (a transformed or filtered one) and beyond, and an `absolute` one only by
 * its containing block (positioned, or transformed/filtered) and beyond. Ancestor styles/boxes are read once per
 * call, since many elements share the same ancestors.
 *
 * Finally the box is limited to where it can ever be seen: the page (scrollable area) for ordinary
 * elements, the window for `fixed` ones. Content below the fold is kept (scrolling reveals it, and
 * the number layer scrolls with the page), but an off-canvas drawer at `left: -500px`, or something
 * past the end of the page, can never be on screen and gets no number.
 */
export function visibleBoxes(elements: Element[], win: Window = window): (Box | null)[] {
  const cache = new Map<Element, Info>();
  const info = (el: Element): Info => {
    let cached = cache.get(el);
    if (cached) return cached;
    const style = win.getComputedStyle(el);
    // overflow does not apply to non-replaced inline boxes; their client size is 0 and would hide everything.
    const inline = style.display === 'inline' || style.display === 'contents';
    // `contain: paint` (also implied by `content`/`strict`) clips to the padding box like overflow does.
    const paintContained = /\b(paint|strict|content)\b/.test(style.getPropertyValue('contain'));
    const clips = !inline && (style.overflowX !== 'visible' || style.overflowY !== 'visible' || paintContained);
    let clip: Box | null = null;
    if (clips) {
      const r = el.getBoundingClientRect();
      clip = { left: r.left + el.clientLeft, top: r.top + el.clientTop, width: el.clientWidth, height: el.clientHeight };
    }
    cached = { clip, position: style.position, boxForming: formsContainingBlock(style), transparent: parseFloat(style.opacity) === 0 };
    cache.set(el, cached);
    return cached;
  };

  const doc = win.document;
  const { page, viewport } = viewLimits(win);

  return elements.map((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    // Takes up room but is not painted (`hidden`, or `collapse` outside a table): nothing to point at.
    if (win.getComputedStyle(el).visibility !== 'visible') return null;
    // Fully transparent (itself or any ancestor, in flow or not): not painted either.
    for (let p: Element | null = el; p; p = p.parentElement) if (info(p).transparent) return null;
    let box: Box = { left: r.left, top: r.top, width: r.width, height: r.height };

    // An out-of-flow element is not clipped by the ancestors between it and its containing block.
    // `escaping` is on while we are still above no containing block; which ancestors count depends on
    // the kind: positioned, transformed... for `absolute`, only transformed... for `fixed` (else the viewport).
    let kind: 'absolute' | 'fixed' | null = null;
    const startKind = info(el).position;
    if (startKind === 'fixed' || startKind === 'absolute') kind = startKind;
    let escaping = kind !== null;
    const isContainingBlock = (pi: Info) => (kind === 'fixed' ? pi.boxForming : pi.position !== 'static' || pi.boxForming);

    // The body's overflow usually propagates to the viewport, so it is not treated as a clip.
    for (let p = el.parentElement; p && p !== doc.body && p !== doc.documentElement; p = p.parentElement) {
      const pi = info(p);
      if (escaping) {
        if (!isContainingBlock(pi)) continue;
        escaping = false;
      }
      if (pi.clip) {
        const next = intersect(box, pi.clip);
        if (!next) return null;
        box = next;
      }
      // This ancestor may itself be out of flow: its containing block decides what clips *it*, and so us.
      if (pi.position === 'fixed' || pi.position === 'absolute') {
        kind = pi.position;
        escaping = true;
      }
    }

    // Still `fixed` with no transformed ancestor: its containing block is the window.
    const limit = kind === 'fixed' && escaping ? viewport : page;
    if (limit) {
      const next = intersect(box, limit);
      if (!next) return null;
      box = next;
    }
    return box;
  });
}

/**
 * Which elements are pinned to the viewport: `position: fixed` or `sticky`, or inside such an
 * element. They don't scroll with the document, so their numbers belong in a viewport-fixed layer;
 * in a document-anchored one they would slide off while scrolling.
 */
export function pinnedFlags(elements: Element[], win: Window = window): boolean[] {
  const memo = new Map<Element, boolean>();
  // A transformed, filtered or contained ancestor becomes the containing block of its `fixed`
  // descendants: they then scroll with that ancestor, like any other absolutely placed element.
  const boundMemo = new Map<Element, boolean>();
  const documentBound = (el: Element | null): boolean => {
    if (!el || el === win.document.documentElement) return false;
    const known = boundMemo.get(el);
    if (known !== undefined) return known;
    const cs = win.getComputedStyle(el);
    const none = (v: string) => !v || v === 'none';
    const establishes =
      !none(cs.transform) ||
      !none(cs.perspective) ||
      !none(cs.filter) ||
      !none(cs.getPropertyValue('backdrop-filter')) ||
      /transform|perspective|filter/.test(cs.willChange) ||
      /layout|paint|strict|content/.test(cs.contain);
    const result = establishes || documentBound(el.parentElement);
    boundMemo.set(el, result);
    return result;
  };
  const pinned = (el: Element | null): boolean => {
    if (!el || el === win.document.documentElement) return false;
    const known = memo.get(el);
    if (known !== undefined) return known;
    const position = win.getComputedStyle(el).position;
    const result = (position === 'fixed' && !documentBound(el.parentElement)) || position === 'sticky' || pinned(el.parentElement);
    memo.set(el, result);
    return result;
  };
  return elements.map((el) => pinned(el));
}

/**
 * Which elements are fully covered by something else (a modal backdrop, a dropdown, a sticky bar
 * sliding over them), so the overlay doesn't draw a number for something you can't see. Asks the browser what is topmost there, ignoring the overlay's own elements.
 * Related elements (the element itself, a descendant, or an ancestor) don't count as covering.
 * Only the part of the box inside the viewport is probed, so an element straddling the screen edge
 * is still checked; one entirely off-screen counts as uncovered. The centre is probed first (one
 * lookup settles the common, uncovered case); only if it is covered are more points tried, so an
 * element peeking out from behind a modal's edge still counts as visible.
 *
 * Probes alone can step over a sliver that is narrower than their spacing, so once every probe is
 * covered the covering elements' rectangles must also add up to the whole visible box. Their rects are
 * trusted only when each contains the probe it was found at (a backdrop drawn by a pseudo-element can
 * lie outside its element's rect); otherwise the probes are all there is to go on.
 */
export function occludedFlags(elements: Element[], boxes: (Box | null)[], ignoreSelector: string, win: Window = window): boolean[] {
  const doc = win.document;
  if (typeof doc.elementsFromPoint !== 'function') return elements.map(() => false);
  const width = win.innerWidth;
  const height = win.innerHeight;

  return elements.map((el, i) => {
    const box = boxes[i];
    if (!box) return false;
    const x0 = Math.max(box.left, 0);
    const y0 = Math.max(box.top, 0);
    const x1 = Math.min(box.left + box.width, width);
    const y1 = Math.min(box.top + box.height, height);
    if (x1 <= x0 || y1 <= y0) return false;
    /** The element on top at a point if it covers `el`, else null. */
    const coverAt = (x: number, y: number): Element | null => {
      // A fully transparent element can be hit-tested but covers nothing you can see.
      const invisible = (candidate: Element) => {
        for (let p: Element | null = candidate; p; p = p.parentElement) if (parseFloat(win.getComputedStyle(p).opacity) === 0) return true;
        return false;
      };
      const top = doc.elementsFromPoint(x, y).find((candidate) => !candidate.closest(ignoreSelector) && !invisible(candidate));
      return top && top !== el && !el.contains(top) && !top.contains(el) ? top : null;
    };
    const w = x1 - x0;
    const h = y1 - y0;
    const found = new Map<Element, [number, number]>(); // each cover with the first probe it was seen at
    const probe = (x: number, y: number) => {
      const cover = coverAt(x, y);
      if (cover && !found.has(cover)) found.set(cover, [x, y]);
      return !!cover;
    };
    // centre first, then a 3x3 grid (inset from the edges, which often belong to a border or shadow)
    if (!probe(x0 + w / 2, y0 + h / 2)) return false;
    for (const fy of PROBES) {
      for (const fx of PROBES) {
        if (fx === 0.5 && fy === 0.5) continue;
        if (!probe(x0 + w * fx, y0 + h * fy)) return false;
      }
    }
    // Every probe is covered; make sure nothing visible slips between them.
    const rects: Box[] = [];
    for (const [cover, [px, py]] of found) {
      const r = cover.getBoundingClientRect();
      if (px < r.left || px > r.right || py < r.top || py > r.bottom) return true; // rect is not a faithful proxy
      rects.push({ left: r.left, top: r.top, width: r.width, height: r.height });
    }
    return unionCovers(rects, { left: x0, top: y0, width: w, height: h });
  });
}

const PROBES = [0.1, 0.5, 0.9];

/** Whether `rects` together leave no part of `area` uncovered (exact, by splitting it along every rect edge). */
function unionCovers(rects: Box[], area: Box): boolean {
  const edges = (lo: number, hi: number, cuts: number[]) =>
    [...new Set([lo, hi, ...cuts.filter((v) => v > lo && v < hi)])].sort((a, b) => a - b);
  const xs = edges(area.left, area.left + area.width, rects.flatMap((r) => [r.left, r.left + r.width]));
  const ys = edges(area.top, area.top + area.height, rects.flatMap((r) => [r.top, r.top + r.height]));
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const cy = (ys[j] + ys[j + 1]) / 2;
      if (!rects.some((r) => cx >= r.left && cx <= r.left + r.width && cy >= r.top && cy <= r.top + r.height)) return false;
    }
  }
  return true;
}
