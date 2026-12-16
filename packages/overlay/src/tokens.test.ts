import { describe, it, expect } from 'vitest';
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
