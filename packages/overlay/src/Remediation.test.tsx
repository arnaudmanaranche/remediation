import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { act } from 'react';
import { IssueRow, Remediation } from './Remediation.js';
import { tokensFromConfig } from './tokens.js';
import { OVERLAY_CSS } from './styles.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tokens = tokensFromConfig({ '#2563eb': 'colors.primary', '16px': 'spacing.md', '8px': 'spacing.sm' });
const mounted: Root[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks(); // spies are restored even when an assertion fails before a test's own cleanup
  // Unmount before clearing the DOM so no React root leaks between tests.
  await act(async () => mounted.splice(0).forEach((root) => root.unmount()));
  document.body.innerHTML = '';
  document.head.querySelectorAll('style').forEach((s) => s.remove()); // sheets a test added, even if it failed halfway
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
    expect(text).toContain('1 finding');
    expect(text).toContain('1 finding in 1 element');
    expect(text).toContain('button.cta');
    expect(text).toContain('padding-left');
    expect(text).toContain('17px');
    expect(text).toContain('spacing.md');
  });

  describe('copy fix prompt', () => {
    const setClipboard = (value: unknown) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value });
    afterEach(() => {
      delete (navigator as { clipboard?: unknown }).clipboard;
    });
    const renderDrift = () =>
      render(
        <>
          <p style={{ padding: '17px' }}>drifts</p>
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
    const copyButton = (c: HTMLElement) => c.querySelector<HTMLElement>('.rem-copy')!;

    it('confirms a successful copy', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard({ writeText });
      const container = await renderDrift();
      await act(async () => copyButton(container).click());
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Fix design-token drift'));
      expect(copyButton(container).textContent).toBe('Copied');
    });

    it('says so when the clipboard refuses the write, instead of an unhandled rejection', async () => {
      setClipboard({ writeText: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')) });
      const container = await renderDrift();
      await act(async () => copyButton(container).click());
      expect(copyButton(container).textContent).toBe('Couldn’t copy');
    });

    it('says so when there is no clipboard at all (insecure context)', async () => {
      const container = await renderDrift();
      await act(async () => copyButton(container).click());
      expect(copyButton(container).textContent).toBe('Couldn’t copy');
    });
  });

  it('says so when there is no drift', async () => {
    const container = await render(
      <>
        <p style={{ padding: '16px' }}>fine</p>
        <Remediation tokens={tokens} defaultOpen />
      </>
    );
    expect(container.querySelector('[data-remediation-overlay]')!.textContent).toContain('No drift');
  });

  it('rescans when the DOM changes', async () => {
    const container = await render(
      <>
        <div id="host" />
        <Remediation tokens={tokens} />
      </>
    );
    expect(container.querySelector('[data-remediation-overlay]')!.textContent).toContain('No drift');

    const el = document.createElement('div');
    el.style.padding = '17px';
    container.querySelector('#host')!.appendChild(el);
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });

    expect(container.querySelector('[data-remediation-overlay]')!.textContent).toContain('1 finding');
  });

  it('rescans when <html> itself changes, not only <body> and below', async () => {
    const container = await render(<Remediation tokens={tokens} />);
    const text = () => container.querySelector('[data-remediation-overlay]')!.textContent!;
    expect(text()).toContain('No drift');
    try {
      document.documentElement.style.paddingLeft = '17px';
      await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
      expect(text()).not.toContain('No drift');
    } finally {
      document.documentElement.removeAttribute('style');
    }
  });

  it('rescans when a stylesheet changes, as a dev server does when it hot-swaps CSS', async () => {
    const container = await render(<p>text</p>);
    const overlay = await render(<Remediation tokens={tokens} />);
    const text = () => overlay.querySelector('[data-remediation-overlay]')!.textContent!;
    expect(text()).toContain('No drift');
    const style = document.createElement('style');
    document.head.appendChild(style);
    try {
      await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
      expect(text()).toContain('No drift');
      style.textContent = 'p { padding-left: 17px }'; // rewritten in place
      await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
      expect(text()).not.toContain('No drift');
      expect(container.querySelector('p')).not.toBeNull();
    } finally {
      style.remove(); // even when an assertion fails: the sheet must not reach the next test
    }
  });

  it('rescans when the media of a stylesheet changes, which switches whether it applies', async () => {
    await render(<p>text</p>);
    const overlay = await render(<Remediation tokens={tokens} />);
    const text = () => overlay.querySelector('[data-remediation-overlay]')!.textContent!;
    const style = document.createElement('style');
    style.media = 'print';
    style.textContent = 'p { padding-left: 17px }';
    document.head.appendChild(style);
    try {
      await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
      expect(text()).toContain('No drift'); // a print-only sheet does not apply to the screen
      style.media = 'all';
      await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
      expect(text()).not.toContain('No drift');
    } finally {
      style.remove();
    }
  });

  it('rescans when a theme attribute switches the styles', async () => {
    await render(<p>text</p>);
    const overlay = await render(<Remediation tokens={tokens} />);
    const text = () => overlay.querySelector('[data-remediation-overlay]')!.textContent!;
    const style = document.createElement('style');
    style.textContent = '[data-theme="loud"] p { padding-left: 17px }';
    document.head.appendChild(style);
    try {
      await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
      expect(text()).toContain('No drift');
      document.body.setAttribute('data-theme', 'loud');
      await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
      expect(text()).not.toContain('No drift');
    } finally {
      document.body.removeAttribute('data-theme');
      style.remove();
    }
  });

  it('exposes the toggle state and closes the panel on Escape, returning focus to the toggle', async () => {
    const container = await render(
      <>
        <p style={{ padding: '17px' }}>drift</p>
        <Remediation tokens={tokens} defaultOpen />
      </>
    );
    const pill = container.querySelector<HTMLButtonElement>('.rem-pill')!;
    expect(pill.getAttribute('aria-expanded')).toBe('true');
    expect(pill.getAttribute('aria-controls')).toBe(container.querySelector('.rem-panel')!.id);

    const copy = container.querySelector<HTMLElement>('.rem-copy')!;
    copy.focus(); // keyboard focus is inside the panel
    await act(async () => {
      copy.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(container.querySelector('.rem-panel')).toBeNull();
    expect(pill.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(pill);
  });

  it('closes on Escape from a host-page control too, without taking focus from it', async () => {
    const container = await render(
      <>
        <input id="host-input" style={{ padding: '17px' }} />
        <Remediation tokens={tokens} defaultOpen />
      </>
    );
    const input = container.querySelector<HTMLInputElement>('#host-input')!;
    input.focus();
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('.rem-panel')).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('returns focus to the toggle on Escape from a page number too (it lives outside the panel)', async () => {
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 10, y: 10, left: 10, top: 10, right: 110, bottom: 40, width: 100, height: 30, toJSON: () => ({}),
    });
    const container = await render(
      <>
        <p style={{ padding: '17px' }}>one</p>
        <Remediation tokens={tokens} defaultOpen />
      </>
    );
    const badge = document.querySelector<HTMLElement>('.rem-badge')!;
    badge.focus();
    expect(document.activeElement).toBe(badge);
    await act(async () => {
      badge.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('.rem-panel')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector('.rem-pill'));
    rect.mockRestore();
  });

  it('lets each overlay handle its own Escape when two are on the page', async () => {
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 10, y: 10, left: 10, top: 10, right: 110, bottom: 40, width: 100, height: 30, toJSON: () => ({}),
    });
    const container = await render(
      <>
        <p style={{ padding: '17px' }}>one</p>
        <Remediation tokens={tokens} defaultOpen />
        <Remediation tokens={tokens} defaultOpen />
      </>
    );
    const pills = () => container.querySelectorAll('.rem-pill');
    expect(container.querySelectorAll('.rem-panel')).toHaveLength(2);
    const firstCopy = container.querySelectorAll<HTMLElement>('.rem-panel')[0].querySelector<HTMLElement>('.rem-copy')!;
    firstCopy.focus();
    await act(async () => {
      firstCopy.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelectorAll('.rem-panel')).toHaveLength(1); // only the first closed
    expect(document.activeElement).toBe(pills()[0]); // and focus went to its own pill
    rect.mockRestore();
  });

  it('still closes on Escape when focus is on a closed sibling overlay (which has no listener)', async () => {
    const container = await render(
      <>
        <Remediation tokens={tokens} defaultOpen />
        <Remediation tokens={tokens} />
      </>
    );
    const pills = container.querySelectorAll<HTMLElement>('.rem-pill');
    expect(container.querySelectorAll('.rem-panel')).toHaveLength(1);
    pills[1].focus(); // the closed one
    await act(async () => {
      pills[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelectorAll('.rem-panel')).toHaveLength(0);
  });

  it('leaves Escape alone when the host page already handled it', async () => {
    const container = await render(
      <>
        <input id="host-input" style={{ padding: '17px' }} />
        <Remediation tokens={tokens} defaultOpen />
      </>
    );
    const input = container.querySelector<HTMLInputElement>('#host-input')!;
    input.addEventListener('keydown', (e) => e.preventDefault()); // e.g. the host's own modal consumed it
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(container.querySelector('.rem-panel')).not.toBeNull();
  });

  describe('numbers on the page', () => {
    // jsdom has no layout (every box is 0x0, which the overlay skips), so give elements a size.
    const withLayout = () =>
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        x: 10, y: 10, left: 10, top: 10, right: 110, bottom: 40, width: 100, height: 30, toJSON: () => ({}),
      });
    const mouse = (el: Element, type: 'mouseover' | 'mouseout') =>
      act(async () => { el.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: type === 'mouseout' ? document.body : null })); });

    it('numbers every flagged element on the page with the same number as its panel row, no outlines at rest', async () => {
      const rect = withLayout();
      const container = await render(
        <>
          <p style={{ padding: '17px' }}>one</p>
          <p style={{ padding: '16px' }}>fine</p>
          <p style={{ padding: '19px' }}>two</p>
          <Remediation tokens={tokens} appearance="dark" defaultOpen />
        </>
      );
      expect(container.querySelector('.rem-root')!.getAttribute('data-appearance')).toBe('dark');

      const badges = Array.from(document.querySelectorAll('.rem-badge'));
      expect(badges.map((b) => b.textContent)).toEqual(['1', '2']);
      expect(badges[0].getAttribute('aria-label')).toMatch(/^Finding 1: .*Show details$/);
      expect(badges[0].getAttribute('tabindex')).toBe('-1');
      expect(Array.from(container.querySelectorAll('.rem-num')).map((n) => n.textContent)).toEqual(['1', '2']);
      expect(document.querySelector('.rem-pin')).toBeNull();
    });

    it('links a panel row and its page number: hovering either activates both, and only the active one is outlined', async () => {
      const rect = withLayout();
      const container = await render(
        <>
          <p style={{ padding: '17px' }}>one</p>
          <p style={{ padding: '19px' }}>two</p>
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
      const [badge1, badge2] = Array.from(document.querySelectorAll<HTMLElement>('.rem-badge'));
      const [row1] = Array.from(container.querySelectorAll('.rem-row'));

      await mouse(row1, 'mouseover');
      expect(badge1.dataset.active).toBe('true');
      expect(badge2.dataset.active).toBe('false');
      expect(document.querySelectorAll('.rem-pin')).toHaveLength(1);
      await mouse(row1, 'mouseout');
      expect(document.querySelector('.rem-pin')).toBeNull();

      await mouse(badge2, 'mouseover');
      expect(container.querySelectorAll('.rem-row')[1].getAttribute('data-active')).toBe('true');
      expect(document.querySelectorAll('.rem-pin')).toHaveLength(1);
      await mouse(badge2, 'mouseout');
      expect(document.querySelector('.rem-pin')).toBeNull();
    });

    it('keeps a focused row active when the pointer leaves a page number', async () => {
      withLayout();
      const container = await render(
        <>
          <p style={{ padding: '17px' }}>one</p>
          <p style={{ padding: '19px' }}>two</p>
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
      const [badge1, badge2] = Array.from(document.querySelectorAll<HTMLElement>('.rem-badge'));
      const [row1] = Array.from(container.querySelectorAll('.rem-row'));

      await act(async () => { row1.querySelector<HTMLElement>('.rem-copy')!.focus(); }); // the row's real focusable control
      expect(document.activeElement).toBe(row1.querySelector('.rem-copy'));
      expect(badge1.dataset.active).toBe('true');
      await mouse(badge2, 'mouseover');
      expect(badge1.dataset.active).toBe('false'); // the pointer's target takes over while it is on it
      await mouse(badge2, 'mouseout');
      expect(badge1.dataset.active).toBe('true'); // and the focused row is highlighted again
      expect(badge2.dataset.active).toBe('false');
    });

    it('moves a number when the page shifts under it without changing the findings', async () => {
      let shift = 0; // the layer's own origin stays put; the page content moves
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const top = this.classList.contains('rem-layer') ? 0 : 10 + shift;
        return { x: 10, y: top, left: 10, top, right: 110, bottom: top + 30, width: 100, height: 30, toJSON: () => ({}) } as DOMRect;
      });
      await render(
        <>
          <p style={{ padding: '17px' }}>one</p>
          <Remediation tokens={tokens} />
        </>
      );
      const badge = () => document.querySelector<HTMLElement>('.rem-badge')!;
      const before = badge().style.top;
      shift = 300;
      await act(async () => { document.body.appendChild(document.createElement('i')); }); // content inserted above: same drift, new position
      await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
      expect(badge().style.top).not.toBe(before);
    });

    it('moves a number when the page is resized by something that is not a DOM change (an image loading)', async () => {
      let notify: () => void = () => {};
      vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { notify = cb; } observe() {} disconnect() {} });
      let shift = 0;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const top = this.classList.contains('rem-layer') ? 0 : 10 + shift;
        return { x: 10, y: top, left: 10, top, right: 110, bottom: top + 30, width: 100, height: 30, toJSON: () => ({}) } as DOMRect;
      });
      try {
        await render(
          <>
            <p style={{ padding: '17px' }}>one</p>
            <Remediation tokens={tokens} />
          </>
        );
        const before = document.querySelector<HTMLElement>('.rem-badge')!.style.top;
        shift = 300;
        await act(async () => { notify(); await new Promise((r) => setTimeout(r, 50)); });
        expect(document.querySelector<HTMLElement>('.rem-badge')!.style.top).not.toBe(before);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('lives in the document layer (so the browser scrolls it with the page), outside the app tree and not scanned', async () => {
      const rect = withLayout();
      const container = await render(
        <>
          <p style={{ padding: '17px' }}>one</p>
          <Remediation tokens={tokens} />
        </>
      );
      const layer = document.querySelector<HTMLElement>('.rem-layer')!;
      expect(layer.parentElement).toBe(document.body);
      expect(container.contains(layer)).toBe(false);
      expect(layer.hasAttribute('data-remediation-overlay')).toBe(true); // the scanner skips it
      expect(layer.querySelector('.rem-badge')).not.toBeNull();
    });

    it('positions numbers relative to the page layer from the first paint, even when the page loaded scrolled', async () => {
      // The page is scrolled 300px, so the document layer's own rect sits at top: -300. The layer only
      // exists after the client mount, so the first measuring render must wait for it.
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const layer = this.classList.contains('rem-layer'); // the layer starts at the document origin
        const [left, top] = layer ? [0, -300] : [20, 100];
        return { x: left, y: top, left, top, right: left + 100, bottom: top + 30, width: 100, height: 30, toJSON: () => ({}) } as DOMRect;
      });
      await render(
        <>
          <p style={{ padding: '17px' }}>one</p>
          <Remediation tokens={tokens} />
        </>
      );
      const badge = document.querySelector<HTMLElement>('.rem-badge')!;
      expect(badge.style.top).toBe('392px'); // (100 - (-300)) in layer coordinates, hung 8px above the element
      expect(badge.style.left).toBe('12px'); // 20 - 0, hung 8px left
    });

    it('hides the numbers with the switch', async () => {
      const rect = withLayout();
      const container = await render(
        <>
          <p style={{ padding: '17px' }}>one</p>
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
      expect(document.querySelector('.rem-badge')).not.toBeNull();
      await act(async () => { container.querySelector<HTMLInputElement>('.rem-switch input')!.click(); });
      expect(document.querySelector('.rem-badge')).toBeNull();
    });
  });

  describe('grouping identical findings', () => {
    const withLayout = () =>
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        x: 10, y: 10, left: 10, top: 10, right: 110, bottom: 40, width: 100, height: 30, toJSON: () => ({}),
      });
    const mouse = (el: Element, type: 'mouseover' | 'mouseout') =>
      act(async () => { el.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: type === 'mouseout' ? document.body : null })); });
    const list = (
      <>
        <ul>
          {[1, 2, 3].map((n) => (
            <li key={n} className="item" style={{ paddingLeft: '17px' }}>item {n}</li>
          ))}
        </ul>
        <p style={{ paddingLeft: '19px' }}>odd one out</p>
        <Remediation tokens={tokens} defaultOpen />
      </>
    );

    it('shows identical drift once: one row, one shared number on every member, a count in the header and pill', async () => {
      const rect = withLayout();
      const container = await render(list);

      expect(container.querySelectorAll('.rem-row')).toHaveLength(2);
      expect(Array.from(document.querySelectorAll('.rem-badge')).map((b) => b.textContent)).toEqual(['1', '1', '1', '2']);
      const text = container.querySelector('[data-remediation-overlay]')!.textContent!;
      expect(text).toContain('2 findings in 4 elements');
      expect(container.querySelector('.rem-pill')!.textContent).toBe('2 findings');
      expect(container.querySelector('.rem-row')!.textContent).toContain('li.item ×3');
      expect(container.querySelector('.rem-row')!.textContent).toContain('3 elements');
      rect.mockRestore();
    });

    it('says how many owning components it leaves out when the elements are one kind but the components are many', async () => {
      const A = () => <li className="item" style={{ paddingLeft: '17px' }}>a</li>;
      const B = () => <li className="item" style={{ paddingLeft: '17px' }}>b</li>;
      const C = () => <li className="item" style={{ paddingLeft: '17px' }}>c</li>;
      const D = () => <li className="item" style={{ paddingLeft: '17px' }}>d</li>;
      const container = await render(
        <>
          <ul><A /><B /><C /><D /></ul>
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
      const text = container.querySelector('.rem-row .rem-name')!.textContent!;
      expect(text).toContain('in A, B +2 more');
      expect(text).toContain('4 elements');
    });

    it('lights up every member when the row (or any of its numbers) is active', async () => {
      const rect = withLayout();
      const container = await render(list);
      const badges = Array.from(document.querySelectorAll<HTMLElement>('.rem-badge'));

      await mouse(container.querySelector('.rem-row')!, 'mouseover');
      expect(badges.map((b) => b.dataset.active)).toEqual(['true', 'true', 'true', 'false']);
      expect(document.querySelectorAll('.rem-pin')).toHaveLength(3);
      await mouse(container.querySelector('.rem-row')!, 'mouseout');
      expect(document.querySelector('.rem-pin')).toBeNull();

      await mouse(badges[1], 'mouseover'); // any member's number activates the whole finding
      expect(container.querySelectorAll('.rem-row')[0].getAttribute('data-active')).toBe('true');
      expect(document.querySelectorAll('.rem-pin')).toHaveLength(3);
      rect.mockRestore();
    });

    it('previews the token on every member and restores each one verbatim', async () => {
      const container = await render(list);
      const items = Array.from(container.querySelectorAll<HTMLElement>('li.item'));
      const before = items.map((el) => el.getAttribute('style'));
      const row = container.querySelector('.rem-row')!;

      await mouse(row, 'mouseover');
      expect(items.map((el) => el.style.getPropertyValue('padding-left'))).toEqual(['16px', '16px', '16px']);
      await mouse(row, 'mouseout');
      expect(items.map((el) => el.getAttribute('style'))).toEqual(before);
    });

    it('lists the members on request, and targets a single one when hovered', async () => {
      const rect = withLayout();
      const container = await render(list);
      expect(container.querySelector('.rem-members')).toBeNull();

      await act(async () => { container.querySelector<HTMLElement>('.rem-more-toggle')!.click(); });
      const members = Array.from(container.querySelectorAll('.rem-member'));
      expect(members).toHaveLength(3);

      await mouse(members[1], 'mouseover');
      expect(document.querySelectorAll('.rem-pin')).toHaveLength(1); // just that element
      rect.mockRestore();
    });

    it('lets keyboard users target one member: focus does what hover does', async () => {
      const rect = withLayout();
      const container = await render(list);
      await act(async () => { container.querySelector<HTMLElement>('.rem-more-toggle')!.click(); });
      const members = Array.from(container.querySelectorAll<HTMLElement>('.rem-member'));
      expect(members.every((m) => m.tabIndex === 0)).toBe(true);

      await act(async () => { members[1].focus(); });
      expect(document.activeElement).toBe(members[1]);
      expect(document.querySelectorAll('.rem-pin')).toHaveLength(1); // just that element, not all three

      await act(async () => { members[2].focus(); }); // moving between members retargets without dropping the row
      expect(document.querySelectorAll('.rem-pin')).toHaveLength(1);
      expect(container.querySelector('.rem-row')!.getAttribute('data-active')).toBe('true');

      await act(async () => { members[2].blur(); });
      expect(document.querySelector('.rem-pin')).toBeNull();
      expect(container.querySelector('.rem-row')!.getAttribute('data-active')).toBe('false');
      rect.mockRestore();
    });

    it('ties the members toggle to the list it opens, with ids unique per overlay', async () => {
      const container = await render(list);
      const toggle = container.querySelector<HTMLElement>('.rem-more-toggle')!;
      const id = toggle.getAttribute('aria-controls')!;
      expect(id).toBeTruthy();
      await act(async () => { toggle.click(); });
      expect(container.querySelector('.rem-members')!.id).toBe(id);
      expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
    });

    it('counts hidden places, not hidden names, in "+N more"', async () => {
      // Seven components with two elements each (distinct element labels, so the row names components): two are shown,
      // five names hidden, but they stand for ten places.
      const names = ['Aa', 'Bb', 'Cc', 'Dd', 'Ee', 'Ff', 'Gg'];
      const parts = names.map((name) => ({ [name]: () => <div className={`cell-${name}`} style={{ paddingLeft: '17px' }}>x</div> })[name]);
      const container = await render(
        <>
          {parts.map((Part, i) => (
            <div key={i}>
              <Part />
              <Part />
            </div>
          ))}
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
      const text = container.querySelector('.rem-row .rem-name')!.textContent!;
      expect(text).toContain('14 elements');
      expect(text).toContain('+10 more');
      expect(text).not.toContain('+5 more');
    });

    it('numbers the first member that is on screen, not one far below the window', async () => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const top = this.id === 'far' ? 5000 : this.classList.contains('rem-layer') ? 0 : 40;
        return { x: 10, y: top, left: 10, top, right: 110, bottom: top + 30, width: 100, height: 30, toJSON: () => ({}) } as DOMRect;
      });
      await render(
        <>
          <p id="far" style={{ padding: '17px' }}>far below</p>
          <p id="near" style={{ padding: '17px' }}>in view</p>
          <Remediation tokens={tokens} />
        </>
      );
      const [far, near] = Array.from(document.querySelectorAll<HTMLElement>('.rem-badge'));
      expect(far.dataset.repeat).toBe('true'); // the one off-screen is the quiet dot
      expect(near.dataset.repeat).toBe('false'); // the visible one carries the number
    });

    it('numbers a finding once; its other members are quiet dots until it is active', async () => {
      const rect = withLayout();
      const container = await render(list);
      const badges = Array.from(document.querySelectorAll<HTMLElement>('.rem-badge'));
      expect(badges.map((b) => b.dataset.repeat)).toEqual(['false', 'true', 'true', 'false']);
      // one control per finding, not one per element: a dot is decorative and not a button, so it is neither announced nor focusable
      expect(badges.map((b) => b.tagName)).toEqual(['BUTTON', 'SPAN', 'SPAN', 'BUTTON']);
      expect(badges.map((b) => b.getAttribute('aria-hidden'))).toEqual([null, 'true', 'true', null]);
      expect(badges.map((b) => b.hasAttribute('tabindex'))).toEqual([true, false, false, true]);

      await mouse(container.querySelector('.rem-row')!, 'mouseover'); // active: every member shows the number (CSS keys off data-active)
      expect(badges.slice(0, 3).map((b) => b.dataset.active)).toEqual(['true', 'true', 'true']);
      rect.mockRestore();
    });

    it('does not offer a members list for a finding with a single element', async () => {
      const container = await render(list);
      expect(container.querySelectorAll('.rem-more-toggle')).toHaveLength(1); // only the group of three
    });
  });

  describe('layers', () => {
    it('puts numbers for fixed/sticky elements in the viewport layer and the rest in the document layer, clamped off the edge', async () => {
      const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 30, width: 100, height: 30, toJSON: () => ({}),
      });
      await render(
        <>
          <div id="toast" style={{ position: 'fixed', paddingLeft: '17px' }}>saved</div>
          <p style={{ paddingLeft: '19px' }}>content</p>
          <Remediation tokens={tokens} />
        </>
      );
      const fixedBadge = document.querySelector<HTMLElement>('.rem-pinlayer .rem-badge');
      const pageBadge = document.querySelector<HTMLElement>('.rem-layer .rem-badge');
      expect(fixedBadge).not.toBeNull();
      expect(pageBadge).not.toBeNull();
      expect(document.querySelectorAll('.rem-badge')).toHaveLength(2);
      expect(fixedBadge!.style.position).toBe('fixed');
      expect(fixedBadge!.style.left).toBe('2px'); // box at x=0 would put it at -8: kept on screen
      expect(fixedBadge!.style.top).toBe('2px');
      expect(pageBadge!.style.left).toBe('12px'); // same corner: slid past the fixed one's number, not drawn over it
      expect(pageBadge!.style.top).toBe('2px');
      rect.mockRestore();
    });

    it('gives no number to a sticky element that is entirely outside the window (a footer further down)', async () => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const top = this.id === 'footer' ? 3000 : 10;
        return { x: 0, y: top, left: 0, top, right: 100, bottom: top + 30, width: 100, height: 30, toJSON: () => ({}) } as DOMRect;
      });
      await render(
        <>
          <div id="footer" style={{ position: 'sticky', bottom: 0, paddingLeft: '17px' }}>footer</div>
          <div id="bar" style={{ position: 'sticky', top: 0, paddingLeft: '19px' }}>bar</div>
          <Remediation tokens={tokens} />
        </>
      );
      expect(document.querySelectorAll('.rem-pinlayer .rem-badge')).toHaveLength(1); // the bar, not the footer
    });

    it('keeps a page number off the number of a sticky bar next to it (the two layers are placed together)', async () => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const own = this.classList.contains('rem-layer'); // the layer sits at the origin; every flagged element has the same corner
        const [left, top] = own ? [0, 0] : [100, 50];
        return { x: left, y: top, left, top, right: left + 100, bottom: top + 30, width: 100, height: 30, toJSON: () => ({}) } as DOMRect;
      });
      await render(
        <>
          <div style={{ position: 'sticky', top: 0, paddingLeft: '17px' }}>bar</div>
          <p style={{ paddingLeft: '19px' }}>content</p>
          <Remediation tokens={tokens} />
        </>
      );
      const [pinned, page] = ['.rem-pinlayer .rem-badge', '.rem-layer .rem-badge'].map((s) => document.querySelector<HTMLElement>(s)!);
      const at = (b: HTMLElement) => ({ x: parseFloat(b.style.left), y: parseFloat(b.style.top) });
      const [a, b] = [at(pinned), at(page)];
      expect(Math.abs(a.x - b.x) >= 18 || Math.abs(a.y - b.y) >= 18).toBe(true); // not on top of each other
    });

    it('keeps a number for an element in the far corner inside the window, not just off the top-left', async () => {
      const size = (w: number, h: number) => {
        Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
        Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
      };
      size(1000, 600);
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        x: 995, y: 595, left: 995, top: 595, right: 1095, bottom: 625, width: 100, height: 30, toJSON: () => ({}),
      });
      try {
        await render(
          <>
            <div style={{ position: 'fixed', paddingLeft: '17px' }}>corner</div>
            <Remediation tokens={tokens} />
          </>
        );
        const badge = document.querySelector<HTMLElement>('.rem-pinlayer .rem-badge')!;
        // Unclamped it would sit at 987,587 (8px up-left of the visible 5x5 corner), its 18px box hanging off the window.
        expect(badge.style.left).toBe('980px'); // 1000 - 18 - 2
        expect(badge.style.top).toBe('580px'); // 600 - 18 - 2
      } finally {
        size(1024, 768);
      }
    });

    // A sticky element scrolls with the page until it sticks, then stays: it needs the viewport layer too, and so
    // does anything inside a sticky/fixed bar (the ancestor decides, not the element itself).
    it.each([
      ['a sticky element', <div key="s" style={{ position: 'sticky', top: 0, paddingLeft: '17px' }}>bar</div>],
      ['a child of a sticky bar', <header key="h" style={{ position: 'sticky', top: 0 }}><span style={{ paddingLeft: '17px' }}>title</span></header>],
      ['a child of a fixed bar', <header key="f" style={{ position: 'fixed', top: 0 }}><span style={{ paddingLeft: '17px' }}>title</span></header>],
    ])('draws the number for %s in the viewport layer, not the document layer', async (_name, pinned) => {
      const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        x: 40, y: 40, left: 40, top: 40, right: 140, bottom: 70, width: 100, height: 30, toJSON: () => ({}),
      });
      await render(
        <>
          {pinned}
          <Remediation tokens={tokens} />
        </>
      );
      expect(document.querySelectorAll('.rem-pinlayer .rem-badge')).toHaveLength(1);
      expect(document.querySelectorAll('.rem-layer .rem-badge')).toHaveLength(0);
      expect(document.querySelector<HTMLElement>('.rem-pinlayer .rem-badge')!.style.position).toBe('fixed');
      rect.mockRestore();
    });
  });

  describe('previewing a fix on the page', () => {
    const hover = (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    const leave = (el: Element) =>
      act(async () => { el.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); });
    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 400)); });

    it('applies the token while a row is hovered, keeps the drift listed, and restores the style attribute verbatim', async () => {
      const container = await render(
        <>
          <button id="b" style={{ color: '#2563eb', padding: '17px' }}>buy</button>
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
      const button = container.querySelector<HTMLElement>('#b')!;
      const before = button.getAttribute('style');
      const row = container.querySelector('.rem-row')!;

      await hover(row);
      expect(button.style.getPropertyValue('padding-left')).toBe('16px');
      expect(button.style.getPropertyPriority('padding-left')).toBe('important');
      await settle(); // longer than the rescan debounce: the drift must not disappear mid-preview
      expect(container.querySelector('.rem-row')).not.toBeNull();

      await leave(row);
      expect(button.getAttribute('style')).toBe(before);
    });

    it('does not rescan after the overlay unmounts with a change missed during a preview', async () => {
      const container = await render(
        <>
          <button id="b" style={{ color: '#2563eb', padding: '17px' }}>buy</button>
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
      await hover(container.querySelector('.rem-row')!);
      await act(async () => { document.body.appendChild(document.createElement('i')); });
      await settle(); // the rescan fires mid-preview and is held back as a missed change
      const spy = vi.spyOn(window, 'getComputedStyle');
      await act(async () => mounted.pop()!.unmount()); // the preview ends, which schedules the held-back rescan
      await settle();
      expect(spy).not.toHaveBeenCalled();
    });

    it('ends the preview when the panel closes under the pointer (the row never gets a mouseleave)', async () => {
      const container = await render(
        <>
          <button id="b" style={{ color: '#2563eb', padding: '17px' }}>buy</button>
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
      const button = container.querySelector<HTMLElement>('#b')!;
      const before = button.getAttribute('style');
      const row = container.querySelector('.rem-row')!;

      await hover(row);
      expect(button.style.getPropertyValue('padding-left')).toBe('16px');
      await act(async () => {
        row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(container.querySelector('.rem-panel')).toBeNull();
      expect(button.getAttribute('style')).toBe(before); // restored, not left rewritten
    });

    describe('hover and focus together', () => {
      const setup = async () => {
        const container = await render(
          <>
            <button id="b" style={{ color: '#2563ec', padding: '17px' }}>buy</button>
            <Remediation tokens={tokens} defaultOpen />
          </>
        );
        const button = container.querySelector<HTMLElement>('#b')!;
        const row = container.querySelector('.rem-row')!;
        const lines = Array.from(row.querySelectorAll('.rem-issue'));
        return { button, row, lines, copy: row.querySelector<HTMLElement>('.rem-copy')! };
      };
      const previewed = (b: HTMLElement) => ({ color: b.style.color, padding: b.style.paddingLeft });

      it('keeps the preview from a focused control when the pointer leaves the row', async () => {
        const { button, row, copy } = await setup();
        await act(async () => copy.focus());
        await hover(row);
        await leave(row);
        expect(previewed(button).padding).toBe('16px'); // focus still holds the row preview
        await act(async () => copy.blur());
        expect(previewed(button).padding).toBe('17px'); // now both ended
      });

      it('keeps the preview from the pointer when focus leaves the row', async () => {
        const { button, row, copy } = await setup();
        await hover(row);
        await act(async () => copy.focus());
        await act(async () => copy.blur());
        expect(previewed(button).padding).toBe('16px'); // still hovering
        await leave(row);
        expect(previewed(button).padding).toBe('17px');
      });

      it('falls back to the whole row, not to nothing, when the pointer moves from a line back to the row', async () => {
        const { button, row, lines } = await setup();
        const paddingLine = lines.find((li) => li.textContent?.includes('padding-left'))!;
        await hover(row);
        await hover(paddingLine);
        expect(previewed(button).padding).toBe('16px');
        expect(previewed(button).color).toBe('rgb(37, 99, 236)'); // the colour is untouched: only that line is previewed now
        // the pointer moves from the line to the row header: still inside the row
        await act(async () => {
          paddingLine.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: row.querySelector('.rem-row-head') }));
        });
        expect(previewed(button).color).toBe('rgb(37, 99, 235)'); // the row's full preview is back
      });
    });

    it('keeps an inline-style update the app makes while the preview is showing', async () => {
      const container = await render(
        <>
          <button id="b" style={{ color: '#2563eb', padding: '17px' }}>buy</button>
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
      const button = container.querySelector<HTMLElement>('#b')!;
      const row = container.querySelector('.rem-row')!;

      await hover(row);
      expect(button.style.getPropertyValue('padding-left')).toBe('16px'); // previewing
      button.style.marginTop = '5px'; // the app updates the element meanwhile (animation, drag…)
      await leave(row);

      expect(button.style.getPropertyValue('padding-left')).toBe('17px'); // the preview is gone
      expect(button.style.marginTop).toBe('5px'); // the app's change was not reverted
    });

    it('previews only the hovered line, and removes a style attribute that did not exist', async () => {
      // Drift comes from a stylesheet rule, so the element has no inline style attribute at all.
      const sheet = document.createElement('style');
      sheet.textContent = '.x { padding-top: 17px; padding-bottom: 8px }';
      document.head.appendChild(sheet);
      const container = await render(
        <>
          <p id="p" className="x">text</p>
          <Remediation tokens={tokens} defaultOpen />
        </>
      );
      const p = container.querySelector<HTMLElement>('#p')!;
      expect(p.hasAttribute('style')).toBe(false);

      const line = Array.from(container.querySelectorAll('.rem-issue')).find((el) => el.textContent!.includes('padding-top'))!;
      await hover(line);
      expect(p.style.getPropertyValue('padding-top')).toBe('16px');
      expect(p.style.getPropertyValue('padding-bottom')).toBe(''); // other lines untouched

      await leave(line);
      await leave(container.querySelector('.rem-row')!);
      expect(p.hasAttribute('style')).toBe(false);
    });
  });

  it('ships its stylesheet verbatim when rendered to a string (selectors with quotes stay valid)', () => {
    const html = renderToStaticMarkup(<Remediation tokens={tokens} />);
    expect(html).toContain(OVERLAY_CSS);
    expect(OVERLAY_CSS).toContain('"'); // the CSS really has the characters an escaping renderer would break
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

describe('<IssueRow />', () => {
  const withToken = { property: 'padding-left', value: '17px', nearest: { name: 'spacing.md', value: '16px' } };
  const withoutToken = { property: 'padding-left', value: '17px' };

  async function renderRow(issue: typeof withToken | typeof withoutToken, onPreview: (i: unknown) => void) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    mounted.push(root);
    await act(async () => root.render(<ul><IssueRow issue={issue} onPreview={onPreview} /></ul>));
    return container.querySelector('li')!;
  }
  const fire = (el: Element, type: 'mouseover' | 'mouseout') =>
    act(async () => { el.dispatchEvent(new MouseEvent(type, { bubbles: true, relatedTarget: type === 'mouseout' ? document.body : null })); });

  it('previews on hover when there is a suggested token', async () => {
    const onPreview = vi.fn();
    const li = await renderRow(withToken, onPreview);
    await fire(li, 'mouseover');
    expect(onPreview).toHaveBeenLastCalledWith(withToken);
    await fire(li, 'mouseout');
    expect(onPreview).toHaveBeenLastCalledWith(null);
  });

  it('claims no preview, and cannot end the row\'s own, when there is no suggested token', async () => {
    const onPreview = vi.fn();
    const li = await renderRow(withoutToken, onPreview);
    await fire(li, 'mouseover');
    await fire(li, 'mouseout');
    expect(onPreview).not.toHaveBeenCalled();
  });
});
