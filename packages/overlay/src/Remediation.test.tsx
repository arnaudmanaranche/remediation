import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { Remediation } from './Remediation';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.unstubAllEnvs();
  document.body.innerHTML = '';
});

async function render() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<Remediation />));
  return container;
}

describe('<Remediation />', () => {
  it('renders its marker element outside production', async () => {
    const container = await render();
    expect(container.querySelector('[data-remediation-overlay]')).not.toBeNull();
  });

  it('renders nothing in a production build', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const container = await render();
    expect(container.innerHTML).toBe('');
  });
});
