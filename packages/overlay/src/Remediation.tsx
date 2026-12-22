import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { isProduction } from './env.js';
import { driftSignature, fixPrompt, OVERLAY_ATTR, scanDocument, type Drift } from './scan.js';
import { createUaDefaults } from './ua-defaults.js';
import { tokensFromConfig, type TokenSet } from './tokens.js';

export interface RemediationProps {
  /**
   * The design tokens to compare against: either a ready `TokenSet`, or the `tokens`
   * map from `remediation.config.js` (`'#2563eb': 'colors.primary'`).
   */
  tokens: TokenSet | Record<string, string>;
  /** Start with the panel open. */
  defaultOpen?: boolean;
}

const RESCAN_MS = 250;
const Z = 2147483647;
const ACCENT = '#e11d48';

function isTokenSet(t: TokenSet | Record<string, string>): t is TokenSet {
  return typeof (t as TokenSet).colors === 'object' && typeof (t as TokenSet).spacing === 'object';
}

const mono: CSSProperties = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' };

/**
 * Dev-only drift overlay: outlines elements whose rendered style isn't a design token
 * and lists them (with the nearest token) in a panel. Renders nothing in production.
 */
export function Remediation(props: RemediationProps): ReactElement | null {
  if (isProduction()) return null;
  return <Overlay {...props} />;
}

