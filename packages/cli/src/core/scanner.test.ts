import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  scanProject,
  createScanContext,
  collectFiles,
  scanFile,
  detectProjectViolations,
  mergeFileViolations,
  buildScanResult,
  DEFAULT_EXTENSIONS,
} from './scanner';
import { applyBaseline, saveBaseline } from './baseline';
import { allRules } from './rules';
import { FileViolation } from './types';

const FIXTURE = path.resolve(__dirname, '../../../../fixtures/bad-ds');

const sortFiles = (files: FileViolation[]) => [...files].sort((a, b) => a.path.localeCompare(b.path));

describe('scanner building blocks', () => {
  it('composing the exported pieces equals scanProject', async () => {
    const expected = await scanProject(FIXTURE, allRules);

    const ctx = createScanContext(FIXTURE, allRules);
    const fileViolations: FileViolation[] = [];
    for (const file of collectFiles(FIXTURE, DEFAULT_EXTENSIONS, ctx.config)) {
      const result = scanFile({ path: file, content: fs.readFileSync(file, 'utf-8') }, ctx);
      if (result) fileViolations.push(result);
    }
    const projectViolations = await detectProjectViolations(FIXTURE, ctx);
    const actual = buildScanResult(mergeFileViolations(fileViolations, projectViolations));

    expect(actual.summary).toEqual(expected.summary);
    expect(actual.riskScore).toBe(expected.riskScore);
    expect(sortFiles(actual.files)).toEqual(sortFiles(expected.files));
  });

  it('splits rules into per-file and global (project) rules', () => {
    const ctx = createScanContext(FIXTURE, allRules);
    expect(ctx.projectRules.map(r => r.name).sort()).toEqual(
      allRules.filter(r => r.detectProject).map(r => r.name).sort()
    );
    expect(ctx.fileRules.every(r => !r.detectProject)).toBe(true);
    expect(ctx.projectRules.length).toBeGreaterThan(0);
  });

  it('scanFile returns null for a clean file', () => {
    const ctx = createScanContext(FIXTURE, allRules);
    expect(scanFile({ path: 'x.tsx', content: 'export const a = 1;\n' }, ctx)).toBeNull();
  });
});

describe('applyBaseline with a malformed baseline file', () => {
  it.each([
    ['violations is not an array', '{"violations": {}}'],
    ['null', 'null'],
    ['not JSON', '{oops'],
  ])('treats %s as no baseline', async (_name, content) => {
    const dir = fs.mkdtempSync(path.join(process.cwd(), '.remediation-baseline-'));
    try {
      fs.writeFileSync(path.join(dir, 'A.tsx'), "export const A = () => <div style={{ color: '#ff0000' }} />;\n");
      fs.writeFileSync(path.join(dir, '.remediation-baseline.json'), content);
      const result = await scanProject(dir, allRules);
      expect(applyBaseline(result, dir)).toEqual({ result, suppressed: 0 });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ignores baseline entries that lack a required field (e.g. column)', async () => {
    const dir = fs.mkdtempSync(path.join(process.cwd(), '.remediation-baseline-'));
    try {
      fs.writeFileSync(path.join(dir, 'A.tsx'), "export const A = () => <div style={{ color: '#ff0000' }} />;\n");
      const result = await scanProject(dir, allRules);
      const v = result.files[0].violations[0];
      const complete = { rule: v.rule, file: 'A.tsx', line: v.line, column: v.column, message: v.message };
      const { column: _omit, ...noColumn } = complete;

      fs.writeFileSync(path.join(dir, '.remediation-baseline.json'), JSON.stringify({ violations: [noColumn] }));
      expect(applyBaseline(result, dir).suppressed).toBe(0);

      fs.writeFileSync(path.join(dir, '.remediation-baseline.json'), JSON.stringify({ violations: [complete] }));
      expect(applyBaseline(result, dir).suppressed).toBe(1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ignores malformed entries inside a valid violations array', async () => {
    const dir = fs.mkdtempSync(path.join(process.cwd(), '.remediation-baseline-'));
    try {
      fs.writeFileSync(path.join(dir, 'A.tsx'), "export const A = () => <div style={{ color: '#ff0000' }} />;\n");
      fs.writeFileSync(path.join(dir, '.remediation-baseline.json'), '{"violations": [null, 1, {"rule": 5}]}');
      const result = await scanProject(dir, allRules);
      expect(applyBaseline(result, dir).suppressed).toBe(0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('applyBaseline', () => {
  it('suppresses baselined violations and recomputes the summary', async () => {
    const dir = fs.mkdtempSync(path.join(process.cwd(), '.remediation-baseline-'));
    try {
      fs.writeFileSync(path.join(dir, 'A.tsx'), "export const A = () => <div style={{ color: '#ff0000' }} />;\n");
      const result = await scanProject(dir, allRules);
      expect(result.summary.total).toBeGreaterThan(0);

      // no baseline file yet -> untouched
      expect(applyBaseline(result, dir)).toEqual({ result, suppressed: 0 });

      saveBaseline(result.files.flatMap(f => f.violations), dir);
      const applied = applyBaseline(result, dir);
      expect(applied.suppressed).toBe(result.summary.total);
      expect(applied.result.files).toHaveLength(0);
      expect(applied.result.summary).toEqual({ total: 0, errors: 0, warnings: 0, infos: 0 });

      // A violation introduced after the baseline must stay visible; only the baselined one is suppressed.
      fs.writeFileSync(path.join(dir, 'B.tsx'), "export const B = () => <div style={{ color: '#00ff00' }} />;\n");
      const later = await scanProject(dir, allRules);
      const partial = applyBaseline(later, dir);
      expect(partial.suppressed).toBe(result.summary.total);
      expect(partial.result.summary.total).toBe(later.summary.total - result.summary.total);
      expect(partial.result.files.map(f => path.basename(f.path))).toEqual(['B.tsx']);

      // risk scores are recomputed from what remains (not left at the pre-baseline values)
      const onlyB = await scanProject(path.join(dir, 'B.tsx'), allRules);
      expect(partial.result.riskScore).toBe(onlyB.riskScore);
      expect(partial.result.files[0].riskScore).toBe(onlyB.files[0].riskScore);
      expect(partial.result.riskScore).toBeLessThan(later.riskScore);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
