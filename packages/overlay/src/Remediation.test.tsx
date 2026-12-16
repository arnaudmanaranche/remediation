import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { Remediation } from './Remediation.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Root[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  // Unmount before clearing the DOM so no React root leaks between tests.
  await act(async () => mounted.splice(0).forEach((root) => root.unmount()));
  document.body.innerHTML = '';
});

async function render() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted.push(root);
  await act(async () => root.render(<Remediation />));
  return container;
}

describe('<Remediation />', () => {
  it('renders its marker element outside production', async () => {
    const container = await render();
    expect(container.querySelector('[data-remediation-overlay]')).not.toBeNull();
  });

  it('renders nothing when NODE_ENV is production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const container = await render();
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when only import.meta.env.PROD is set (Vite app builds)', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('PROD', true);
    const container = await render();
    expect(container.innerHTML).toBe('');
  });
});
