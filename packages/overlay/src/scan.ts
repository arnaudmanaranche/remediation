import { colorDistance, parseColor, toHex } from './color.js';
import type { TokenSet } from './tokens.js';
import { createUaDefaults, type UaDefaults, type UaStyle } from './ua-defaults.js';

interface Nearest {
  name: string;
  /** Display value, e.g. `#2563eb` or `16px`. */
  value: string;
}

export interface Issue {
  /** CSS property, kebab-case. */
  property: string;
  /** The computed value that is not in the token set. */
  value: string;
  nearest?: Nearest;
  /** Very close to a token (likely a typo / copy-paste drift) rather than a different value. */
  nearMiss: boolean;
}

export interface Drift {
  element: Element;
  /** Human label, e.g. `button.cta`. */
  label: string;
  /** Owning React component, when it can be resolved from the fiber. */
  component?: string;
  issues: Issue[];
}

export const OVERLAY_ATTR = 'data-remediation-overlay';

// <html> and <body> are scanned: the page background and base text colour are where drift often
// starts. Their browser defaults (body's 8px margin…) are filtered like any element's.
const SKIP_TAGS = new Set(['HEAD', 'SCRIPT', 'STYLE', 'LINK', 'META', 'TITLE', 'NOSCRIPT', 'TEMPLATE', 'SVG']);
/** RGB distance under which an off-token colour is called a near miss. */
const COLOR_NEAR_MISS = 12;
/** px difference under which an off-token length is called a near miss. */
const LENGTH_NEAR_MISS = 2;

// Margins: only vertical ones. Computed `margin-left/right` of `margin: 0 auto` resolves to
// used pixel values that depend on layout, which would be reported as false drift.
const SPACING_PROPS = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-bottom', 'row-gap', 'column-gap'];
const BORDER_SIDES = ['top', 'right', 'bottom', 'left'] as const;
const RADIUS_PROPS = ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'];

function px(value: string): number | null {
  const m = /^(-?[\d.]+)px$/.exec(value.trim());
  return m ? parseFloat(m[1]) : null;
}

function nearestLength(value: number, tokens: Record<string, number>): Nearest | undefined {
  let best: { name: string; diff: number; px: number } | undefined;
  for (const [name, tokenPx] of Object.entries(tokens)) {
    const diff = Math.abs(tokenPx - value);
    if (!best || diff < best.diff) best = { name, diff, px: tokenPx };
  }
  return best && { name: best.name, value: `${best.px}px` };
}

interface ColorToken {
  name: string;
  hex: string;
  rgb: NonNullable<ReturnType<typeof parseColor>>;
}

/** The token colours, parsed once per scan rather than once per element property. */
function colorTokens(tokens: TokenSet): ColorToken[] {
  return Object.entries(tokens.colors)
    .map(([name, hex]) => ({ name, hex, rgb: parseColor(hex) }))
    .filter((t): t is ColorToken => t.rgb !== null);
}

function checkColor(property: string, value: string, entries: ColorToken[]): Issue | null {
  const color = parseColor(value);
  if (!color || color.a === 0) return null; // transparent / unparsable: nothing to compare

  if (entries.length === 0) return null; // no colour tokens (or none we can read): nothing to say

  let best: { name: string; hex: string; distance: number } | undefined;
  for (const t of entries) {
    const distance = colorDistance(color, t.rgb);
    if (!best || distance < best.distance) best = { name: t.name, hex: t.hex, distance };
  }

  if (best && best.distance === 0) return null; // exactly a token
  return {
    property,
    value: color.a < 1 ? value : toHex(color),
    nearest: best && { name: best.name, value: best.hex },
    nearMiss: best !== undefined && best.distance <= COLOR_NEAR_MISS,
  };
}

function checkLength(property: string, value: string, tokens: Record<string, number>): Issue | null {
  const amount = px(value);
  if (amount === null || amount === 0) return null; // 0 and non-px (auto, %, normal) are not tokens
  // A negative margin is a token's size pulled the other way: a positive token also stands for its
  // negative (a token that is itself negative is taken as written).
  const candidates = amount < 0 ? Object.fromEntries(Object.entries(tokens).map(([name, t]) => [name, t < 0 ? t : -t])) : tokens;
  if (Object.values(candidates).some((t) => Math.abs(t - amount) < 0.01)) return null;
  if (Object.keys(tokens).length === 0) return null; // no tokens of this kind: nothing to say

  const nearest = nearestLength(amount, candidates);
  return {
    property,
    value: `${amount}px`,
    nearest,
    nearMiss: nearest !== undefined && Math.abs(parseFloat(nearest.value) - amount) <= LENGTH_NEAR_MISS,
  };
}

