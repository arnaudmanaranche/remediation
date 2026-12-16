import { describe, it, expect } from 'vitest';
import { parseColor, toHex, colorDistance } from './color.js';

describe('parseColor', () => {
  it.each([
    ['#2563eb', { r: 37, g: 99, b: 235, a: 1 }],
    ['#FFF', { r: 255, g: 255, b: 255, a: 1 }],
    ['rgb(37, 99, 235)', { r: 37, g: 99, b: 235, a: 1 }],
    ['rgb(37 99 235)', { r: 37, g: 99, b: 235, a: 1 }],
    ['rgba(0, 0, 0, 0.5)', { r: 0, g: 0, b: 0, a: 0.5 }],
    ['rgb(0 0 0 / 50%)', { r: 0, g: 0, b: 0, a: 0.5 }],
    ['rgba(0, 0, 0, 0)', { r: 0, g: 0, b: 0, a: 0 }],
  ])('parses %s', (input, expected) => expect(parseColor(input)).toEqual(expected));

  it.each(['transparent', 'red', 'currentcolor', 'linear-gradient(red, blue)', '#12', ''])('returns null for %j', (input) =>
    expect(parseColor(input)).toBeNull());
});

describe('toHex / colorDistance', () => {
  it('round-trips', () => expect(toHex(parseColor('rgb(37, 99, 235)')!)).toBe('#2563eb'));
  it('is 0 for identical colours and small for near ones', () => {
    const a = parseColor('#2563eb')!;
    expect(colorDistance(a, a)).toBe(0);
    expect(colorDistance(a, parseColor('#2563ec')!)).toBeLessThan(2);
    expect(colorDistance(parseColor('#000')!, parseColor('#fff')!)).toBeGreaterThan(400);
  });
});
