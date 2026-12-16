import { describe, it, expect } from 'vitest';
import { calculateHealthScore, getHealthLabel } from './score';

const summary = (errors: number, warnings: number, infos: number) => ({
  summary: { total: errors + warnings + infos, errors, warnings, infos },
});

describe('calculateHealthScore', () => {
  it('is 100 with no violations', () => {
    expect(calculateHealthScore(summary(0, 0, 0))).toEqual({ current: 100, potential: 100 });
  });

  it('drops as violations grow and never goes below 0', () => {
    const few = calculateHealthScore(summary(0, 3, 0)).current;
    const many = calculateHealthScore(summary(50, 500, 500)).current;
    expect(few).toBeLessThan(100);
    expect(many).toBeLessThan(few);
    expect(many).toBeGreaterThanOrEqual(0);
  });

  it('potential is never below current', () => {
    const { current, potential } = calculateHealthScore(summary(2, 10, 4));
    expect(potential).toBeGreaterThanOrEqual(current);
  });
});

describe('getHealthLabel', () => {
  it.each([[95, 'Excellent'], [70, 'Good'], [40, 'Needs work'], [20, 'Poor'], [5, 'Critical']])(
    '%i -> %s',
    (score, label) => expect(getHealthLabel(score)).toBe(label)
  );
});