function Overlay({ tokens: tokenInput, defaultOpen = false }: RemediationProps): ReactElement {
  const tokens = useMemo(() => (isTokenSet(tokenInput) ? tokenInput : tokensFromConfig(tokenInput)), [tokenInput]);
  const [drifts, setDrifts] = useState<Drift[]>([]);
  const [open, setOpen] = useState(defaultOpen);
  const [showPins, setShowPins] = useState(true);
  const [hovered, setHovered] = useState<Element | null>(null);
  const [copied, setCopied] = useState<{ index: number; ok: boolean } | null>(null);
  const [, setFrame] = useState(0); // bumped on scroll/resize so outlines follow their elements
  const signature = useRef('');
  const rootRef = useRef<HTMLDivElement>(null);

  const defaultsRef = useRef<ReturnType<typeof createUaDefaults> | undefined>(undefined);
  useEffect(() => () => defaultsRef.current?.dispose(), []);

  const rescan = useCallback(() => {
    defaultsRef.current ??= createUaDefaults();
    const next = scanDocument(tokens, document, window, defaultsRef.current);
    const sig = driftSignature(next);
    if (sig !== signature.current) {
      signature.current = sig;
      setDrifts(next);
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
      // Ignore our own DOM updates, or rescanning would feed itself.
      if (records.every((r) => r.target instanceof Node && rootRef.current?.contains(r.target))) return;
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
      raf = requestAnimationFrame(() => setFrame((n) => n + 1));
    };
    window.addEventListener('resize', schedule);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, { passive: true, capture: true });

    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      observer.disconnect();
      dark?.removeEventListener?.('change', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, { capture: true });
    };
  }, [rescan]);

  const copy = (drift: Drift, index: number) => {
    const show = (ok: boolean) => {
      setCopied({ index, ok });
      setTimeout(() => setCopied((c) => (c?.index === index ? null : c)), 1500);
    };
    // No clipboard (insecure context) or a denied write: say so instead of doing nothing.
    const write = navigator.clipboard?.writeText(fixPrompt(drift));
    if (!write) show(false);
    else write.then(() => show(true), () => show(false));
  };

  const total = drifts.reduce((n, d) => n + d.issues.length, 0);

  return (
    <div ref={rootRef} {...{ [OVERLAY_ATTR]: '' }} style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: Z, ...mono }}>
      {showPins &&
        drifts.map((drift, i) => {
          if (!drift.element.isConnected) return null;
          const r = drift.element.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) return null;
          const active = hovered === drift.element;
          return (
            <div
              key={i}
              style={{
                position: 'fixed', left: r.left, top: r.top, width: r.width, height: r.height,
                outline: `${active ? 3 : 2}px ${active ? 'solid' : 'dashed'} ${ACCENT}`, outlineOffset: 1,
                background: active ? 'rgba(225,29,72,0.12)' : 'transparent', pointerEvents: 'none',
              }}
            >
              <button
                type="button"
                onClick={() => { setOpen(true); setHovered(drift.element); }}
                title={drift.issues.map((x) => `${x.property}: ${x.value}`).join('\n')}
                style={{
                  position: 'absolute', top: -9, left: -9, minWidth: 18, height: 18, borderRadius: 9, padding: '0 5px',
                  background: ACCENT, color: '#fff', border: 0, fontSize: 11, lineHeight: '18px', cursor: 'pointer',
                  pointerEvents: 'auto', ...mono,
                }}
              >
                {i + 1}
              </button>
            </div>
          );
        })}

      <div style={{ position: 'fixed', right: 16, bottom: 16, pointerEvents: 'auto', maxWidth: 'min(460px, calc(100vw - 32px))' }}>
        {open && (
          <div
            style={{
              marginBottom: 8, maxHeight: '60vh', overflow: 'auto', background: '#0f172a', color: '#e2e8f0',
              borderRadius: 10, boxShadow: '0 10px 30px rgba(0,0,0,.35)', fontSize: 12, lineHeight: 1.5,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid #1e293b', position: 'sticky', top: 0, background: '#0f172a' }}>
              <strong style={{ flex: 1 }}>Design-token drift</strong>
              <label style={{ display: 'flex', gap: 4, alignItems: 'center', cursor: 'pointer' }}>
                <input type="checkbox" checked={showPins} onChange={(e) => setShowPins(e.target.checked)} /> outlines
              </label>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" style={{ background: 'none', border: 0, color: 'inherit', cursor: 'pointer', fontSize: 14 }}>✕</button>
            </div>

            {drifts.length === 0 ? (
              <p style={{ padding: 12, margin: 0, color: '#86efac' }}>✓ Everything on screen uses a design token.</p>
            ) : (
              <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {drifts.map((drift, i) => (
                  <li
                    key={i}
                    onMouseEnter={() => setHovered(drift.element)}
                    onMouseLeave={() => setHovered(null)}
                    style={{ padding: '8px 12px', borderBottom: '1px solid #1e293b', background: hovered === drift.element ? '#1e293b' : 'transparent' }}
                  >
                    <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                      <span style={{ color: ACCENT, fontWeight: 700 }}>{i + 1}</span>
                      <span style={{ flex: 1 }}>
                        {drift.component && <strong>{drift.component} </strong>}
                        <span style={{ color: '#94a3b8' }}>{drift.label}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => copy(drift, i)}
                        style={{ background: '#1e293b', color: 'inherit', border: 0, borderRadius: 4, padding: '2px 6px', cursor: 'pointer', fontSize: 11 }}
                      >
                        {copied?.index === i ? (copied.ok ? 'copied ✓' : 'copy failed') : 'copy fix prompt'}
                      </button>
                    </div>
                    <ul style={{ listStyle: 'none', margin: '4px 0 0 18px', padding: 0 }}>
                      {drift.issues.map((issue, j) => (
                        <li key={j}>
                          <span style={{ color: '#94a3b8' }}>{issue.property}</span>{' '}
                          <span style={{ color: '#fca5a5' }}>{issue.value}</span>
                          {issue.nearest && (
                            <>
                              {' → '}
                              <span style={{ color: '#86efac' }}>{issue.nearest.name}</span>{' '}
                              <span style={{ color: '#94a3b8' }}>({issue.nearest.value})</span>
                              {issue.nearMiss && <span style={{ color: '#fcd34d' }}> near miss</span>}
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          style={{
            display: 'block', marginLeft: 'auto', background: total === 0 ? '#166534' : ACCENT, color: '#fff', border: 0,
            borderRadius: 999, padding: '8px 14px', fontSize: 12, cursor: 'pointer', boxShadow: '0 4px 14px rgba(0,0,0,.3)', ...mono,
          }}
        >
          ◎ {total === 0 ? 'no drift' : `${total} drift${total === 1 ? '' : 's'} in ${drifts.length} element${drifts.length === 1 ? '' : 's'}`}
        </button>
      </div>
    </div>
  );
}
