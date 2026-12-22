/**
 * Overlay stylesheet, following Apple's Human Interface Guidelines for a macOS-style utility
 * panel: system font at 13px (nothing under 11px, no light weights), semantic light/dark colours
 * (text variants chosen to reach 4.5:1 — the HIG's own secondary label is too faint for small
 * text), a translucent material that goes opaque under Reduce Transparency / Increase Contrast,
 * >=28px primary controls (>=24px inline), visible focus rings, and no motion under Reduce Motion.
 *
 * It lives in a <style> (not inline styles) because dark mode, contrast, transparency, hover
 * and :focus-visible cannot be expressed inline. Everything is scoped under `.rem-root`, only on elements that also carry
 * the overlay's data attribute (`:where`, so no extra specificity): a host element that happens to use the class is left alone.
 */
const LIGHT = `
  color-scheme: light;
  --bg: rgba(246, 246, 248, 0.92);
  --bg-solid: #f6f6f8;
  --fill: rgba(120, 120, 128, 0.12);
  --fill-strong: rgba(120, 120, 128, 0.32);
  --switch-off: #86868b; /* 3.3:1 against --bg-solid (WCAG 1.4.11 non-text contrast) */
  --sep: rgba(60, 60, 67, 0.26);
  --label: #1d1d1f;
  --label2: rgba(60, 60, 67, 0.74);
  --red: #d70015;
  --mark: #b85c00; /* 4.1:1 against --bg-solid; white on it is 4.6:1 */
  --on-mark: #ffffff;
  --accent: #007aff;
  --shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
`;

const DARK = `
  color-scheme: dark;
  --bg: rgba(44, 44, 46, 0.92);
  --bg-solid: #2c2c2e;
  --fill: rgba(120, 120, 128, 0.24);
  --fill-strong: rgba(120, 120, 128, 0.5);
  --switch-off: #7a7a80; /* 3.3:1 against --bg-solid */
  --sep: rgba(84, 84, 88, 0.7);
  --label: #f5f5f7;
  --label2: rgba(235, 235, 245, 0.7);
  --red: #ff6961;
  --mark: #ff9f0a;
  --on-mark: #1d1d1f;
  --accent: #0a84ff;
  --shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
`;

const ROOT = '.rem-root:where([data-remediation-overlay])';

