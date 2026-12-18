// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { Remediation } from './Remediation.js';
import { tokensFromConfig } from './tokens.js';

// A real server has no `window` or `document`: the first render must not touch them.
describe('<Remediation /> on the server', () => {
  it('renders without a window (no ReferenceError before the client-only page layer mounts)', () => {
    expect(typeof window).toBe('undefined');
    const html = renderToString(<Remediation tokens={tokensFromConfig({ '16px': 'spacing.md' })} />);
    expect(html).toContain('data-remediation-overlay');
    expect(html).not.toContain('class="rem-root rem-layer"'); // the portalled page layer is client-only (the CSS text mentions .rem-layer)
  });
});
