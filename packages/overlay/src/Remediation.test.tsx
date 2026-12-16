import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { Remediation } from './Remediation.js';
import { tokensFromConfig } from './tokens.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tokens = tokensFromConfig({ '#2563eb': 'colors.primary', '16px': 'spacing.md', '8px': 'spacing.sm' });
const mounted: Root[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  // Unmount before clearing the DOM so no React root leaks between tests.
  await act(async () => mounted.splice(0).forEach((root) => root.unmount()));
  document.body.innerHTML = '';
});

async function render(app: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted.push(root);
  await act(async () => root.render(app));
  return container;
}

describe('<Remediation />', () => {
  it('shows a drift count and lists off-token elements with the nearest token', async () => {
    const container = await render(
      <>
        <button className="cta" style={{ padding: '17px', color: '#2563eb' }}>buy</button>
        <p style={{ padding: '16px' }}>fine</p>
        <Remediation tokens={tokens} defaultOpen />
      </>
    );
    const text = container.querySelector('[data-remediation-overlay]')!.textContent!;
    expect(text).toContain('4 drifts in 1 element');
    expect(text).toContain('button.cta');
    expect(text).toContain('padding-left');
    expect(text).toContain('17px');
    expect(text).toContain('spacing.md');
  });

  it('says so when there is no drift', async () => {
    const container = await render(
      <>
        <p style={{ padding: '16px' }}>fine</p>
        <Remediation tokens={tokens} defaultOpen />
      </>
    );
    expect(container.querySelector('[data-remediation-overlay]')!.textContent).toContain('no drift');
  });

  it('rescans when the DOM changes', async () => {
    const container = await render(
      <>
        <div id="host" />
        <Remediation tokens={tokens} />
      </>
    );
    expect(container.querySelector('[data-remediation-overlay]')!.textContent).toContain('no drift');

    const el = document.createElement('div');
    el.style.padding = '17px';
    container.querySelector('#host')!.appendChild(el);
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });

    expect(container.querySelector('[data-remediation-overlay]')!.textContent).toContain('4 drifts');
  });

  it('renders nothing when NODE_ENV is production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const container = await render(<Remediation tokens={tokens} />);
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when only import.meta.env.PROD is set (Vite app builds)', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('PROD', true);
    const container = await render(<Remediation tokens={tokens} />);
    expect(container.innerHTML).toBe('');
  });
});