export const OVERLAY_CSS = `
${ROOT} { ${LIGHT} }
@media (prefers-color-scheme: dark) { ${ROOT}[data-appearance="auto"] { ${DARK} } }
${ROOT}[data-appearance="dark"] { ${DARK} }

${ROOT} {
  --panel-bg: var(--bg);
  --line: var(--sep);
  --muted: var(--label2);
  position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;
  font: 400 13px/1.38 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif;
  color: var(--label); text-align: left; -webkit-font-smoothing: antialiased;
}
@media (prefers-contrast: more) {
  ${ROOT} { --panel-bg: var(--bg-solid); --line: var(--label); --muted: var(--label); }
}

${ROOT} *, ${ROOT} *::before, ${ROOT} *::after { box-sizing: border-box; }
/* Neutralise host-page styles on the elements we use. Specificity (0,1,1) ties with a host rule like \`.app button\` and wins
   on order (the overlay's <style> comes last), while our own classes (0,2,0) still beat this reset. */
${ROOT} button { all: unset; box-sizing: border-box; cursor: default; }
${ROOT} :is(h2, p, ol, ul, li, label) { all: unset; display: block; box-sizing: border-box; }
${ROOT} :focus-visible { outline: 3px solid var(--accent); outline-offset: 1px; }
${ROOT} svg { display: block; flex: none; }
${ROOT} .rem-mono { font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace; font-size: 12px; font-variant-numeric: tabular-nums; }

/* Outlines drawn over the page */
/* Every drift gets a small number on the page, the same number as its row in the panel. Only the
   active one (hovered/focused, on the page or in the panel) turns amber and shows its extent: a soft
   outline 2px off the element, copying its corner radii (set inline). */
${ROOT} .rem-pin { position: absolute; outline: 2px solid var(--mark); outline: 2px solid color-mix(in srgb, var(--mark) 78%, transparent); background: color-mix(in srgb, var(--mark) 8%, transparent); pointer-events: none; }
${ROOT} .rem-badge, ${ROOT} .rem-num {
  min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px;
  display: flex; align-items: center; justify-content: center;
  font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums;
}
/* The badge looks 18px but its hit area is 24px (the minimum for a control): grow it invisibly. */
${ROOT} .rem-badge::after { content: ""; position: absolute; inset: -3px; }
${ROOT} .rem-badge {
  position: absolute; pointer-events: auto;
  background: var(--label); color: var(--bg-solid); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
}
/* A finding on many elements: the first shows the number, the rest are quiet dots until it is active.
   The dot carries a 1px ring in the panel colour, so it stays visible when the host page's theme differs from the overlay's. */
${ROOT} .rem-badge[data-repeat="true"]:not([data-active="true"]) { padding: 0; background: transparent; box-shadow: none; font-size: 0; color: transparent; }
${ROOT} .rem-badge[data-repeat="true"]:not([data-active="true"])::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--label); opacity: 0.6; box-shadow: 0 0 0 1px var(--bg-solid); }
${ROOT} .rem-badge[data-active="true"], ${ROOT} .rem-row[data-active="true"] .rem-num { background: var(--mark); color: var(--on-mark); }

/* Dock: panel + pill */
.rem-layer${ROOT} { position: absolute; inset: auto; left: 0; top: 0; width: 0; height: 0; }
/* Both page layers sit just under the panel and pill, so numbers behind the panel don't draw over it. */
${ROOT}.rem-layer, ${ROOT}.rem-pinlayer { z-index: 2147483646; }
${ROOT} .rem-dock { position: fixed; right: 16px; bottom: 16px; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; max-width: calc(100vw - 32px); pointer-events: none; }
${ROOT} .rem-panel, ${ROOT} .rem-pill {
  pointer-events: auto; background: var(--panel-bg);
  -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px);
  box-shadow: 0 0 0 0.5px var(--line), var(--shadow);
}
${ROOT} .rem-panel {
  width: 440px; max-width: 100%; max-height: min(540px, calc(100vh - 96px)); border-radius: 12px;
  display: flex; flex-direction: column; overflow: hidden;
}
${ROOT} .rem-head { display: flex; align-items: center; gap: 8px; padding: 12px 8px 10px 16px; border-bottom: 0.5px solid var(--line); }
${ROOT} .rem-title { flex: 1; min-width: 0; }
${ROOT} .rem-title h2 { font-size: 13px; font-weight: 600; }
${ROOT} .rem-title p { font-size: 12px; color: var(--muted); }

${ROOT} .rem-switch { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); min-height: 28px; }
${ROOT} .rem-switch input {
  appearance: none; -webkit-appearance: none; margin: 0; position: relative; flex: none; width: 34px; height: 20px; border-radius: 10px;
  background: var(--switch-off); cursor: default;
}
${ROOT} .rem-switch input::before { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3); }
${ROOT} .rem-switch input:checked { background: var(--accent); }
${ROOT} .rem-switch input:checked::before { transform: translateX(14px); }

${ROOT} .rem-iconbtn { width: 28px; height: 28px; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: var(--muted); }
${ROOT} .rem-iconbtn:hover { background: var(--fill); color: var(--label); }

${ROOT} .rem-list { overflow: auto; padding: 6px; overscroll-behavior: contain; }
${ROOT} .rem-row { padding: 10px; border-radius: 10px; }
${ROOT} .rem-row[data-active="true"] { background: var(--fill); }
${ROOT} .rem-row-head { display: flex; align-items: center; gap: 8px; min-height: 24px; }
/* A fixed-width column wide enough for a three-digit number at 11px (with its padding), so every row's name and issues line up. */
${ROOT} .rem-num { flex: none; min-width: 32px; background: var(--fill-strong); color: var(--label); }
${ROOT} .rem-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
${ROOT} .rem-name b { font-weight: 600; }
${ROOT} .rem-name span { color: var(--muted); }
/* Quiet until you are on the row (hover, keyboard focus, or selected); still focusable when hidden. */
${ROOT} .rem-copy { flex: none; display: flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px; border-radius: 6px; font-size: 12px; font-weight: 500; color: var(--muted); opacity: 0; }
${ROOT} .rem-row:hover .rem-copy, ${ROOT} .rem-row:focus-within .rem-copy, ${ROOT} .rem-row[data-active="true"] .rem-copy, ${ROOT} .rem-copy[data-state] { opacity: 1; }
${ROOT} .rem-copy:hover { background: var(--fill-strong); color: var(--label); }
${ROOT} .rem-copy[data-state="failed"] { color: var(--red); }

/* Lines up under the row's name: the number column (32) plus the row-head gap (8). */
${ROOT} .rem-issues { margin: 2px 0 0 40px; }
${ROOT} .rem-issue { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; padding: 3px 6px; margin: 0 -6px; border-radius: 6px; }
${ROOT} .rem-issue[data-previewable]:hover { background: color-mix(in srgb, var(--fill-strong) 45%, transparent); }
${ROOT} .rem-prop { font-size: 12px; color: var(--muted); }
${ROOT} .rem-vals { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; }
/* What it is now is quiet; what to use is the primary reading. Weight and neutrals, not red/green. */
${ROOT} .rem-from { color: var(--muted); }
${ROOT} .rem-to { color: var(--label); font-weight: 500; }
${ROOT} .rem-to small { color: var(--muted); font: inherit; font-weight: 400; }
${ROOT} .rem-arrow { color: var(--muted); }
${ROOT} .rem-swatch { flex: none; width: 10px; height: 10px; border-radius: 2px; box-shadow: inset 0 0 0 0.5px rgba(128, 128, 128, 0.7); }

${ROOT} .rem-more { margin: 2px 0 0 24px; }
${ROOT} .rem-more-toggle { display: block; margin-left: -6px; padding: 2px 6px; min-height: 24px; border-radius: 6px; font-size: 12px; color: var(--muted); }
${ROOT} .rem-more-toggle:hover { background: var(--fill); color: var(--label); }
${ROOT} .rem-members { margin-top: 2px; }
${ROOT} .rem-member { margin-left: -6px; padding: 2px 6px; border-radius: 6px; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }
${ROOT} .rem-member b { font-weight: 500; color: var(--label); }
${ROOT} .rem-member:hover { background: color-mix(in srgb, var(--fill-strong) 45%, transparent); }

${ROOT} .rem-empty { padding: 28px 16px 32px; display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; }
${ROOT} .rem-empty svg { color: var(--muted); margin-bottom: 4px; }
${ROOT} .rem-empty b { font-weight: 600; }
${ROOT} .rem-empty p { color: var(--muted); }

${ROOT} .rem-pill { display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 12px; border-radius: 14px; font-size: 12px; }
${ROOT} .rem-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--fill-strong); }
${ROOT} .rem-pill[data-status="drift"] .rem-dot { background: var(--mark); }

@media (prefers-reduced-motion: no-preference) {
  ${ROOT} .rem-panel { animation: remediation-overlay-in 0.14s cubic-bezier(0.25, 1, 0.5, 1); }
  ${ROOT} .rem-badge, ${ROOT} .rem-num, ${ROOT} .rem-pill, ${ROOT} .rem-row, ${ROOT} .rem-iconbtn, ${ROOT} .rem-copy { transition: background-color 0.12s, transform 0.12s, box-shadow 0.12s; }
  ${ROOT} .rem-pin, ${ROOT} .rem-badge { animation: remediation-overlay-fade 0.2s ease-out; }
  ${ROOT} .rem-switch input, ${ROOT} .rem-switch input::before { transition: background-color 0.16s, transform 0.16s; }
}
@keyframes remediation-overlay-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes remediation-overlay-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
/* Keep last: it overrides the panel's blur, and equal-specificity rules are decided by order. */
@media (prefers-reduced-transparency: reduce) {
  ${ROOT} { --panel-bg: var(--bg-solid); }
  ${ROOT} .rem-panel, ${ROOT} .rem-pill { -webkit-backdrop-filter: none; backdrop-filter: none; }
}
`;
