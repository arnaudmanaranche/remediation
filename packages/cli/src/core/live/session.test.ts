import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { LiveSession } from './session';
import { keyViolations, summariesEqual } from './diff';
import { scanProject, collectFiles, createScanContext, isScannableFile, DEFAULT_EXTENSIONS } from '../scanner';
import { allRules } from '../rules';
import { calculateHealthScore } from '../score';
import { ScanResult } from '../types';

const comp = (name: string, color: string) =>
  `export const ${name} = () => <div style={{ color: '${color}', padding: '13px' }}>x</div>;\n`;

let dir: string;
const write = (rel: string, content: string) => {
  const abs = path.join(dir, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
};
const normalize = (r: ScanResult) => ({
  summary: r.summary,
  riskScore: r.riskScore,
  files: [...r.files].sort((a, b) => a.path.localeCompare(b.path)).map(f => ({
    ...f,
    violations: [...f.violations].sort((a, b) => `${a.rule}${a.line}${a.message}`.localeCompare(`${b.rule}${b.line}${b.message}`)),
  })),
});
const expectParity = async (session: LiveSession) => {
  const cold = await scanProject(dir, allRules);
  expect(normalize(session.snapshot())).toEqual(normalize(cold));
};

beforeEach(() => {
  // Not os.tmpdir(): on Linux that is /tmp, which the default `tmp` ignore
  // pattern substring-matches, so nothing would be scanned (see TODO.md).
  dir = fs.mkdtempSync(path.join(process.cwd(), '.remediation-live-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('LiveSession parity with a cold scan', () => {
  it('matches after initial start', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    write('src/B.tsx', comp('B', '#00ff00'));
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();
    await expectParity(s);
  });

  it('matches after edit, add, delete and rename', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    write('src/B.tsx', comp('B', '#00ff00'));
    write('src/C.tsx', comp('C', '#0000ff'));
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();

    write('src/A.tsx', 'export const A = () => <div />;\n'); // edit -> clean
    write('src/D.tsx', comp('D', '#123456'));                 // add
    fs.rmSync(path.join(dir, 'src/B.tsx'));                   // delete
    fs.renameSync(path.join(dir, 'src/C.tsx'), path.join(dir, 'src/C2.tsx')); // rename

    const outcome = s.applyChanges(['src/A.tsx', 'src/D.tsx', 'src/B.tsx', 'src/C.tsx', 'src/C2.tsx']);
    expect(outcome.filesUpdated).toBe(5);
    expect(outcome.projectDirty).toBe(true);
    await s.refreshProjectRules();
    await expectParity(s);
  });

  it('reconciles directory-only events (rename and delete of a directory)', async () => {
    write('src/sub/X.tsx', comp('X', '#ff0000'));
    write('src/sub/deep/Y.tsx', comp('Y', '#00ff00'));
    write('src/keep/Z.tsx', comp('Z', '#0000ff'));
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();

    // macOS recursive fs.watch can report just the directories, not their files
    fs.renameSync(path.join(dir, 'src/sub'), path.join(dir, 'src/sub2'));
    const renamed = s.applyChanges(['src/sub', 'src/sub2']);
    expect(renamed.filesUpdated).toBe(4); // 2 dropped + 2 picked up under the new name
    expect(renamed.projectDirty).toBe(true);
    await s.refreshProjectRules();
    await expectParity(s);

    fs.rmSync(path.join(dir, 'src/sub2'), { recursive: true });
    expect(s.applyChanges(['src/sub2']).filesUpdated).toBe(2);
    await s.refreshProjectRules();
    await expectParity(s);
  });

  it('does not follow symlinked directories (cold scans do not)', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    const outside = fs.mkdtempSync(path.join(process.cwd(), '.remediation-outside-'));
    try {
      fs.writeFileSync(path.join(outside, 'Out.tsx'), comp('Out', '#123456'));
      const s = new LiveSession(dir, allRules, { baseline: false });
      await s.start();

      // 'junction' needs no privilege on Windows (plain dir symlinks need Developer Mode); ignored elsewhere
      fs.symlinkSync(outside, path.join(dir, 'src/link'), 'junction');
      const outcome = s.applyChanges(['src/link', 'src/link/Out.tsx']);
      expect(outcome.filesUpdated).toBe(0);
      expect(s.snapshot().files.some(f => f.path.includes('Out.tsx'))).toBe(false);
      await s.refreshProjectRules();
      await expectParity(s);
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('ignores unchanged content (same hash) and non-scannable paths', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    write('node_modules/x/index.js', comp('X', '#abcdef'));
    write('notes.md', '# hi');
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();

    fs.writeFileSync(path.join(dir, 'src/A.tsx'), comp('A', '#ff0000')); // rewritten, same content
    const outcome = s.applyChanges(['src/A.tsx', 'node_modules/x/index.js', 'notes.md']);
    expect(outcome.filesUpdated).toBe(0);
    expect(outcome.projectDirty).toBe(true); // src/A.tsx is scannable
    expect(s.applyChanges(['notes.md']).projectDirty).toBe(false);
    await expectParity(s);
  });

  it('reloads config on change and keeps the old config when the new one is broken', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();
    const before = s.snapshot().summary.total;
    expect(before).toBeGreaterThan(0);

    write('remediation.config.js', "module.exports = { ignore: ['src'] };\n");
    const ok = s.applyChanges(['remediation.config.js']);
    expect(ok.configReloaded).toBe(true);
    await s.refreshProjectRules();
    expect(s.snapshot().summary.total).toBe(0);
    await expectParity(s);

    write('remediation.config.js', 'module.exports = { ignore: [');
    const bad = s.applyChanges(['remediation.config.js']);
    expect(bad.configReloaded).toBe(false);
    expect(bad.configError).toBeTruthy();
    expect(s.snapshot().summary.total).toBe(0); // previous config still in effect
  });

  it.each([['null', 'null'], ['an array', '[]'], ['a string', "'x'"]])(
    'keeps the previous config when the config exports %s',
    async (_name, exported) => {
      write('src/A.tsx', comp('A', '#ff0000'));
      write('remediation.config.js', "module.exports = { ignore: ['src'] };\n");
      const s = new LiveSession(dir, allRules, { baseline: false });
      await s.start();
      expect(s.snapshot().summary.total).toBe(0); // 'src' ignored

      write('remediation.config.js', `module.exports = ${exported};\n`);
      const outcome = s.applyChanges(['remediation.config.js']);
      expect(outcome.configReloaded).toBe(false);
      expect(outcome.configError).toMatch(/must export an object/);
      expect(s.snapshot().summary.total).toBe(0); // not silently reset to defaults
    }
  );

  it('still reconciles an unknown-file event while the config is invalid', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();

    write('remediation.config.js', 'module.exports = {');           // mid-edit, broken
    write('src/A.tsx', 'export const A = () => <div />;\n');         // real change, event had no filename
    const outcome = s.applyChanges(['']);

    expect(outcome.configReloaded).toBe(false);
    expect(outcome.configError).toBeTruthy();
    expect(outcome.filesUpdated).toBeGreaterThanOrEqual(1); // A.tsx (+ the config file, itself scanned)
    expect(outcome.projectDirty).toBe(true);
    expect(s.snapshot().files.filter(f => f.path.endsWith('A.tsx'))).toHaveLength(0);
  });

  it('an unknown-file event with an unchanged config reconciles without a full rescan', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    write('src/B.tsx', comp('B', '#00ff00'));
    write('src/C.tsx', comp('C', '#0000ff'));
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();

    write('src/B.tsx', 'export const B = () => <div />;\n');
    const outcome = s.applyChanges(['']);

    expect(outcome.configReloaded).toBe(false);
    expect(outcome.filesUpdated).toBe(1); // only B — a cache clear would have recomputed all three
    expect(outcome.projectDirty).toBe(true);
    await s.refreshProjectRules();
    await expectParity(s);
  });

  it('touching the config without changing it does not reload', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    write('remediation.config.js', "module.exports = { ignore: [] };\n");
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();

    write('remediation.config.js', "module.exports = { ignore: [] };\n"); // same content
    expect(s.applyChanges(['remediation.config.js']).configReloaded).toBe(false);
  });

  it('executes the config module once per reload', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    const g = globalThis as unknown as { __cfgLoads?: number };
    g.__cfgLoads = 0;
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();

    write('remediation.config.js', "globalThis.__cfgLoads = (globalThis.__cfgLoads || 0) + 1;\nmodule.exports = { ignore: [] };\n");
    g.__cfgLoads = 0;
    expect(s.applyChanges(['remediation.config.js']).configReloaded).toBe(true);
    expect(g.__cfgLoads).toBe(1);
    delete g.__cfgLoads;
  });

  it('a severity-only config change keeps violation ids but changes the summary', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();
    const before = s.snapshot();

    write('remediation.config.js', "module.exports = { rules: { 'colors/hardcoded': 'error' } };\n");
    expect(s.applyChanges(['remediation.config.js']).configReloaded).toBe(true);
    await s.refreshProjectRules();
    const after = s.snapshot();

    expect([...keyViolations(after, dir).keys()]).toEqual([...keyViolations(before, dir).keys()]);
    expect(summariesEqual(before.summary, after.summary)).toBe(false);
    expect(after.summary.errors).toBeGreaterThan(before.summary.errors);
  });

  it('health score of the snapshot matches scan', async () => {
    write('src/A.tsx', comp('A', '#ff0000'));
    const s = new LiveSession(dir, allRules, { baseline: false });
    await s.start();
    const cold = await scanProject(dir, allRules);
    expect(calculateHealthScore(s.snapshot())).toEqual(calculateHealthScore(cold));
  });

  it('rejects a file path', () => {
    write('A.tsx', comp('A', '#fff'));
    expect(() => new LiveSession(path.join(dir, 'A.tsx'), allRules)).toThrow(/directory/);
  });
});

describe('isScannableFile', () => {
  it('agrees with collectFiles', () => {
    write('src/A.tsx', 'a');
    write('src/deep/B.ts', 'b');
    write('src/.hidden/C.tsx', 'c');
    write('node_modules/p/D.js', 'd');
    write('dist/E.js', 'e');
    write('src/readme.md', 'f');
    const { config } = createScanContext(dir, allRules);
    const collected = new Set(collectFiles(dir, DEFAULT_EXTENSIONS, config));

    const all: string[] = [];
    const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
      const p = path.join(d, e.name);
      e.isDirectory() ? walk(p) : all.push(p);
    });
    walk(dir);

    for (const abs of all) {
      const rel = path.relative(dir, abs);
      expect(isScannableFile(dir, rel, DEFAULT_EXTENSIONS, config), rel).toBe(collected.has(abs));
    }
  });
});
