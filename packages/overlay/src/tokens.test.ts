import { describe, it, expect, vi, afterEach } from 'vitest';
import { tokensFromConfig } from './tokens.js';

describe('tokensFromConfig', () => {
  it('routes config entries by value type and token group', () => {
    const t = tokensFromConfig({
      '#2563EB': 'colors.primary',
      'rgb(220, 38, 38)': 'colors.danger',
      '16px': 'spacing.md',
      '8px': 'spacing.sm',
      '14px': 'typography.sm',
      '4px': 'radius.sm',
      '600': 'typography.semibold', // font-weight: not a px length, ignored
      'bold': 'typography.bold',
    });
    expect(t.colors).toEqual({ 'colors.primary': '#2563eb', 'colors.danger': '#dc2626' });
    expect(t.spacing).toEqual({ 'spacing.md': 16, 'spacing.sm': 8 });
    expect(t.fontSizes).toEqual({ 'typography.sm': 14 });
    expect(t.radii).toEqual({ 'radius.sm': 4 });
  });
});

describe('tokensFromConfig: rem/em and skipped entries', () => {
  afterEach(() => vi.restoreAllMocks());

  it('converts rem and em lengths at the default 16px root, so a 24px value matches 1.5rem', () => {
    const t = tokensFromConfig({ '1.5rem': 'spacing.lg', '0.5em': 'spacing.xs', '1.25rem': 'typography.lg', '0.25rem': 'radius.sm' });
    expect(t.spacing).toEqual({ 'spacing.lg': 24, 'spacing.xs': 8 });
    expect(t.fontSizes).toEqual({ 'typography.lg': 20 });
    expect(t.radii).toEqual({ 'radius.sm': 4 });
  });

  it('warns about colour and length tokens it cannot read, but stays quiet about other groups', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    tokensFromConfig({ 'oklch(60% 0.2 250)': 'colors.brand', '50%': 'radius.pill', '0 1px 2px #000': 'shadows.sm', '#fff': 'colors.white' });
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0][0]);
    expect(message).toContain('colors.brand');
    expect(message).toContain('radius.pill');
    expect(message).not.toContain('shadows.sm');
  });

  it('does not warn when every entry is usable', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    tokensFromConfig({ '#fff': 'colors.white', '8px': 'spacing.sm' });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('tokensFromConfig: one name, several values', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps the first value for a name and warns about the one it ignored', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = tokensFromConfig({ '8px': 'spacing.sm', '10px': 'spacing.sm', '#2563eb': 'colors.primary', '#1d4ed8': 'colors.primary' });
    expect(t.spacing).toEqual({ 'spacing.sm': 8 });
    expect(t.colors).toEqual({ 'colors.primary': '#2563eb' });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('spacing.sm');
    expect(String(warn.mock.calls[0][0])).toContain('colors.primary');
  });

  it('does not warn when different spellings give the same value', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = tokensFromConfig({ '#fff': 'colors.white', '#ffffff': 'colors.white', '8px': 'spacing.sm', '0.5rem': 'spacing.sm' });
    expect(t.colors).toEqual({ 'colors.white': '#ffffff' });
    expect(t.spacing).toEqual({ 'spacing.sm': 8 });
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps a translucent colour as written instead of flattening it to its opaque hex', () => {
    const t = tokensFromConfig({ 'rgba(0, 0, 0, 0.1)': 'colors.shadow', '#2563EB': 'colors.primary' });
    expect(t.colors['colors.shadow']).toBe('rgba(0, 0, 0, 0.1)'); // not '#000000'
    expect(t.colors['colors.primary']).toBe('#2563eb'); // opaque ones are still normalised
  });
});

