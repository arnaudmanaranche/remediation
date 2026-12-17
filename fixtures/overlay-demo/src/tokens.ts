import type { TokenSet } from 'remediation-overlay';

// The demo's design tokens. A TokenSet (rather than the config's value->name map) because the
// same px value can be a spacing step *and* a radius, which that map cannot express.
export const tokenSet: TokenSet = {
  colors: {
    'colors.primary': '#2563eb',
    'colors.primaryDark': '#1d4ed8',
    'colors.danger': '#dc2626',
    'colors.success': '#16a34a',
    'colors.white': '#ffffff',
    'colors.gray100': '#f4f4f5',
    'colors.gray200': '#e4e4e7',
    'colors.gray500': '#71717a',
    'colors.gray800': '#27272a',
  },
  spacing: { 'spacing.xs': 4, 'spacing.sm': 8, 'spacing.md': 16, 'spacing.lg': 24, 'spacing.xl': 32 },
  fontSizes: { 'typography.sm': 14, 'typography.md': 16, 'typography.lg': 24 },
  radii: { 'radius.sm': 4, 'radius.md': 8 },
};
