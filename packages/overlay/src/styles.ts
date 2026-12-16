/**
 * Overlay stylesheet, following Apple's Human Interface Guidelines for a macOS-style utility
 * panel: system font at 13px (nothing under 11px, no light weights), semantic light/dark colours
 * (text variants chosen to reach 4.5:1 — the HIG's own secondary label is too faint for small
 * text), a translucent material that goes opaque under Reduce Transparency / Increase Contrast,
 * >=28px primary controls (>=24px inline), visible focus rings, and no motion under Reduce Motion.
 *
 * It lives in a <style> (not inline styles) because dark mode, contrast, transparency, hover
 * and :focus-visible cannot be expressed inline. Everything is scoped under `.rem-root`.
 */
const LIGHT = `
  color-scheme: light;
  --bg: rgba(246, 246, 248, 0.78);
  --bg-solid: #f6f6f8;
  --fill: rgba(120, 120, 128, 0.12);
  --fill-strong: rgba(120, 120, 128, 0.32);
  --sep: rgba(60, 60, 67, 0.26);
  --label: #1d1d1f;
  --label2: rgba(60, 60, 67, 0.74);
  --red: #d70015;
  --red-ui: #ff3b30;
  --green: #1c7a32;
  --orange: #9a5700;
  --accent: #007aff;
  --shadow: 0 12px 40px rgba(0, 0, 0, 0.2);
`;

const DARK = `
  color-scheme: dark;
  --bg: rgba(44, 44, 46, 0.74);
  --bg-solid: #2c2c2e;
  --fill: rgba(120, 120, 128, 0.24);
  --fill-strong: rgba(120, 120, 128, 0.5);
  --sep: rgba(84, 84, 88, 0.7);
  --label: #f5f5f7;
  --label2: rgba(235, 235, 245, 0.7);
  --red: #ff6961;
  --red-ui: #ff453a;
  --green: #30d158;
  --orange: #ff9f0a;
  --accent: #0a84ff;
  --shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
`;

