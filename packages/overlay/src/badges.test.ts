import { describe, it, expect } from 'vitest';
import { placeBadges, BADGE } from './badges.js';

const box = (left: number, top: number, width = 100, height = 30) => ({ left, top, width, height });

describe('placeBadges', () => {
  it('hangs each badge off its element’s top-left corner', () => {
    expect(placeBadges([box(100, 50)])).toEqual([{ x: 92, y: 42 }]);
  });

  it('skips elements that have no size', () => {
    expect(placeBadges([null, box(0, 0, 0, 0), box(10, 10)])).toEqual([null, null, { x: 2, y: 2 }]);
  });

  it('nudges a badge that would cover an earlier one (nested elements share corners)', () => {
    const [a, b, c] = placeBadges([box(100, 50, 400, 60), box(104, 54, 80, 30), box(106, 52, 20, 20)]);
    for (const [p, q] of [[a, b], [a, c], [b, c]] as const) {
      expect(Math.abs(p!.x - q!.x) >= BADGE || Math.abs(p!.y - q!.y) >= BADGE).toBe(true);
    }
    expect(b!.y).toBe(a!.y + 4 - 0); // moved along the edge, not off it
  });

  it('is deterministic', () => {
    const boxes = [box(100, 50), box(102, 52), box(101, 51)];
    expect(placeBadges(boxes)).toEqual(placeBadges(boxes));
  });
});
