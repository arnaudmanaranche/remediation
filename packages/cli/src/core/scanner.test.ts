import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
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

describe('applyBaseline', () => {
  it('suppresses baselined violations and recomputes the summary', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'remediation-baseline-'));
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
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
