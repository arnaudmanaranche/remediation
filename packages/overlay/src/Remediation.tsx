import { createPortal, flushSync } from 'react-dom';
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { badgeWidth, clampBadge, placeBadges, type Box, type Position } from './badges.js';
import { intersect, occludedFlags, pinnedFlags, viewLimits, visibleBoxes } from './clip.js';
import { isProduction } from './env.js';
import { Glyph } from './glyphs.js';
import { restoreStyle } from './preview-style.js';
import { growRadius } from './radius.js';
import { driftSignature, fixPrompt, groupDrifts, OVERLAY_ATTR, placesBeyond, scanDocument, type Drift, type Group, type Issue } from './scan.js';
import { OVERLAY_CSS } from './styles.js';
import { tokensFromConfig, type TokenSet } from './tokens.js';
import { createUaDefaults } from './ua-defaults.js';

export interface RemediationProps {
  /**
   * The design tokens to compare against: either a ready `TokenSet`, or the `tokens`
   * map from `remediation.config.js` (`'#2563eb': 'colors.primary'`).
   */
  tokens: TokenSet | Record<string, string>;
  /** Start with the panel open. */
  defaultOpen?: boolean;
  /**
   * Light/dark appearance. `auto` follows the system (`prefers-color-scheme`); pick `light` or
   * `dark` when your app has its own theme switch.
   */
  appearance?: 'auto' | 'light' | 'dark';
}

const RESCAN_MS = 250;
const COPY_FEEDBACK_MS = 1600;

type CopyState = { index: number; status: 'done' | 'failed' } | null;
/** The finding being pointed at, optionally narrowed to one of its members. */
type Active = { key: string; element?: Element } | null;
/** What is being previewed on the page: all of a finding's fixes, or one issue's; applied to every member. */
type Preview = { group: Group; issue: Issue | null } | null;

function isTokenSet(t: TokenSet | Record<string, string>): t is TokenSet {
  return typeof (t as TokenSet).colors === 'object' && typeof (t as TokenSet).spacing === 'object';
}

const PIN_GROW = 2; // px the outline sits outside the element
const EDGE = 2; // keep numbers this far from every page/viewport edge so they are never cut off
const VIEWPORT_ORIGIN = { left: 0, top: 0 };

// useLayoutEffect warns when it is called during a server render (React 18), where it does nothing.
const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Corner radius of the pin: the element's own, grown by the outline offset so the curves stay concentric. */
function pinRadius(element: Element, corner: 'TopLeft' | 'TopRight' | 'BottomRight' | 'BottomLeft'): string {
  const value = getComputedStyle(element)[`border${corner}Radius` as 'borderTopLeftRadius'];
  return growRadius(value, PIN_GROW);
}

