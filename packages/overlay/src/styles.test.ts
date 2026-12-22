import { describe, it, expect } from 'vitest';
import { OVERLAY_CSS } from './styles.js';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const values = (name: string) => [...OVERLAY_CSS.matchAll(new RegExp(`--${name}: (#[0-9a-f]{6})`, 'g'))].map((m) => m[1]);

describe('overlay palette', () => {
  it('keeps the off state of the switch at 3:1 against the panel in light and dark (WCAG 1.4.11)', () => {
    const tracks = values('switch-off');
    const panels = values('bg-solid');
    expect(tracks.length).toBeGreaterThanOrEqual(2); // light, then dark (twice: auto and forced)
    expect(panels).toHaveLength(tracks.length);
    tracks.forEach((track, i) => expect(contrast(track, panels[i])).toBeGreaterThanOrEqual(3));
  });

  it('draws the focus ring in the opaque accent, at 3:1 against the panel in light and dark (WCAG 1.4.11)', () => {
    expect(OVERLAY_CSS).toMatch(/:focus-visible \{ outline: 3px solid var\(--accent\);/); // not blended with transparency
    const accents = values('accent');
    const panels = values('bg-solid');
    expect(accents.length).toBeGreaterThanOrEqual(2);
    expect(panels).toHaveLength(accents.length); // every theme has both, or the pairs below would not line up
    accents.forEach((accent, i) => expect(contrast(accent, panels[i]), `theme ${i}`).toBeGreaterThanOrEqual(3));
  });

  it('keeps the drift mark at 3:1 against the panel and its text at 4.5:1 on the mark, in light and dark', () => {
    const marks = values('mark');
    const panels = values('bg-solid');
    const text = values('on-mark');
    expect(marks.length).toBeGreaterThanOrEqual(2);
    expect(panels).toHaveLength(marks.length);
    expect(text).toHaveLength(marks.length);
    marks.forEach((mark, i) => {
      expect(contrast(mark, panels[i]), `mark ${i}`).toBeGreaterThanOrEqual(3);
      expect(contrast(text[i], mark), `text on mark ${i}`).toBeGreaterThanOrEqual(4.5);
    });
  });

  it('declares an opaque outline before the blended one, for browsers that cannot parse color-mix()', () => {
    expect(OVERLAY_CSS).toMatch(/\.rem-pin \{[^}]*outline: 2px solid var\(--mark\); outline: 2px solid color-mix/);
  });

  it('indents a row\'s issues under its name: a number column wide enough for three digits, plus the row gap', () => {
    const num = Number(/\.rem-num \{ flex: none; min-width: (\d+)px/.exec(OVERLAY_CSS)?.[1]);
    const padding = Number(/\.rem-badge, [^{,]*\.rem-num \{[^}]*padding: 0 (\d+)px/.exec(OVERLAY_CSS)?.[1]);
    const digit = 6.7; // an 11px tabular digit
    expect(num).toBeGreaterThanOrEqual(Math.ceil(3 * digit + 2 * padding));
    const gap = Number(/\.rem-row-head \{[^}]*gap: (\d+)px/.exec(OVERLAY_CSS)?.[1]);
    const indent = Number(/\.rem-issues \{ margin: [^;]*? (\d+)px; \}/.exec(OVERLAY_CSS)?.[1]);
    expect(num + gap).toBeGreaterThan(0);
    expect(indent).toBe(num + gap);
  });

  it('rings the quiet dot in the panel colour, so it shows on a host page whose theme differs from the overlay', () => {
    expect(OVERLAY_CSS).toMatch(/\[data-repeat="true"\][^{]*::before \{[^}]*box-shadow: 0 0 0 1px var\(--bg-solid\)/);
  });

  it('gives the 18px page badge a 24px hit area', () => {
    const rule = /\.rem-badge::after \{[^}]*inset: -(\d+)px/.exec(OVERLAY_CSS);
    expect(rule).not.toBeNull();
    const badgeSize = Number(/\.rem-badge(?:, [^{,]*\.rem-num)? \{[^}]*height: (\d+)px/.exec(OVERLAY_CSS)?.[1]);
    expect(badgeSize + 2 * Number(rule![1])).toBeGreaterThanOrEqual(24);
  });

  it('scopes every selector to the overlay root, so a host element using one of our class names is left alone', () => {
    const css = OVERLAY_CSS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes [\w-]+ \{(?:[^{}]|\{[^{}]*\})*\}/g, '');
    const selectors: string[] = [];
    // top-level rule preludes, including those nested one level inside @media
    for (const m of css.matchAll(/(?:^|[{};])\s*([^{};@]+?)\s*\{/g)) selectors.push(...m[1].split(/,(?![^(\[]*[)\]])/).map((s) => s.trim()));
    const loose = selectors.filter((s) => s && !s.includes('data-remediation-overlay'));
    expect(loose).toEqual([]);
  });

  it('resets host styles on buttons and text at a specificity that a plain host class selector cannot undercut', () => {
    // `:where()` would make the reset specificity 0,0,1, which any `.app button` rule beats.
    expect(OVERLAY_CSS).not.toMatch(/^:where\([^\n]*all: unset/m);
    expect(OVERLAY_CSS).toMatch(/\.rem-root:where\(\[data-remediation-overlay\]\) button \{ all: unset/);
  });

  it('lets reduced transparency switch the panel blur off: its override comes after the rule it overrides', () => {
    // the prefixed and the standard property are separate declarations; each needs its own override after it
    for (const prop of ['-webkit-backdrop-filter', 'backdrop-filter']) {
      // `(?<![\w-])` so the standard name does not match inside the prefixed one
      const last = (value: string) => Math.max(...[...OVERLAY_CSS.matchAll(new RegExp(`(?<![\\w-])${prop}: ${value}`, 'g'))].map((m) => m.index!), -1);
      const blur = last('blur');
      const off = last('none');
      expect(blur, `${prop} blur`).toBeGreaterThan(-1);
      expect(off, `${prop} none`).toBeGreaterThan(blur); // equal specificity: the later rule wins
    }
  });

  it('only styles .rem-root on elements that carry the overlay attribute, so a host element with that class is left alone', () => {
    const roots = OVERLAY_CSS.match(/\.rem-root(?![\w-])/g) ?? [];
    expect(roots.length).toBeGreaterThan(0);
    const scoped = OVERLAY_CSS.match(/\.rem-root(?::where\(|)\[data-remediation-overlay\]/g) ?? [];
    expect(scoped).toHaveLength(roots.length); // every use is tied to the attribute
  });

  it('wraps long member names instead of letting them overflow the fixed-width panel', () => {
    expect(OVERLAY_CSS).toMatch(/\.rem-member \{[^}]*overflow-wrap: anywhere/);
  });

  it('gives the focusable members toggle the 24px minimum height', () => {
    expect(Number(/\.rem-more-toggle \{[^}]*min-height: (\d+)px/.exec(OVERLAY_CSS)?.[1])).toBeGreaterThanOrEqual(24);
  });

  it('uses a package-specific keyframes name, so it cannot collide with a host animation', () => {
    const declared = [...OVERLAY_CSS.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]);
    expect(declared.length).toBeGreaterThan(0);
    for (const name of declared) {
      expect(name).toMatch(/^remediation-overlay-/);
      // used under exactly this name: a whole identifier in an `animation` declaration, not the prefix of a longer one
      expect(OVERLAY_CSS).toMatch(new RegExp(`animation(?:-name)?: ${name}(?![\\w-])`));
    }
  });

  it('keeps the page layer just under the dock, so numbers cannot cover the panel or steal its clicks', () => {
    const scoped = String.raw`\.rem-root:where\(\[data-remediation-overlay\]\)`;
    const root = Number(new RegExp(`${scoped} \\{[^}]*z-index: (\\d+)`).exec(OVERLAY_CSS)?.[1]);
    const layer = Number(new RegExp(`${scoped}\\.rem-layer, ${scoped}\\.rem-pinlayer \\{[^}]*z-index: (\\d+)`).exec(OVERLAY_CSS)?.[1]);
    expect(root).toBeGreaterThan(0);
    expect(layer).toBeLessThan(root);
  });
});
