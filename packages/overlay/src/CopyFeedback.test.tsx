import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { Remediation } from './Remediation.js';
import { tokensFromConfig } from './tokens.js';

// Its own file: fake timers must not leak into the other tests' real timers (vitest isolates files).
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tokens = tokensFromConfig({ '16px': 'spacing.md' });
const mounted: Root[] = [];

afterEach(async () => {
  vi.useRealTimers();
  delete (navigator as { clipboard?: unknown }).clipboard;
  await act(async () => mounted.splice(0).forEach((root) => root.unmount()));
  document.body.innerHTML = '';
});

describe('copy feedback timing', () => {
  it('restarts the countdown when the same row is copied again, so an earlier copy cannot clear the newer confirmation', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    mounted.push(root);
    await act(async () =>
      root.render(
        <>
          <p style={{ padding: '17px' }}>drifts</p>
          <Remediation tokens={tokens} defaultOpen />
        </>
      )
    );
    const button = () => container.querySelector<HTMLElement>('.rem-copy')!;

    vi.useFakeTimers();
    await act(async () => button().click()); // t=0: "Copied" until t=1600
    await act(async () => void vi.advanceTimersByTime(1000));
    await act(async () => button().click()); // t=1000: now until t=2600
    await act(async () => void vi.advanceTimersByTime(1000)); // t=2000: the first copy's timeout has passed
    expect(button().textContent).toBe('Copied');
    await act(async () => void vi.advanceTimersByTime(700)); // t=2700
    expect(button().textContent).toBe('Copy fix prompt');
  });
});