function isUserAgentDefault(issue: Issue, raw: string, ownFontPx: number, ua: UaStyle | null): boolean {
  if (!ua) return false;
  const prop = issue.property === 'border-color' ? 'border-top-color' : issue.property === 'border-radius' ? 'border-top-left-radius' : issue.property;
  const def = ua.values[prop];
  if (!def) return false;

  const a = parseColor(raw);
  const b = parseColor(def);
  if (a && b) return colorDistance(a, b) === 0 && a.a === b.a;

  const value = px(raw);
  const defValue = px(def);
  if (value === null || defValue === null) return false;
  if (Math.abs(value - defValue) < 0.05) return true;
  // em-based defaults (p { margin: 1em }) scale with the element's *own* font-size,
  // which the author may have changed, so also compare as em multiples.
  // Not for font-size itself: relative to its own size it is always 1em.
  if (prop === 'font-size') return false;
  return ua.fontPx > 0 && ownFontPx > 0 && Math.abs(value / ownFontPx - defValue / ua.fontPx) < 0.01;
}

/** Name of the nearest React function component above a DOM node (dev builds), if any. */
function componentName(element: Element): string | undefined {
  const key = Object.keys(element).find((k) => k.startsWith('__reactFiber$'));
  if (!key) return undefined;

  let fiber = (element as unknown as Record<string, unknown>)[key] as
    | { type?: unknown; return?: unknown }
    | null
    | undefined;
  while (fiber) {
    const name = typeName(fiber.type);
    if (name) return name;
    fiber = fiber.return as typeof fiber;
  }
  return undefined;
}

interface TypeLike {
  displayName?: string;
  name?: string;
  /** `forwardRef(fn)`: the wrapped render function. */
  render?: unknown;
  /** `memo(Component)`: the wrapped component. */
  type?: unknown;
}

/**
 * Name of a React component type: a function/class, or a `forwardRef` / `memo` wrapper, which are
 * objects with no name of their own and carry it on what they wrap (`render` / `type`).
 */
function typeName(type: unknown, depth = 0): string | undefined {
  if (!type || typeof type === 'string' || depth > 4) return undefined;
  if (typeof type !== 'function' && typeof type !== 'object') return undefined;
  const t = type as TypeLike;
  return t.displayName || t.name || typeName(t.render, depth + 1) || typeName(t.type, depth + 1);
}

export function describeElement(element: Element): string {
  const tag = element.tagName.toLowerCase();
  const cls = typeof element.className === 'string' ? element.className.trim().split(/\s+/).filter(Boolean)[0] : '';
  return cls ? `${tag}.${cls}` : tag;
}

/**
 * Compare one element's computed style to the tokens. Inherited properties (`color`,
 * `font-size`) are only reported on the element that changes them, not on every descendant.
 */