export const OVERLAY_CSS = `
.rem-root { ${LIGHT} }
@media (prefers-color-scheme: dark) { .rem-root[data-appearance="auto"] { ${DARK} } }
.rem-root[data-appearance="dark"] { ${DARK} }

.rem-root {
  --panel-bg: var(--bg);
  --line: var(--sep);
  --muted: var(--label2);
  position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;
  font: 400 13px/1.38 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui, sans-serif;
  color: var(--label); text-align: left; -webkit-font-smoothing: antialiased;
}
@media (prefers-contrast: more) {
  .rem-root { --panel-bg: var(--bg-solid); --line: var(--label); --muted: var(--label); }
}
@media (prefers-reduced-transparency: reduce) {
  .rem-root { --panel-bg: var(--bg-solid); }
  .rem-root .rem-panel, .rem-root .rem-pill { -webkit-backdrop-filter: none; backdrop-filter: none; }
}

.rem-root *, .rem-root *::before, .rem-root *::after { box-sizing: border-box; }
/* Neutralise host-page styles on the elements we use. :where() keeps this at zero specificity so our own classes win. */
:where(.rem-root) button { all: unset; box-sizing: border-box; cursor: default; }
:where(.rem-root) :is(h2, p, ol, ul, li, label) { all: unset; display: block; box-sizing: border-box; }
.rem-root :focus-visible { outline: 3px solid color-mix(in srgb, var(--accent) 60%, transparent); outline-offset: 1px; }
.rem-root svg { display: block; flex: none; }
.rem-mono { font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace; font-size: 12px; font-variant-numeric: tabular-nums; }

/* Outlines drawn over the page */
.rem-pin { position: fixed; border-radius: 6px; outline: 2px solid var(--red-ui); box-shadow: 0 0 0 4px color-mix(in srgb, var(--red-ui) 18%, transparent); pointer-events: none; }
.rem-pin[data-active="true"] { outline-width: 3px; background: color-mix(in srgb, var(--red-ui) 10%, transparent); }
.rem-badge {
  position: absolute; top: -10px; left: -10px; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px;
  display: flex; align-items: center; justify-content: center; pointer-events: auto;
  background: #d70015; color: #fff; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.92), 0 1px 4px rgba(0, 0, 0, 0.3);
}

/* Dock: panel + pill */
.rem-dock { position: fixed; right: 16px; bottom: 16px; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; max-width: calc(100vw - 32px); pointer-events: none; }
.rem-panel, .rem-pill {
  pointer-events: auto; background: var(--panel-bg);
  -webkit-backdrop-filter: blur(30px) saturate(180%); backdrop-filter: blur(30px) saturate(180%);
  box-shadow: 0 0 0 0.5px var(--line), var(--shadow);
}
.rem-panel {
  width: 440px; max-width: 100%; max-height: min(540px, calc(100vh - 96px)); border-radius: 14px;
  display: flex; flex-direction: column; overflow: hidden;
}
.rem-head { display: flex; align-items: center; gap: 8px; padding: 12px 8px 10px 16px; border-bottom: 0.5px solid var(--line); }
.rem-title { flex: 1; min-width: 0; }
.rem-title h2 { font-size: 13px; font-weight: 600; }
.rem-title p { font-size: 12px; color: var(--muted); }

.rem-switch { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); min-height: 28px; }
.rem-switch input {
  appearance: none; -webkit-appearance: none; margin: 0; position: relative; flex: none; width: 34px; height: 20px; border-radius: 10px;
  background: var(--fill-strong); cursor: default;
}
.rem-switch input::before { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3); }
.rem-switch input:checked { background: var(--accent); }
.rem-switch input:checked::before { transform: translateX(14px); }

.rem-iconbtn { width: 28px; height: 28px; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: var(--muted); }
.rem-iconbtn:hover { background: var(--fill); color: var(--label); }

.rem-list { overflow: auto; padding: 6px; overscroll-behavior: contain; }
.rem-row { padding: 10px; border-radius: 10px; }
.rem-row[data-active="true"] { background: var(--fill); }
.rem-row-head { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.rem-num { flex: none; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; display: flex; align-items: center; justify-content: center; background: #d70015; color: #fff; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
.rem-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.rem-name b { font-weight: 600; }
.rem-name span { color: var(--muted); }
.rem-copy { flex: none; display: flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px; border-radius: 6px; font-size: 12px; font-weight: 500; background: var(--fill); color: var(--label); }
.rem-copy:hover { background: var(--fill-strong); }
.rem-copy[data-state="done"] { color: var(--green); }
.rem-copy[data-state="failed"] { color: var(--red); }

.rem-issues { margin: 4px 0 0 28px; }
.rem-issue { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; padding: 3px 0; }
.rem-prop { font-size: 12px; color: var(--muted); }
.rem-vals { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; }
.rem-from { color: var(--red); }
.rem-to { color: var(--green); }
.rem-to small { color: var(--muted); font: inherit; }
.rem-arrow { color: var(--muted); }
.rem-swatch { flex: none; width: 12px; height: 12px; border-radius: 3px; box-shadow: inset 0 0 0 0.5px rgba(128, 128, 128, 0.7); }
.rem-chip { font-size: 11px; font-weight: 500; line-height: 16px; padding: 0 6px; border-radius: 8px; background: var(--fill); color: var(--orange); }

.rem-empty { padding: 28px 16px 32px; display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; }
.rem-empty svg { color: var(--green); margin-bottom: 4px; }
.rem-empty b { font-weight: 600; font-size: 14px; }
.rem-empty p { color: var(--muted); }

.rem-pill { display: flex; align-items: center; gap: 7px; height: 32px; padding: 0 14px 0 11px; border-radius: 16px; font-weight: 500; }
.rem-pill[data-status="drift"] svg { color: var(--red); }
.rem-pill[data-status="clean"] svg { color: var(--green); }

@media (prefers-reduced-motion: no-preference) {
  .rem-panel { animation: rem-in 0.18s cubic-bezier(0.2, 0.8, 0.2, 1); }
  .rem-pill, .rem-row, .rem-iconbtn, .rem-copy, .rem-pin { transition: background-color 0.12s, transform 0.12s, box-shadow 0.12s; }
  .rem-switch input, .rem-switch input::before { transition: background-color 0.16s, transform 0.16s; }
  .rem-pill:active { transform: scale(0.97); }
}
@keyframes rem-in { from { opacity: 0; transform: translateY(6px) scale(0.98); } to { opacity: 1; transform: none; } }
`;
