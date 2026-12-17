import { describe, it, expect } from 'vitest';
import { placeBadges, badgeWidth, BADGE } from './badges.js';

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

describe('placeBadges when many elements share a corner', () => {
  const overlaps = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.abs(p.x - q.x) < BADGE && Math.abs(p.y - q.y) < BADGE;

  it('keeps every badge clear of every other, however many pile up (no nudge cap)', () => {
    const boxes = Array.from({ length: 60 }, (_, i) => box(100 + (i % 3), 50 + (i % 2), 120, 40));
    const placed = placeBadges(boxes).map((p) => p!);
    expect(placed).toHaveLength(60);
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) expect(overlaps(placed[i], placed[j]), `badges ${i} and ${j}`).toBe(false);
    }
  });

  it('wraps to the next row instead of sliding off the end of a narrow element', () => {
    const boxes = Array.from({ length: 6 }, () => box(100, 50, 30, 30)); // room for ~1 badge along the edge
    const placed = placeBadges(boxes).map((p) => p!);
    expect(Math.max(...placed.map((p) => p.x))).toBeLessThan(100 + 30); // never past the element's right edge
    expect(new Set(placed.map((p) => p.y)).size).toBeGreaterThan(1); // so they stacked in rows
  });
});

describe('badgeWidth and wider badges', () => {
  it('grows with the number of digits', () => {
    expect(badgeWidth('7')).toBe(BADGE);
    expect(badgeWidth('12')).toBeGreaterThan(BADGE);
    expect(badgeWidth('123')).toBeGreaterThan(badgeWidth('12'));
  });

  it('keeps wider badges clear of each other, using the width to decide what overlaps', () => {
    // Two-digit badges (~25px wide) one old-step (20px) apart would overlap if placement assumed 18px.
    const boxes = [box(100, 50, 300, 30), box(101, 50, 300, 30), box(102, 50, 300, 30)];
    const widths = [badgeWidth('10'), badgeWidth('11'), badgeWidth('12')];
    const placed = placeBadges(boxes, widths).map((p) => p!);
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const apartX = placed[j].x >= placed[i].x + widths[i] || placed[i].x >= placed[j].x + widths[j];
        const apartY = Math.abs(placed[i].y - placed[j].y) >= BADGE;
        expect(apartX || apartY, `badges ${i} and ${j}`).toBe(true);
      }
    }
  });
});
