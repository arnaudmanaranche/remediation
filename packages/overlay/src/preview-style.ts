/**
 * Putting an element's inline `style` back after a token preview.
 *
 * The preview writes `!important` values into the element's `style` attribute. Restoring the
 * attribute verbatim is right when nothing else touched it, and is what keeps shorthand longhands
 * intact (removing `border-color` would also drop the element's own `border-top-color`). But the
 * app may update the element's inline style *while* the preview is showing (an animation, a
 * drag, a controlled input); restoring a stale snapshot would silently revert that.
 */

/** Longhand property -> `value` or `value !important`, parsed from a `style` attribute's text. */
function parseStyle(text: string | null): Map<string, string> {
  const probe = document.createElement('div');
  if (text) probe.setAttribute('style', text);
  const map = new Map<string, string>();
  for (let i = 0; i < probe.style.length; i++) {
    const name = probe.style[i];
    map.set(name, probe.style.getPropertyValue(name) + (probe.style.getPropertyPriority(name) ? ' !important' : ''));
  }
  return map;
}

/**
 * Restore `element`'s `style` attribute to `original`, plus whatever the app changed since the
 * preview wrote `applied`: any longhand whose value now differs from what the preview left there.
 */
export function restoreStyle(element: HTMLElement, original: string | null, applied: string | null): void {
  const current = element.getAttribute('style');
  const untouched = current === applied;
  const written = untouched ? null : parseStyle(applied);
  const now = untouched ? null : parseStyle(current);

  if (original === null) element.removeAttribute('style');
  else element.setAttribute('style', original);
  if (!written || !now) return;

  for (const name of new Set([...written.keys(), ...now.keys()])) {
    if (written.get(name) === now.get(name)) continue; // the app did not change this one
    const next = now.get(name);
    if (next === undefined) {
      element.style.removeProperty(name);
    } else {
      const important = next.endsWith(' !important');
      element.style.setProperty(name, important ? next.slice(0, -' !important'.length) : next, important ? 'important' : '');
    }
  }
}
