export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/**
 * Parse the colour syntaxes `getComputedStyle` and token files produce:
 * `#rgb`, `#rrggbb`, `rgb()/rgba()` (comma or space separated). Returns null for
 * anything else (named colours, `transparent` keywords, gradients, `currentcolor`).
 */
export function parseColor(input: string): Rgba | null {
  const value = input.trim().toLowerCase();

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }

  const num = String.raw`(\d+\.?\d*|\.\d+)`;
  const fn = new RegExp(String.raw`^rgba?\(\s*${num}[\s,]+${num}[\s,]+${num}(?:\s*[,/]\s*${num}(%?))?\s*\)$`).exec(value);
  if (fn) {
    const alpha = fn[4] === undefined ? 1 : fn[5] ? parseFloat(fn[4]) / 100 : parseFloat(fn[4]);
    return { r: channel(+fn[1]), g: channel(+fn[2]), b: channel(+fn[3]), a: Math.min(1, alpha) };
  }

  return null;
}

/** Clamp to a valid 0-255 integer channel. */
function channel(n: number): number {
  return Math.min(255, Math.max(0, Math.round(n)));
}

export function toHex({ r, g, b }: Rgba): string {
  return '#' + [r, g, b].map((n) => channel(n).toString(16).padStart(2, '0')).join('');
}

/**
 * Euclidean distance in RGBA, with alpha scaled to the 0-255 range of the colour channels
 * (0 = identical). Good enough to rank token suggestions. Alpha counts: a half-transparent
 * `#2563eb` is not the `#2563eb` token.
 */
export function colorDistance(a: Rgba, b: Rgba): number {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2 + ((a.a - b.a) * 255) ** 2);
}