/** A viewport rect expressed in the page layer's coordinates. */
function toLayer(r: Box, origin: { left: number; top: number }): Box {
  return { left: r.left - origin.left, top: r.top - origin.top, width: r.width, height: r.height };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Dev-only drift overlay: numbers the elements whose rendered style isn't a design token and
 * lists the findings (with the nearest token) in a panel. Renders nothing in production.
 */
export function Remediation(props: RemediationProps): ReactElement | null {
  if (isProduction()) return null;
  return <Overlay {...props} />;
}

function Overlay({ tokens: tokenInput, defaultOpen = false, appearance = 'auto' }: RemediationProps): ReactElement {
  const tokens = useMemo(() => (isTokenSet(tokenInput) ? tokenInput : tokensFromConfig(tokenInput)), [tokenInput]);
  const [drifts, setDrifts] = useState<Drift[]>([]);
  const [open, setOpen] = useState(defaultOpen);
  const [showPins, setShowPins] = useState(true);
  const [active, setActive] = useState<Active>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [copy, setCopy] = useState<CopyState>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  // Hover and keyboard focus each ask for a preview; whichever is still active keeps it, so ending
  // one (the pointer leaves) does not cancel the other (focus is still on the row).
  const [hoverPreview, setHoverPreview] = useState<Preview>(null);
  const [focusPreview, setFocusPreview] = useState<Preview>(null);
  const preview = hoverPreview ?? focusPreview;
  // A row that unmounts with the panel never gets its mouseleave/blur: without this, closing the panel
  // (Escape, the close button) while hovering a row would leave the preview applied to the page.
  useEffect(() => {
    if (open) return;
    setHoverPreview(null);
    setFocusPreview(null);
    setActive(null);
  }, [open]);
  const [, setFrame] = useState(0); // bumped on scroll/resize so outlines follow their elements
  const signature = useRef('');
  const rootRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const pinLayerRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false); // the page layer is portalled into <body>: client only
  const pillRef = useRef<HTMLButtonElement>(null);
  const defaultsRef = useRef<ReturnType<typeof createUaDefaults> | undefined>(undefined);
  const panelId = useId();
  const previewing = useRef(false); // a preview is rewriting inline styles: don't rescan the result
  const missedChange = useRef(false); // the app changed while previewing: rescan afterwards
  const afterPreview = useRef<ReturnType<typeof setTimeout> | undefined>(undefined); // that rescan's timer

  const groups = useMemo(() => groupDrifts(drifts), [drifts]);

  useEffect(() => {
    setMounted(true);
    return () => defaultsRef.current?.dispose();
  }, []);

  const rescan = useCallback(() => {
    if (previewing.current) {
      missedChange.current = true;
      return;
    }
    defaultsRef.current ??= createUaDefaults();
    const next = scanDocument(tokens, document, window, defaultsRef.current);
    const sig = driftSignature(next);
    if (sig !== signature.current) {
      signature.current = sig;
      setDrifts(next);
    } else {
      setFrame((n) => n + 1); // same findings, but the page may have moved under them: re-measure the numbers
    }
  }, [tokens]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(rescan, RESCAN_MS);
    };
    rescan();

    const observer = new MutationObserver((records) => {
      if (previewing.current) {
        missedChange.current = true; // includes our own preview writes; harmless, one rescan afterwards
        return;
      }
      // Ignore our own DOM updates, or rescanning would feed itself.
      const ours = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest(`[${OVERLAY_ATTR}]`) != null;
      if (records.every((r) => r.target instanceof Node && ours(r.target))) return;
      schedule();
    });
    // Attributes that commonly switch styles (inline style, class, themes, disclosure state).
    const attributeFilter = ['style', 'class', 'hidden', 'open', 'data-theme', 'data-state', 'data-mode', 'aria-expanded'];
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter });
    // <html> is scanned too (page background, base text colour), but sits outside <body>.
    observer.observe(document.documentElement, { attributes: true, attributeFilter });
    // Stylesheets live in <head>: a <style> added, removed or rewritten (dev servers hot-swap CSS this way).
    // (and which of them applies: a `<link>`'s href, or a sheet's media/disabled state, switching).
    observer.observe(document.head, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['href', 'media', 'disabled'] });
    // A system light/dark switch changes computed colours without touching the DOM.
    const dark = window.matchMedia?.('(prefers-color-scheme: dark)');
    dark?.addEventListener?.('change', schedule);

    let raf = 0;
    const reposition = () => {
      cancelAnimationFrame(raf);
      // Scroll events fire just before animation frames, so this callback still runs before the
      // frame paints. flushSync commits the new positions in that same frame: a plain setState
      // would be rendered after the paint, leaving numbers one frame behind a scrolling box.
      raf = requestAnimationFrame(() => flushSync(() => setFrame((n) => n + 1)));
    };
    window.addEventListener('resize', schedule);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, { passive: true, capture: true });
    // Images, fonts and lazy content change the page's size without any style/class change.
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reposition);
    resize?.observe(document.body);
    resize?.observe(document.documentElement);

    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      observer.disconnect();
      resize?.disconnect();
      dark?.removeEventListener?.('change', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, { capture: true });
    };
  }, [rescan]);

  // Preview: apply the suggested token values to every member of the finding while a row/line is
  // hovered or focused, and restore each element's `style` attribute verbatim when that ends.
  // Snapshotting the whole attribute is deliberate: removing a shorthand such as `border-color`
  // would also drop the element's own longhands.
  useEffect(() => {
    if (!preview) return;
    const fixes = (preview.issue ? [preview.issue] : preview.group.issues).filter((i) => i.nearest);
    const elements = preview.group.drifts.map((d) => d.element as HTMLElement).filter((el) => el.isConnected && el.style);
    if (elements.length === 0 || fixes.length === 0) return;

    const originals = elements.map((el) => [el, el.getAttribute('style')] as const);
    previewing.current = true;
    for (const el of elements) {
      for (const issue of fixes) el.style.setProperty(issue.property, issue.nearest!.value, 'important');
    }
    const applied = elements.map((el) => el.getAttribute('style')); // each member's attribute as the preview left it
    setFrame((n) => n + 1); // layout may have moved: re-measure the outlines

    return () => {
      // each member: its original style, plus anything the app changed in the meantime
      originals.forEach(([el, original], i) => restoreStyle(el, original, applied[i]));
      previewing.current = false;
      setFrame((n) => n + 1);
      if (missedChange.current) {
        missedChange.current = false;
        clearTimeout(afterPreview.current);
        afterPreview.current = setTimeout(rescan, RESCAN_MS);
      }
    };
  }, [preview, rescan]);
  // Declared after the preview effect: on unmount cleanups run in order, so this clears the timer the
  // preview's own cleanup may just have set, and a removed overlay never scans the page again.
  useEffect(() => () => clearTimeout(afterPreview.current), []);

  const copyPrompt = async (group: Group, index: number) => {
    let status: 'done' | 'failed' = 'done';
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable (needs a secure context)');
      await navigator.clipboard.writeText(fixPrompt(group));
    } catch {
      status = 'failed';
    }
    setCopy({ index, status });
    // One feedback timer: copying again restarts the countdown, so an earlier copy's timeout cannot
    // clear the newer confirmation early.
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopy(null), COPY_FEEDBACK_MS);
  };

  const select = (group: Group) => {
    setOpen(true);
    setActive({ key: group.key });
    // The row may not be mounted yet if the panel was closed; wait a frame.
    requestAnimationFrame(() => {
      const index = groups.indexOf(group);
      rootRef.current?.querySelector(`[data-row="${index}"]`)?.scrollIntoView({ block: 'nearest' });
    });
  };

  const toggleMembers = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  // Escape closes the panel wherever focus is (it often is on a host-page control after you click
  // through the page), unless the host already used the key. Focus goes back to the pill only when
  // it was inside the overlay; otherwise it stays on the control you were using.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // the page numbers are portalled out of the root, but they are the overlay too
      const active = document.activeElement;
      const mine = (root: HTMLElement | null) => !!root?.contains(active);
      const inside = mine(rootRef.current) || mine(layerRef.current) || mine(pinLayerRef.current);
      // Focus in another overlay that is open (its panel exists): that one handles its own Escape.
      // A closed sibling has no listener, so for it we still close.
      const owner = active?.closest<HTMLElement>(`[${OVERLAY_ATTR}]`)?.dataset.overlayId;
      if (!inside && owner && document.getElementById(owner)) return;
      setOpen(false);
      if (inside) pillRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  // The page layer's own origin is only known once it has mounted. Re-measure right after that commit,
  // before paint, or the first numbers would be offset by however far the page is scrolled.
  useIsomorphicLayoutEffect(() => {
    if (mounted) setFrame((n) => n + 1);
  }, [mounted]);

  // One entry per flagged element, carrying its finding's number: ten identical list rows read as
  // "3, 3, 3, …" on the page, i.e. one problem.
  const members = groups.flatMap((group, g) => group.drifts.map((drift) => ({ drift, group, n: g + 1 })));
  const origin = layerRef.current?.getBoundingClientRect() ?? VIEWPORT_ORIGIN;
  // Measuring needs a browser (`window`, layout), so it waits for the client mount: the server render
  // and the first client render draw no numbers.
  const measuring = mounted && showPins;
  // Only what is actually on screen: an item scrolled out of a list/overflow box gets no number.
  const elements = members.map((m) => m.drift.element);
  const visible = measuring ? visibleBoxes(elements) : [];
  // Fixed/sticky elements don't scroll with the document, so theirs go in a viewport-fixed layer.
  const pinned = measuring ? pinnedFlags(elements) : [];
  // Something else on top (a modal backdrop, an open menu): don't number what you can't see.
  const covered = measuring ? occludedFlags(elements, visible, `[${OVERLAY_ATTR}]`) : [];
  const limits = measuring ? viewLimits() : { page: null, viewport: null };
  const badgePositions: (Position | null)[] = members.map(() => null);
  const originOf = (i: number) => (pinned[i] ? VIEWPORT_ORIGIN : origin);
  // A sticky/fixed element that is not in the window (a footer further down the page, a bar scrolled
  // away) has nothing on screen to point at; its number would only pile up at the window's edge.
  const inWindow = (i: number) => !pinned[i] || !limits.viewport || (visible[i] !== null && intersect(visible[i]!, limits.viewport) !== null);
  // Both layers are placed in one pass, in window coordinates, so a number for an element near a sticky
  // bar cannot land on the bar's own number (the layers are otherwise separate and would not see each other).
  const placed = placeBadges(
    members.map((_, i) => (elements[i].isConnected && visible[i] && !covered[i] && inWindow(i) ? visible[i]! : null)),
    members.map((m) => badgeWidth(String(m.n)))
  );
  members.forEach((m, i) => {
    const p = placed[i];
    if (!p) return;
    // Back into the layer's own coordinates, and kept inside what that layer can show: the page for the
    // document layer, the window for the viewport layer.
    const o = originOf(i);
    const limit = pinned[i] ? limits.viewport : limits.page;
    const bounds = limit && toLayer(limit, o);
    badgePositions[i] = clampBadge({ x: p.x - o.left, y: p.y - o.top }, badgeWidth(String(m.n)), bounds, EDGE);
  });
  // A finding on many elements shows its number once; the other members are quiet dots.
  // The numbered one is the first member that is on screen (else the first with a number at all), so
  // scrolling a long list never leaves the visible members as dots while the number sits off-screen.
  const onScreen = (i: number) => !limits.viewport || (visible[i] !== null && intersect(visible[i]!, limits.viewport) !== null);
  const numberedAt = new Map<string, number>();
  members.forEach((m, i) => {
    if (!badgePositions[i]) return;
    const current = numberedAt.get(m.group.key);
    if (current === undefined || (!onScreen(current) && onScreen(i))) numberedAt.set(m.group.key, i);
  });
  const repeat = members.map((m, i) => !!badgePositions[i] && numberedAt.get(m.group.key) !== i);
  const status = groups.length === 0 ? 'clean' : 'drift';

  const renderBadge = ({ drift, group, n }: (typeof members)[number], i: number) => {
    const pos = badgePositions[i];
    if (!pos) return null;
    // Active when its finding is (all members light up), or when only this member is targeted.
    const isActive = active?.key === group.key && (!active.element || active.element === drift.element);
    const r = toLayer(visible[i]!, originOf(i));
    const natural = drift.element.getBoundingClientRect();
    // Where a scroll box cuts the element off, the outline's rounded corners would be wrong.
    const clipped = Math.abs(r.width - natural.width) > 0.5 || Math.abs(r.height - natural.height) > 0.5;
    return (
      <Fragment key={i}>
        {isActive && (
          <div
            className="rem-pin"
            style={{
              ...(pinned[i] ? { position: 'fixed' as const } : null),
              left: r.left - PIN_GROW,
              top: r.top - PIN_GROW,
              width: r.width + PIN_GROW * 2,
              height: r.height + PIN_GROW * 2,
              borderTopLeftRadius: clipped ? 0 : pinRadius(drift.element, 'TopLeft'),
              borderTopRightRadius: clipped ? 0 : pinRadius(drift.element, 'TopRight'),
              borderBottomRightRadius: clipped ? 0 : pinRadius(drift.element, 'BottomRight'),
              borderBottomLeftRadius: clipped ? 0 : pinRadius(drift.element, 'BottomLeft'),
            }}
          />
        )}
        {repeat[i] ? (
          // A quiet dot is a mouse-only duplicate of the numbered member: decorative and not focusable,
          // so a screen reader (and focus) meets one control per finding, not one per element.
          <span
            className="rem-badge"
            aria-hidden="true"
            data-active={isActive}
            data-repeat
            style={{ ...(pinned[i] ? { position: 'fixed' as const } : null), left: pos.x, top: pos.y }}
            onMouseEnter={() => setActive({ key: group.key })}
            onMouseLeave={() => setActive(focusPreview ? { key: focusPreview.group.key } : null)}
            onClick={() => select(group)}
          >
            {n}
          </span>
        ) : (
          <button
            type="button"
            className="rem-badge"
            data-active={isActive}
            data-repeat={false}
            tabIndex={-1} // keyboard users go through the panel instead of 10+ extra tab stops
            style={{ ...(pinned[i] ? { position: 'fixed' as const } : null), left: pos.x, top: pos.y }}
            aria-label={`Finding ${n}: ${drift.component ?? drift.label}. Show details`}
            onMouseEnter={() => setActive({ key: group.key })}
            onMouseLeave={() => setActive(focusPreview ? { key: focusPreview.group.key } : null)} // a focused row stays highlighted
            onClick={() => select(group)}
          >
            {n}
          </button>
        )}
      </Fragment>
    );
  };

  return (
    <>
      <div
        ref={rootRef}
        className="rem-root"
        data-appearance={appearance}
        data-overlay-id={panelId} {...{ [OVERLAY_ATTR]: '' }}
      >
        <div className="rem-dock">
          {open && (
            <section id={panelId} className="rem-panel" aria-label="Design-token drift">
              <header className="rem-head">
                <div className="rem-title">
                  <h2>Design-token drift</h2>
                  <p>
                    {groups.length === 0
                      ? 'Nothing off-token on this screen'
                      : preview
                        ? 'Previewing the token on the page'
                        : `${plural(groups.length, 'finding', 'findings')} in ${plural(drifts.length, 'element', 'elements')}`}
                  </p>
                </div>
                <label className="rem-switch">
                  Numbers
                  <input type="checkbox" role="switch" checked={showPins} onChange={(e) => setShowPins(e.target.checked)} />
                </label>
                <button type="button" className="rem-iconbtn" aria-label="Close" onClick={() => { setOpen(false); pillRef.current?.focus(); }}>
                  <Glyph name="xmark" size={14} />
                </button>
              </header>

              {groups.length === 0 ? (
                <div className="rem-empty">
                  <Glyph name="tick" size={20} />
                  <b>No drift</b>
                  <p>Everything on screen uses a design token.</p>
                </div>
              ) : (
                <ol className="rem-list">
                  {groups.map((group, i) => (
                    <li
                      key={group.key}
                      className="rem-row"
                      data-row={i}
                      data-active={active?.key === group.key}
                      onMouseEnter={() => { setActive({ key: group.key }); setHoverPreview({ group, issue: null }); }}
                      onMouseLeave={() => { setHoverPreview(null); setActive(focusPreview ? { key: focusPreview.group.key } : null); }}
                      onFocus={() => { setActive({ key: group.key }); setFocusPreview({ group, issue: null }); }}
                      onBlur={(event) => {
                        // Focus moving to another control in the same row is not leaving it.
                        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                        setFocusPreview(null);
                        setActive(hoverPreview ? { key: hoverPreview.group.key } : null);
                      }}
                    >
                      <div className="rem-row-head">
                        <span className="rem-num" aria-hidden="true">{i + 1}</span>
                        <div className="rem-name">
                          <Affected group={group} />
                        </div>
                        <button
                          type="button"
                          className="rem-copy"
                          data-state={copy?.index === i ? copy.status : undefined}
                          onClick={() => void copyPrompt(group, i)}
                        >
                          <Glyph name={copy?.index === i && copy.status === 'done' ? 'tick' : 'copy'} size={13} />
                          {copy?.index === i ? (copy.status === 'done' ? 'Copied' : 'Couldn’t copy') : 'Copy fix prompt'}
                        </button>
                      </div>
                      <ul className="rem-issues">
                        {group.issues.map((issue, j) => (
                          <IssueRow key={j} issue={issue} onPreview={(next) => setHoverPreview({ group, issue: next })} /* leaving a line falls back to the row's own preview */ />
                        ))}
                      </ul>
                      {group.drifts.length > 1 && (
                        <div className="rem-more">
                          <button
                            type="button"
                            className="rem-more-toggle"
                            aria-expanded={expanded.has(group.key)}
                            aria-controls={`${panelId}-members-${i}`}
                            onClick={() => toggleMembers(group.key)}
                          >
                            {expanded.has(group.key) ? 'Hide' : 'Show'} {group.drifts.length} elements
                          </button>
                          {expanded.has(group.key) && (
                            <ul className="rem-members" id={`${panelId}-members-${i}`}>
                              {group.drifts.map((drift, k) => (
                                <li
                                  key={k}
                                  className="rem-member"
                                  tabIndex={0} // reachable without a mouse: focus targets the element like hover does
                                  onMouseEnter={() => setActive({ key: group.key, element: drift.element })}
                                  onMouseLeave={() => setActive({ key: group.key })}
                                  onFocus={(event) => {
                                    event.stopPropagation(); // the row's own handler would widen the target back to the whole finding
                                    setActive({ key: group.key, element: drift.element });
                                    setFocusPreview({ group, issue: null });
                                  }}
                                  onBlur={() => setActive({ key: group.key })}
                                >
                                  <b>{drift.component ?? drift.label}</b>
                                  {drift.component && <span> {drift.label}</span>}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}

          <button
            ref={pillRef}
            type="button"
            className="rem-pill"
            data-status={status}
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={() => setOpen((o) => !o)}
          >
            <i className="rem-dot" aria-hidden="true" />
            <span aria-live="polite">{groups.length === 0 ? 'No drift' : plural(groups.length, 'finding', 'findings')}</span>
          </button>
        </div>
      </div>
      {mounted &&
        createPortal(
          // Two layers, both under the panel. The document layer is absolute in <body>: the browser
          // scrolls it with the page, so numbers cannot lag behind their elements. The viewport
          // layer holds numbers for fixed/sticky elements, which do not scroll with the document.
          // Positions are measured relative to each layer's own origin. The scroll handler only has
          // to correct nested scroll containers.
          <>
            <div ref={layerRef} className="rem-root rem-layer" data-appearance={appearance} data-overlay-id={panelId} {...{ [OVERLAY_ATTR]: '' }}>
              {measuring && members.map((m, i) => (pinned[i] ? null : renderBadge(m, i)))}
            </div>
            <div ref={pinLayerRef} className="rem-root rem-pinlayer" data-appearance={appearance} data-overlay-id={panelId} {...{ [OVERLAY_ATTR]: '' }}>
              {measuring && members.map((m, i) => (pinned[i] ? renderBadge(m, i) : null))}
            </div>
          </>,
          document.body
        )}
      {/* Raw, not a text child: React 18's server renderer HTML-escapes text in <style> (quotes become &quot;), breaking the attribute selectors until hydration. It is a constant, not user input. */}
      <style dangerouslySetInnerHTML={{ __html: OVERLAY_CSS }} />
    </>
  );
}

/**
 * Who a finding affects. One element: `Card p`. Several: the elements when there are few kinds
 * (`a ×6 in Dashboard`), else the components (`Kpi ×8, Field ×7 +2 more`), then the total.
 */
function Affected({ group }: { group: Group }): ReactElement {
  if (group.drifts.length === 1) {
    const [drift] = group.drifts;
    return (
      <>
        {drift.component && <b>{drift.component} </b>}
        <span>{drift.label}</span>
      </>
    );
  }
  const byElement = group.labels.length <= 2;
  const list = byElement ? group.labels : group.affected;
  const shown = list.slice(0, 2);
  const more = placesBeyond(list, shown.length); // places, not names: a hidden name can stand for many
  const components = [...new Set(group.drifts.map((d) => d.component).filter((c): c is string => !!c))];
  return (
    <>
      {shown.map((a, k) => (
        <Fragment key={a.name}>
          {k > 0 && ', '}
          <b>{a.name}</b>
          {a.count > 1 && ` ×${a.count}`}
        </Fragment>
      ))}
      {more > 0 && <span> +{more} more</span>}
      {byElement && components.length > 0 && (
        <span>
          {' '}in {components.slice(0, 2).join(', ')}
          {components.length > 2 && ` +${components.length - 2} more`}
        </span>
      )}
      <span> · {group.drifts.length} elements</span>
    </>
  );
}

function isColor(value: string): boolean {
  return /^#|^rgb/i.test(value);
}

export function IssueRow({ issue, onPreview }: { issue: Issue; onPreview: (issue: Issue | null) => void }): ReactElement {
  return (
    <li
      className="rem-issue"
      data-previewable={issue.nearest ? '' : undefined}
      title={issue.nearest ? 'Hover to preview this token on the page' : undefined}
      // Only a line with a suggested token can be previewed; hovering the others must not claim a
      // preview or end the row's own.
      onMouseEnter={issue.nearest ? () => onPreview(issue) : undefined}
      onMouseLeave={issue.nearest ? () => onPreview(null) : undefined}
    >
      <span className="rem-prop">{issue.property}</span>
      <span className="rem-vals">
        {isColor(issue.value) && <i className="rem-swatch" style={{ background: issue.value }} />}
        <span className="rem-mono rem-from">{issue.value}</span>
        {issue.nearest && (
          <>
            <span className="rem-arrow"><Glyph name="arrow" size={12} /></span>
            {isColor(issue.nearest.value) && <i className="rem-swatch" style={{ background: issue.nearest.value }} />}
            <span className="rem-mono rem-to">
              {issue.nearest.name} <small>{issue.nearest.value}</small>
            </span>
          </>
        )}
      </span>
    </li>
  );
}
