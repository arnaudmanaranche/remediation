import { describe, it, expect } from 'vitest';
import { renderFrame, renderLogLines } from './render';
import { ScanResult, Violation } from '../types';

const v: Violation = { rule: 'colors/hardcoded', file: '/p/src/A.tsx', line: 3, column: 1, message: 'bad #fff', severity: 'warning' };
const result: ScanResult = {
  files: [{ path: '/p/src/A.tsx', violations: [v], riskScore: 10 }],
  summary: { total: 1, errors: 0, warnings: 1, infos: 0 },
  riskScore: 10,
};
const state = {
  root: '/p', result, initialScore: 90, added: [{ id: 'k', violation: v }], resolved: [],
  filesWatched: 4, updatedAt: new Date(0),
};

describe('live render', () => {
  it('frame shows score, last change and top offenders', () => {
    const out = renderFrame(state).replace(/\u001b\[[0-9;]*m/g, '');
    expect(out).toContain('remediation live');
    expect(out).toContain('src/A.tsx');
    expect(out).toContain('Last change:');
    expect(out).toContain('Top offenders:');
    expect(out).toContain('since start');
  });

  it('log lines are plain text (no ANSI) and list the added violation', () => {
    const lines = renderLogLines(state);
    expect(lines.join('\n')).not.toMatch(/\u001b/);
    expect(lines.some(l => l.includes('+') && l.includes('src/A.tsx:3'))).toBe(true);
  });

  it('shows a clean state when there are no violations', () => {
    const clean = { ...state, result: { ...result, files: [], summary: { total: 0, errors: 0, warnings: 0, infos: 0 } }, added: [] };
    expect(renderFrame(clean)).toContain('No violations');
  });
});
