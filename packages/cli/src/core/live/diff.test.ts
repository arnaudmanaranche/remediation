import { describe, it, expect } from 'vitest';
import { keyViolations, diffViolations } from './diff';
import { ScanResult, Violation } from '../types';

const v = (line: number, message = 'hardcoded #f00', rule = 'colors/hardcoded'): Violation => ({
  rule, file: '/proj/src/A.tsx', line, column: 1, message, severity: 'warning',
});
const result = (...violations: Violation[]): ScanResult => ({
  files: [{ path: '/proj/src/A.tsx', violations, riskScore: 0 }],
  summary: { total: violations.length, errors: 0, warnings: violations.length, infos: 0 },
  riskScore: 0,
});

describe('diffViolations', () => {
  it('is stable when lines shift (no resolve + re-add)', () => {
    const prev = keyViolations(result(v(10), v(20, 'other')), '/proj');
    const next = keyViolations(result(v(11), v(21, 'other')), '/proj'); // a line inserted above
    expect(diffViolations(prev, next)).toEqual({ added: [], resolved: [] });
  });

  it('distinguishes repeated identical violations by occurrence', () => {
    const prev = keyViolations(result(v(1), v(2)), '/proj');
    const next = keyViolations(result(v(1), v(2), v(3)), '/proj');
    const d = diffViolations(prev, next);
    expect(d.added).toHaveLength(1);
    expect(d.resolved).toHaveLength(0);
    expect(d.added[0].id).toBe('colors/hardcoded::src/A.tsx::hardcoded #f00::3');
  });

  it('reports resolved violations', () => {
    const prev = keyViolations(result(v(1), v(2, 'other')), '/proj');
    const next = keyViolations(result(v(1)), '/proj');
    const d = diffViolations(prev, next);
    expect(d.resolved.map(r => r.violation.message)).toEqual(['other']);
    expect(d.added).toHaveLength(0);
  });
});
