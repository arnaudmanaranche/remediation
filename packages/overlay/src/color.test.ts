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

describe('parseColor on out-of-range or malformed channels', () => {
  it('clamps channels to 0-255 so toHex never produces an invalid colour', () => {
    expect(parseColor('rgb(300, 0, 0)')).toMatchObject({ r: 255, g: 0, b: 0 });
    expect(toHex({ r: 300, g: -5, b: 18, a: 1 })).toBe('#ff0012');
  });

  it('rejects numbers that are not numbers instead of producing NaN', () => {
    expect(parseColor('rgb(1.2.3, 0, 0)')).toBeNull();
    expect(parseColor('rgb(., 0, 0)')).toBeNull();
  });
});

describe('colorDistance and alpha', () => {
  it('treats a semi-transparent colour as different from the opaque one with the same RGB', () => {
    const opaque = parseColor('#2563eb')!;
    const half = parseColor('rgba(37, 99, 235, 0.5)')!;
    expect(colorDistance(opaque, opaque)).toBe(0);
    expect(colorDistance(half, opaque)).toBeGreaterThan(100);
  });
});

describe('parseColor on more CSS syntaxes', () => {
  it.each([
    ['rgb(10% 20% 30%)', { r: 26, g: 51, b: 77, a: 1 }],
    ['rgb(37 99 235 / 50%)', { r: 37, g: 99, b: 235, a: 0.5 }],
    ['hsl(210, 50%, 50%)', { r: 64, g: 128, b: 191, a: 1 }],
    ['hsl(0 100% 50% / 0.25)', { r: 255, g: 0, b: 0, a: 0.25 }],
    ['hsla(120deg, 100%, 25%, 1)', { r: 0, g: 128, b: 0, a: 1 }],
  ])('parses %s', (input, expected) => {
    expect(parseColor(input)).toEqual(expected);
  });

  it.each(['oklch(60% 0.2 250)', 'lab(50% 40 59)', 'color(srgb 1 0 0)', 'hsl(0, 100, 50)', 'rgb(1 2)'])('does not claim to parse %s', (input) => {
    expect(parseColor(input)).toBeNull();
  });
});

describe('parseColor separators', () => {
  it.each([
    'rgb(1,,2,3)', 'rgb(,1,2,3)', 'rgb(1,2,3,)', 'rgb(1 2, 3)', 'rgb(1, 2 3)', 'rgb(1,2,3 / 0.5)',
    'rgb(1 2 3,)', 'rgb(1 2)', 'rgb(1 2 3 4 5)', 'rgb(1 / 0.5 2 3)', 'hsl(210,,50%,50%)',
  ])('rejects malformed %s instead of reading it as a colour', (value) => {
    expect(parseColor(value)).toBeNull();
  });

  it.each([
    ['rgb(1, 2, 3)', { r: 1, g: 2, b: 3, a: 1 }],
    ['rgba(1,2,3,0.5)', { r: 1, g: 2, b: 3, a: 0.5 }],
    ['rgb(1 2 3)', { r: 1, g: 2, b: 3, a: 1 }],
    ['rgb(1 2 3 / 0.5)', { r: 1, g: 2, b: 3, a: 0.5 }],
    ['rgb(1 2 3/50%)', { r: 1, g: 2, b: 3, a: 0.5 }],
  ])('still reads valid %s', (value, expected) => {
    expect(parseColor(value)).toEqual(expected);
  });
});

