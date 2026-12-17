export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/**
 * Parse the colour syntaxes `getComputedStyle` and token files produce:
 * `#rgb`, `#rrggbb`, `rgb()/rgba()` (comma or space separated, number or percentage channels) and
 * `hsl()/hsla()`. Returns null for anything else (named colours, `transparent` keywords,
 * gradients, `currentcolor`, and the wide-gamut syntaxes `oklch()`, `lab()`, `color()`).
 */
export function parseColor(input: string): Rgba | null {
  const value = input.trim().toLowerCase();

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }

  const fn = /^(rgba?|hsla?)\(([^()]*)\)$/.exec(value);
  if (!fn) return null;
  // Two grammars, never mixed: legacy `a, b, c[, d]` (every comma separates something), or modern
  // `a b c[ / d]`. Dropping empty pieces would let `rgb(1,,2,3)` or `rgb(1 2, 3)` pass as a colour.
  const body = fn[2].trim();
  let parts: string[];
  if (body.includes(',')) {
    parts = body.split(',').map((p) => p.trim());
    if (parts.some((p) => p === '' || /[\s/]/.test(p))) return null;
  } else {
    const modern = /^([^\s/]+)\s+([^\s/]+)\s+([^\s/]+)(?:\s*\/\s*([^\s/]+))?$/.exec(body);
    if (!modern) return null;
    parts = modern.slice(1).filter((p): p is string => p !== undefined);
  }
  if (parts.length !== 3 && parts.length !== 4) return null;
  const read = (part: string): { n: number; pct: boolean } | null => {
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(%|deg)?$/.exec(part);
    return m ? { n: parseFloat(m[1]), pct: m[2] === '%' } : null;
  };
  const v = parts.map(read);
  if (v.some((x) => x === null)) return null;
  const [p0, p1, p2, p3] = v as { n: number; pct: boolean }[];
  const a = p3 ? Math.min(1, Math.max(0, p3.pct ? p3.n / 100 : p3.n)) : 1;

  if (fn[1].startsWith('rgb')) {
    const ch = ({ n, pct }: { n: number; pct: boolean }) => channel(pct ? (n / 100) * 255 : n);
    return { r: ch(p0), g: ch(p1), b: ch(p2), a };
  }
  if (!p1.pct || !p2.pct) return null; // hsl() saturation and lightness are percentages
  const [r, g, b] = hslToRgb(((p0.n % 360) + 360) % 360, p1.n / 100, p2.n / 100);
  return { r: channel(r), g: channel(g), b: channel(b), a };
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const amp = Math.min(Math.max(s, 0), 1) * Math.min(l, 1 - l);
  const f = (n: number) => (l - amp * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255;
  return [f(0), f(8), f(4)];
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
