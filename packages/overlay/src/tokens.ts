import { parseColor, toHex } from './color.js';

/** The design tokens the overlay compares rendered styles against. */
export interface TokenSet {
  /** token name -> `#rrggbb` for an opaque colour; a translucent one keeps its written `rgba()` / `hsl()` form (hex cannot hold alpha) */
  colors: Record<string, string>;
  /** token name -> px (padding, margin, gap) */
  spacing: Record<string, number>;
  /** token name -> px */
  fontSizes: Record<string, number>;
  /** token name -> px */
  radii: Record<string, number>;
}

const ROOT_PX = 16;
const COLOR_GROUPS = new Set(['color', 'colors']);
const LENGTH_GROUPS = new Set(['spacing', 'typography', 'radius', 'radii']);

/** A `px`, `rem` or `em` length in px (`rem`/`em` at the default 16px root), or null. */
function lengthPx(value: string): number | null {
  const m = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem|em)$/.exec(value.trim());
  if (!m) return null;
  return parseFloat(m[1]) * (m[2] === 'px' ? 1 : ROOT_PX);
}

export function emptyTokens(): TokenSet {
  return { colors: {}, spacing: {}, fontSizes: {}, radii: {} };
}

/**
 * Build a token set from `remediation.config.js`'s `tokens` map
 * (`hardcoded value -> token name`, e.g. `'#2563eb': 'colors.primary'`).
 * Lengths are routed by the token name's group: `spacing.*`, `typography.*`
 * (font sizes) and `radius.*` / `radii.*`. `rem` and `em` lengths are converted at the browser's
 * default 16px root size. Entries the overlay cannot compare against (a colour in `oklch()`, a
 * length in `%`) are skipped with a console warning rather than silently.
 */
export function tokensFromConfig(map: Record<string, string>): TokenSet {
  const tokens = emptyTokens();
  const skipped: string[] = [];
  const conflicts: string[] = [];
  // The config maps value -> name, so one name can appear under several values. A token set holds
  // one value per name: the first one wins (deterministic), and a differing later one is reported.
  const assign = <V extends string | number>(target: Record<string, V>, name: string, next: V, raw: string) => {
    if (name in target && target[name] !== next) conflicts.push(`${name}: kept ${target[name]}, ignored ${raw}`);
    else target[name] = next;
  };

  for (const [value, name] of Object.entries(map)) {
    const color = parseColor(value);
    if (color) {
      // `toHex` drops alpha, which would turn `rgba(0,0,0,0.1)` into plain black: keep a translucent value as written.
      assign(tokens.colors, name, color.a === 1 ? toHex(color) : value.trim(), value);
      continue;
    }

    const group = name.split('.')[0];
    const amount = lengthPx(value);
    if (amount === null) {
      // A colour or length token we cannot read: say so. Other groups (shadows…) are not ours.
      if (COLOR_GROUPS.has(group) || LENGTH_GROUPS.has(group)) skipped.push(`${name}: ${value}`);
      continue;
    }
    if (group === 'spacing') assign(tokens.spacing, name, amount, value);
    else if (group === 'typography') assign(tokens.fontSizes, name, amount, value);
    else if (group === 'radius' || group === 'radii') assign(tokens.radii, name, amount, value);
  }

  if (skipped.length > 0) {
    console.warn(
      `[remediation-overlay] ignored ${skipped.length} token(s) it cannot compare (supported: hex, rgb(), hsl(), px/rem/em lengths): ${skipped.join('; ')}`
    );
  }
  if (conflicts.length > 0) {
    console.warn(`[remediation-overlay] token name(s) defined by more than one value, kept the first: ${conflicts.join('; ')}`);
  }
  return tokens;
}
