import { describe, it, expect, afterEach } from 'vitest';
import { restoreStyle } from './preview-style.js';

afterEach(() => {
  document.body.innerHTML = '';
});

function element(style?: string): HTMLElement {
  const el = document.createElement('div');
  if (style !== undefined) el.setAttribute('style', style);
  document.body.appendChild(el);
  return el;
}

/** What the preview does: write !important values, remember the attribute it left. */
function preview(el: HTMLElement, fixes: Record<string, string>): string | null {
  for (const [prop, value] of Object.entries(fixes)) el.style.setProperty(prop, value, 'important');
  return el.getAttribute('style');
}

describe('restoreStyle', () => {
  it('puts the attribute back verbatim when nothing else touched it', () => {
    const el = element('color: red;  padding-left: 17px');
    const original = el.getAttribute('style');
    const applied = preview(el, { 'padding-left': '16px' });
    restoreStyle(el, original, applied);
    expect(el.getAttribute('style')).toBe(original);
  });

  it('removes the attribute again when the element had none', () => {
    const el = element();
    const applied = preview(el, { 'padding-left': '16px' });
    restoreStyle(el, null, applied);
    expect(el.hasAttribute('style')).toBe(false);
  });

  it('keeps a property the app changed while the preview was showing', () => {
    const el = element('padding-left: 17px');
    const original = el.getAttribute('style');
    const applied = preview(el, { 'padding-left': '16px' });
    el.style.marginTop = '5px'; // the app moves it while you hover
    restoreStyle(el, original, applied);
    expect(el.style.paddingLeft).toBe('17px'); // preview gone
    expect(el.style.marginTop).toBe('5px'); // the app's update survives
  });

  it('lets the app win on a property the preview also overrode', () => {
    const el = element('padding-left: 17px');
    const original = el.getAttribute('style');
    const applied = preview(el, { 'padding-left': '16px' });
    el.style.paddingLeft = '30px'; // the app set it again while previewing
    restoreStyle(el, original, applied);
    expect(el.style.paddingLeft).toBe('30px');
  });

  it('keeps an app removal: a property the app cleared stays cleared', () => {
    const el = element('color: red; padding-left: 17px');
    const original = el.getAttribute('style');
    const applied = preview(el, { 'padding-left': '16px' });
    el.style.removeProperty('color');
    restoreStyle(el, original, applied);
    expect(el.style.color).toBe('');
    expect(el.style.paddingLeft).toBe('17px');
  });

  it('keeps longhands the shorthand preview would have dropped', () => {
    const el = element('border-top-color: red');
    const original = el.getAttribute('style');
    const applied = preview(el, { 'border-color': 'blue' });
    restoreStyle(el, original, applied);
    expect(el.getAttribute('style')).toBe(original);
  });
});
