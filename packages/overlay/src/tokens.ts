import { parseColor, toHex } from './color.js';

/** The design tokens the overlay compares rendered styles against. */
export interface TokenSet {
  /** token name -> `#rrggbb` */
  colors: Record<string, string>;
  /** token name -> px (padding, margin, gap) */
  spacing: Record<string, number>;
  /** token name -> px */
  fontSizes: Record<string, number>;
  /** token name -> px */
  radii: Record<string, number>;
}

export function emptyTokens(): TokenSet {
  return { colors: {}, spacing: {}, fontSizes: {}, radii: {} };
}

/**
 * Build a token set from `remediation.config.js`'s `tokens` map
 * (`hardcoded value -> token name`, e.g. `'#2563eb': 'colors.primary'`).
 * Lengths are routed by the token name's group: `spacing.*`, `typography.*`
 * (font sizes) and `radius.*` / `radii.*`.
 */
export function tokensFromConfig(map: Record<string, string>): TokenSet {
  const tokens = emptyTokens();

  for (const [value, name] of Object.entries(map)) {
    const color = parseColor(value);
    if (color) {
      tokens.colors[name] = toHex(color);
      continue;
    }

    const px = /^(-?[\d.]+)px$/.exec(value.trim());
    if (!px) continue;
    const group = name.split('.')[0];
    if (group === 'spacing') tokens.spacing[name] = parseFloat(px[1]);
    else if (group === 'typography') tokens.fontSizes[name] = parseFloat(px[1]);
    else if (group === 'radius' || group === 'radii') tokens.radii[name] = parseFloat(px[1]);
  }

  return tokens;
}
