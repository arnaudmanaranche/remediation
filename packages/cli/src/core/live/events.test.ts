import { describe, it, expect } from 'vitest';
import { buildReadyEvent, buildUpdateEvent, buildErrorEvent } from './events';
import { keyViolations } from './diff';
import { ScanResult, Violation } from '../types';

const v: Violation = { rule: 'colors/hardcoded', file: '/p/src/A.tsx', line: 3, column: 2, message: 'bad #fff', severity: 'warning', suggestion: 'use a token' };
const result: ScanResult = {
  files: [{ path: '/p/src/A.tsx', violations: [v], riskScore: 5 }],
  summary: { total: 1, errors: 0, warnings: 1, infos: 0 },
  riskScore: 5,
};
const at = new Date('2026-01-01T00:00:00.000Z');

describe('live events', () => {
  it('ready carries relative file paths, ids, score and file count', () => {
    const keys = keyViolations(result, '/p');
    const e = buildReadyEvent('/p', result, keys, 7, at);
    // one warning: raw 2 -> round(ln(3) * 15) = 16 risk -> health 84
    expect(e).toMatchObject({ type: 'ready', at: at.toISOString(), score: 84, files: 7, summary: result.summary });
    expect(e.violations).toHaveLength(1);
    expect(e.violations[0]).toMatchObject({ file: 'src/A.tsx', line: 3, column: 2, suggestion: 'use a token' });
    expect(typeof e.violations[0].id).toBe('string');
  });

  it('update lists added/resolved', () => {
    const [[id, violation]] = [...keyViolations(result, '/p')];
    const e = buildUpdateEvent('/p', result, [{ id, violation }], [], undefined, at);
    expect(e.type).toBe('update');
    expect((e as { added: unknown[] }).added).toHaveLength(1);
  });

  it('update serializes resolved violations (and keeps added empty)', () => {
    const [[id, violation]] = [...keyViolations(result, '/p')];
    const e = buildUpdateEvent('/p', result, [], [{ id, violation }], undefined, at);
    if (e.type !== 'update') throw new Error(`expected an update event, got ${e.type}`);
    expect(e.added).toEqual([]);
    expect(e.resolved).toEqual([{
      id, rule: 'colors/hardcoded', severity: 'warning', file: 'src/A.tsx',
      line: 3, column: 2, message: 'bad #fff', suggestion: 'use a token',
    }]);
  });

  it('a warning with no violation changes is reported as an error event', () => {
    const e = buildUpdateEvent('/p', result, [], [], 'config not reloaded', at);
    expect(e.type).toBe('error');
    expect(e).toMatchObject({ warning: 'config not reloaded' });
  });

  it('error carries a message', () => {
    expect(buildErrorEvent('boom', at)).toEqual({ type: 'error', at: at.toISOString(), message: 'boom' });
  });
});
