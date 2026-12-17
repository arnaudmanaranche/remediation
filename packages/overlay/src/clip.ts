import type { Box } from './badges.js';

interface Info {
  /** The ancestor's visible (padding-box, scrollbar-excluded) area, when it clips its contents. */
  clip: Box | null;
  position: string;
}

function intersect(a: Box, b: Box): Box | null {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.left + a.width, b.left + b.width);
  const bottom = Math.min(a.top + a.height, b.top + b.height);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

/**
 * The part of each element that is actually on screen: its box intersected with every ancestor
 * that clips it (scroll containers and `overflow: hidden`). `null` when none of it is visible, so
 * the overlay doesn't put a number over unrelated content for an item scrolled out of a list.
 *
 * Containing-block rules are respected: a `fixed` element is not clipped by ancestors, and an
 * `absolute` one only by its containing block and beyond. Ancestor styles/boxes are read once per
 * call, since many elements share the same ancestors.
 */
export function visibleBoxes(elements: Element[], win: Window = window): (Box | null)[] {
  const cache = new Map<Element, Info>();
  const info = (el: Element): Info => {
    let cached = cache.get(el);
    if (cached) return cached;
    const style = win.getComputedStyle(el);
    // overflow does not apply to non-replaced inline boxes; their client size is 0 and would hide everything.
    const inline = style.display === 'inline' || style.display === 'contents';
    const clips = !inline && (style.overflowX !== 'visible' || style.overflowY !== 'visible');
    let clip: Box | null = null;
    if (clips) {
      const r = el.getBoundingClientRect();
      clip = { left: r.left + el.clientLeft, top: r.top + el.clientTop, width: el.clientWidth, height: el.clientHeight };
    }
    cached = { clip, position: style.position };
    cache.set(el, cached);
    return cached;
  };

  const doc = win.document;
  return elements.map((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    let box: Box = { left: r.left, top: r.top, width: r.width, height: r.height };

    const own = info(el);
    if (own.position === 'fixed') return box;
    let escaping = own.position === 'absolute'; // skips ancestors until its containing block

    // The body's overflow usually propagates to the viewport, so it is not treated as a clip.
    for (let p = el.parentElement; p && p !== doc.body && p !== doc.documentElement; p = p.parentElement) {
      const pi = info(p);
      if (escaping) {
        if (pi.position === 'static') continue;
        escaping = false;
      }
      if (pi.clip) {
        const next = intersect(box, pi.clip);
        if (!next) return null;
        box = next;
      }
      if (pi.position === 'fixed') break;
      escaping = pi.position === 'absolute';
    }
    return box;
  });
}
