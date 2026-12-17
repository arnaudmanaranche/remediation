/**
 * Browsers give native elements default styles (`p { margin: 1em }`, `h2` sizes, link blue,
 * button padding, `ul { padding-left: 40px }`…). Those are not author drift, so the scanner
 * must not report them. We read the real defaults from a hidden, stylesheet-free iframe: it
 * has only the user-agent stylesheet, so the page's own resets/themes can't contaminate it.
 */
const OVERLAY_FRAME_ATTR = 'data-remediation-overlay';

export interface UaStyle {
  /** Computed value per property for a pristine element of the tag. */
  values: Record<string, string>;
  /** That pristine element's own font-size in px (for em-based defaults). */
  fontPx: number;
}

const UA_PROPS = [
  'color', 'background-color', 'border-top-color',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin-top', 'margin-bottom', 'row-gap', 'column-gap',
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
  'font-size',
] as const;

export interface UaDefaults {
  /**
   * Defaults for `tag` when its parent's font-size is `parentFontPx`; null if unavailable.
   * `type` is an `<input>`'s type: a checkbox, radio or range has native margins a text input
   * does not, so each type gets its own baseline.
   */
  get(tag: string, parentFontPx: number, type?: string): UaStyle | null;
  dispose(): void;
}

export function createUaDefaults(doc: Document = document): UaDefaults {
  let frame: HTMLIFrameElement | null = null;
  const cache = new Map<string, UaStyle | null>();

  const ensureFrame = (): HTMLIFrameElement | null => {
    if (frame?.contentDocument?.body) return frame;
    frame?.remove();
    frame = doc.createElement('iframe');
    frame.setAttribute(OVERLAY_FRAME_ATTR, '');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    // Not display:none — hidden frames may not resolve computed styles. Appended to <html>,
    // not <body>, so it doesn't trigger the overlay's own body MutationObserver.
    frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:0;height:0;border:0;visibility:hidden;pointer-events:none';
    doc.documentElement.appendChild(frame);
    return frame.contentDocument?.body ? frame : null;
  };

  return {
    get(tag, parentFontPx, type) {
      const key = `${tag}${type ? `[${type}]` : ''}@${parentFontPx}`;
      if (cache.has(key)) return cache.get(key) ?? null;

      let result: UaStyle | null = null;
      const f = ensureFrame();
      const fdoc = f?.contentDocument;
      const fwin = f?.contentWindow;
      if (f && fdoc?.body && fwin) {
        try {
          fdoc.body.style.fontSize = `${parentFontPx}px`;
          const el = fdoc.createElement(tag);
          // Links only get the UA link colour when they match :link, i.e. have an href.
          if (tag === 'a' || tag === 'area') el.setAttribute('href', '#');
          if (tag === 'input' && type) el.setAttribute('type', type);
          fdoc.body.appendChild(el);
          const style = fwin.getComputedStyle(el);
          const values: Record<string, string> = {};
          for (const prop of UA_PROPS) values[prop] = style.getPropertyValue(prop).trim();
          result = { values, fontPx: parseFloat(values['font-size']) || parentFontPx };
          el.remove();
        } catch {
          result = null;
        }
      }
      cache.set(key, result);
      return result;
    },
    dispose() {
      frame?.remove();
      frame = null;
      cache.clear();
    },
  };
}
