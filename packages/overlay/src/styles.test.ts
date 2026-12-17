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

  it('gives the 18px page badge a 24px hit area', () => {
    const rule = /\.rem-badge::after \{[^}]*inset: -(\d+)px/.exec(OVERLAY_CSS);
    expect(rule).not.toBeNull();
    const badgeSize = Number(/\.rem-badge(?:, \.rem-num)? \{[^}]*height: (\d+)px/.exec(OVERLAY_CSS)?.[1]);
    expect(badgeSize + 2 * Number(rule![1])).toBeGreaterThanOrEqual(24);
  });

  it('gives the focusable members toggle the 24px minimum height', () => {
    expect(Number(/\.rem-more-toggle \{[^}]*min-height: (\d+)px/.exec(OVERLAY_CSS)?.[1])).toBeGreaterThanOrEqual(24);
  });

  it('uses a package-specific keyframes name, so it cannot collide with a host animation', () => {
    const declared = [...OVERLAY_CSS.matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]);
    expect(declared.length).toBeGreaterThan(0);
    for (const name of declared) {
      expect(name).toMatch(/^remediation-overlay-/);
      expect(OVERLAY_CSS).toContain(`animation: ${name}`); // used under the same name it is declared with
    }
  });

  it('keeps the page layer just under the dock, so numbers cannot cover the panel or steal its clicks', () => {
    const root = Number(/\.rem-root \{[^}]*z-index: (\d+)/.exec(OVERLAY_CSS)?.[1]);
    const layer = Number(/\.rem-root\.rem-layer, \.rem-root\.rem-pinlayer \{[^}]*z-index: (\d+)/.exec(OVERLAY_CSS)?.[1]);
    expect(root).toBeGreaterThan(0);
    expect(layer).toBeLessThan(root);
  });
});
