import { describe, it, expect } from 'vitest';
import { growRadius } from './radius.js';

describe('growRadius', () => {
  it('grows a plain px radius', () => {
    expect(growRadius('8px', 2)).toBe('10px');
    expect(growRadius('0.5px', 2)).toBe('2.5px');
  });

  it('grows both components of an elliptical radius', () => {
    expect(growRadius('6px 12px', 2)).toBe('8px 14px');
  });

  it('grows percentages with calc()', () => {
    expect(growRadius('50%', 2)).toBe('calc(50% + 2px)');
    expect(growRadius('10% 20px', 2)).toBe('calc(10% + 2px) 22px');
  });

  it('copes with an empty value and leaves anything it does not understand alone', () => {
    expect(growRadius('', 2)).toBe('0');
    expect(growRadius('  ', 2)).toBe('0');
    expect(growRadius('inherit', 2)).toBe('inherit');
  });
});