export function scanElement(
  element: Element,
  tokens: TokenSet,
  win: Window = window,
  defaults?: UaDefaults,
  colors: ColorToken[] = colorTokens(tokens)
): Issue[] {
  const style = win.getComputedStyle(element);
  const parent = element.parentElement ? win.getComputedStyle(element.parentElement) : null;
  const get = (prop: string) => style.getPropertyValue(prop).trim();
  const tag = element.tagName.toLowerCase();
  const inputType = tag === 'input' ? (element as HTMLInputElement).type : undefined; // normalised: 'text' when unset
  const ua = defaults?.get(tag, parent ? px(parent.getPropertyValue('font-size')) ?? 16 : 16, inputType) ?? null;
  const ownFontPx = px(get('font-size')) ?? 16;
  const issues: Issue[] = [];
  // Drop anything that is simply the browser's default for this tag (not author drift).
  const push = (issue: Issue | null, raw: string = get(issue?.property ?? '')) => {
    if (issue && !isUserAgentDefault(issue, raw, ownFontPx, ua)) issues.push(issue);
  };

  const color = get('color');
  if (color && (!parent || color !== parent.getPropertyValue('color').trim())) push(checkColor('color', color, colors));

  push(checkColor('background-color', get('background-color'), colors));

  // Each side on its own: `border-left: 1px solid #f0f` must not be missed because the top is unset.
  const borders = BORDER_SIDES.flatMap((side) => {
    const style = get(`border-${side}-style`);
    const visible = (px(get(`border-${side}-width`)) ?? 0) > 0 && style !== 'none' && style !== 'hidden';
    return visible ? [{ side, color: get(`border-${side}-color`) }] : [];
  });
  if (borders.length > 0 && borders.every((b) => b.color === borders[0].color)) {
    push(checkColor('border-color', borders[0].color, colors), borders[0].color); // one shared colour: one finding
  } else {
    for (const b of borders) push(checkColor(`border-${b.side}-color`, b.color, colors), b.color);
  }

  for (const prop of SPACING_PROPS) push(checkLength(prop, get(prop), tokens.spacing));

  const radii = RADIUS_PROPS.map((prop) => get(prop));
  if (radii.every((v) => v === radii[0])) {
    push(checkLength('border-radius', radii[0], tokens.radii), radii[0]); // one shared radius: one finding for the shorthand
  } else {
    const seenRadii = new Set<string>();
    RADIUS_PROPS.forEach((prop, i) => {
      if (radii[i] && !seenRadii.has(radii[i])) {
        seenRadii.add(radii[i]);
        push(checkLength(prop, radii[i], tokens.radii));
      }
    });
  }

  const fontSize = get('font-size');
  if (fontSize && (!parent || fontSize !== parent.getPropertyValue('font-size').trim())) {
    push(checkLength('font-size', fontSize, tokens.fontSizes));
  }

  return issues;
}

/** Scan every element under `root` (excluding the overlay itself and non-visual tags). */
export function scanDocument(
  tokens: TokenSet,
  root: ParentNode = document,
  win: Window = window,
  defaults?: UaDefaults
): Drift[] {
  const drifts: Drift[] = [];
  const ownDefaults = defaults ?? createUaDefaults(win.document);
  const colors = colorTokens(tokens);

  for (const element of Array.from(root.querySelectorAll('*'))) {
    if (SKIP_TAGS.has(element.tagName.toUpperCase()) || element.closest(`[${OVERLAY_ATTR}], svg`)) continue;
    const issues = scanElement(element, tokens, win, ownDefaults, colors);
    if (issues.length > 0) {
      drifts.push({ element, label: describeElement(element), component: componentName(element), issues });
    }
  }

  if (!defaults) ownDefaults.dispose();
  return drifts;
}

const elementIds = new WeakMap<Element, number>();
let nextElementId = 1;
function elementId(element: Element): number {
  let id = elementIds.get(element);
  if (id === undefined) elementIds.set(element, (id = nextElementId++));
  return id;
}

/**
 * Stable signature of a scan, to avoid re-rendering when nothing changed. It includes which
 * element each finding is on and which token is suggested, so replaced DOM (same drift on a new
 * element) or a changed token set is not mistaken for "nothing changed" and left showing stale
 * elements or suggestions.
 */
export function driftSignature(drifts: Drift[]): string {
  return (
    drifts
      .map((d) => `${elementId(d.element)}:` + d.issues.map((i) => `${i.property}=${i.value}>${i.nearest?.name ?? ''}=${i.nearest?.value ?? ''}`).join(','))
      .join('|') + `#${drifts.length}`
  );
}

/** A prompt a developer can paste into a coding agent. */
export function fixPrompt(drift: Drift): string {
  const where = drift.component ? `the \`${drift.component}\` component (rendered as \`${drift.label}\`)` : `the element \`${drift.label}\``;
  const lines = drift.issues.map((i) =>
    i.nearest
      ? `- \`${i.property}\`: \`${i.value}\` is not a design token; use \`${i.nearest.name}\` (${i.nearest.value})`
      : `- \`${i.property}\`: \`${i.value}\` is not a design token`
  );
  return [
    `Fix design-token drift in ${where}.`,
    'Replace these hardcoded values with the project\'s design tokens (do not change the layout otherwise):',
    ...lines,
  ].join('\n');
}
