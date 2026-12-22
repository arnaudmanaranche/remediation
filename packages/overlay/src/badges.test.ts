import { describe, it, expect } from 'vitest';
import { placeBadges, badgeWidth, clampBadge, BADGE, type Box } from './badges.js';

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

describe('placeBadges at scale', () => {
  /** The straightforward version: every candidate spot is checked against every earlier badge. */
  function naive(boxes: (Box | null)[], widths: number[]): ({ x: number; y: number } | null)[] {
    const placed: { x: number; y: number; w: number }[] = [];
    return boxes.map((b, i) => {
      if (!b || (b.width === 0 && b.height === 0)) return null;
      const w = widths[i] ?? BADGE;
      const startX = b.left - 8;
      const rightmost = Math.max(startX, b.left + b.width - w);
      let x = startX;
      let y = b.top - 8;
      const hit = () => placed.find((p) => x < p.x + p.w && p.x < x + w && Math.abs(p.y - y) < BADGE);
      for (let k = hit(); k; k = hit()) {
        const next = k.x + k.w + 2;
        if (next <= rightmost) x = next;
        else { x = startX; y += BADGE + 2; }
      }
      placed.push({ x, y, w });
      return { x, y };
    });
  }

  it('places exactly where one-by-one checking against every earlier badge would', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const boxes = Array.from({ length: 300 }, () => (rnd() < 0.05 ? null : box(Math.floor(rnd() * 6) * 3, Math.floor(rnd() * 4) * 5, 20 + Math.floor(rnd() * 150), 20 + Math.floor(rnd() * 40))));
    const widths = boxes.map(() => [18, 18, 25, 32][Math.floor(rnd() * 4)]);
    expect(placeBadges(boxes, widths)).toEqual(naive(boxes, widths));
  });

  it('stays fast when thousands of badges pile onto one corner', () => {
    const boxes = Array.from({ length: 3000 }, () => box(100, 50, 40, 30)); // narrow: they wrap into many rows
    const started = performance.now();
    const placed = placeBadges(boxes).map((p) => p!);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(new Set(placed.map((p) => `${p.x},${p.y}`)).size).toBe(3000); // and none shares a spot
  });
});

describe('clampBadge', () => {
  const bounds = { left: 0, top: 0, width: 1000, height: 600 };

  it('holds a badge edge px from every side, so none is cut off', () => {
    expect(clampBadge({ x: -8, y: -8 }, 18, bounds, 2)).toEqual({ x: 2, y: 2 });
    expect(clampBadge({ x: 995, y: 300 }, 18, bounds, 2)).toEqual({ x: 980, y: 300 }); // 1000 - 18 - 2
    expect(clampBadge({ x: 400, y: 599 }, 18, bounds, 2)).toEqual({ x: 400, y: 580 }); // 600 - 18 - 2
  });

  it('uses the badge’s real width on the right edge', () => {
    expect(clampBadge({ x: 995, y: 10 }, badgeWidth('123'), bounds, 2).x).toBe(1000 - badgeWidth('123') - 2);
  });

  it('leaves a badge that already fits alone, and only holds left/top without bounds', () => {
    expect(clampBadge({ x: 50, y: 60 }, 18, bounds, 2)).toEqual({ x: 50, y: 60 });
    expect(clampBadge({ x: -8, y: 5000 }, 18, null, 2)).toEqual({ x: 2, y: 5000 });
  });

  it('copes with a layer smaller than a badge', () => {
    expect(clampBadge({ x: 30, y: 30 }, 18, { left: 0, top: 0, width: 10, height: 10 }, 2)).toEqual({ x: 2, y: 2 });
  });
});
