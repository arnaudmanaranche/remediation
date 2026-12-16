import * as fs from 'fs';
import * as path from 'path';
import { Rule, FileContent, Violation, ScanResult, FileViolation } from './types';
import { loadConfig, shouldIgnoreFile, getRuleSeverity, RemediationConfig } from './config';

export interface ScanProgress {
  onFile?: (file: string, current: number, total: number) => void;
  onProjectRule?: (rule: string) => void;
}

/**
 * Everything a scan needs that is derived once per run: the loaded config and
 * the active rules split by kind. Incremental consumers (e.g. a watch session)
 * build this once and reuse it for every file.
 *
 * - `fileRules`: pure per-file rules (`detect`) — safe to cache per file.
 * - `projectRules`: "global" rules (`detectProject`) that walk the whole tree
 *   themselves (`drift`, `token-bypass`) — a single file edit can change their
 *   output for other files, so they cannot be cached per file.
 */
export interface ScanContext {
  config: RemediationConfig;
  fileRules: Rule[];
  projectRules: Rule[];
}

export function createScanContext(
  projectPath: string,
  rules: Rule[],
  preloadedConfig?: RemediationConfig
): ScanContext {
  const configDir = fs.statSync(projectPath).isFile() ? path.dirname(projectPath) : projectPath;
  const config = preloadedConfig ?? loadConfig(configDir);
  const activeRules = filterRulesByConfig(rules, config);
  return {
    config,
    fileRules: activeRules.filter(r => !r.detectProject),
    projectRules: activeRules.filter(r => r.detectProject),
  };
}

export const DEFAULT_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx'];

/** Run the per-file rules on one file. Returns null when it has no violations. */
export function scanFile(file: FileContent, ctx: ScanContext): FileViolation | null {
  const violations = runRules(file, ctx.fileRules, ctx.config);
  if (violations.length === 0) return null;
  return { path: file.path, violations, riskScore: calculateFileRiskScore(violations) };
}

/**
 * Merge `extra` violations into `base` per file. Returns new objects and never
 * mutates its inputs (so cached per-file results stay reusable).
 */
export function mergeFileViolations(base: FileViolation[], extra: FileViolation[]): FileViolation[] {
  const merged = new Map<string, FileViolation>();
  for (const f of base) merged.set(f.path, { ...f, violations: [...f.violations] });

  for (const f of extra) {
    const existing = merged.get(f.path);
    if (existing) {
      existing.violations.push(...f.violations);
      existing.riskScore = calculateFileRiskScore(existing.violations);
    } else {
      merged.set(f.path, { ...f, violations: [...f.violations] });
    }
  }

  return [...merged.values()];
}

/** Run the global rules; returns their violations grouped per file. */
export async function detectProjectViolations(
  projectPath: string,
  ctx: ScanContext,
  progress?: ScanProgress
): Promise<FileViolation[]> {
  const result: FileViolation[] = [];

  for (const rule of ctx.projectRules) {
    progress?.onProjectRule?.(rule.name);

    if (rule.detectProject) {
      const violations = await rule.detectProject(projectPath);
      const filtered = filterViolationsByConfig(violations, ctx.config);
      const grouped: FileViolation[] = [...groupViolationsByFile(filtered)].map(([filePath, vs]) => ({
        path: filePath,
        violations: vs,
        riskScore: calculateFileRiskScore(vs),
      }));
      result.push(...grouped);
    }
  }

  return result;
}

/** Aggregate per-file results into a `ScanResult` (summary + overall risk). */
export function buildScanResult(fileViolations: FileViolation[]): ScanResult {
  return {
    files: fileViolations,
    summary: calculateSummary(fileViolations),
    riskScore: calculateOverallRiskScore(fileViolations),
  };
}

export async function scanProject(
  projectPath: string,
  rules: Rule[],
  extensions: string[] = DEFAULT_EXTENSIONS,
  progress?: ScanProgress
): Promise<ScanResult> {
  const ctx = createScanContext(projectPath, rules);
  const fileViolations: FileViolation[] = [];

  const files = fs.statSync(projectPath).isFile() ? [projectPath] : collectFiles(projectPath, extensions, ctx.config);

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    progress?.onFile?.(file, i + 1, files.length);

    const result = scanFile({ path: file, content: fs.readFileSync(file, 'utf-8') }, ctx);
    if (result) fileViolations.push(result);
  }

  const projectViolations = await detectProjectViolations(projectPath, ctx, progress);

  return buildScanResult(mergeFileViolations(fileViolations, projectViolations));
}

export function collectFiles(dir: string, extensions: string[], config: RemediationConfig = {}): string[] {
  const files: string[] = [];
  const ignorePatterns = config.ignore || [];

  function traverse(currentDir: string) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);

      if (shouldIgnoreFile(fullPath, ignorePatterns)) {
        continue;
      }

      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && entry.name !== 'node_modules') {
          traverse(fullPath);
        }
      } else if (extensions.some(ext => entry.name.endsWith(ext))) {
        files.push(fullPath);
      }
    }
  }

  traverse(dir);
  return files;
}

/** True if `p` exists and is a symlink. A missing path is not (it may be a just-deleted directory). */
function isSymlink(p: string): boolean {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Would `collectFiles(root, ...)` have collected `relPath`? Mirrors its rules
 * (ignore patterns on every path segment, no dot-dirs / node_modules, extension
 * match) so watchers can classify change events without walking the tree.
 */
export function isScannableFile(
  root: string,
  relPath: string,
  extensions: string[],
  config: RemediationConfig = {}
): boolean {
  const ignorePatterns = config.ignore || [];
  const segments = relPath.split(/[\\/]/).filter(Boolean);
  if (segments.length === 0) return false;

  let current = root;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    current = path.join(current, seg);
    if (shouldIgnoreFile(current, ignorePatterns)) return false;
    const isLast = i === segments.length - 1;
    if (!isLast && (seg.startsWith('.') || seg === 'node_modules')) return false;
    // collectFiles never descends into symlinked directories
    if (!isLast && isSymlink(current)) return false;
  }

  return extensions.some(ext => segments[segments.length - 1].endsWith(ext));
}

/** Would `collectFiles(root, ...)` descend into the directory `relPath`? */
export function isScannableDirectory(root: string, relPath: string, config: RemediationConfig = {}): boolean {
  const ignorePatterns = config.ignore || [];
  const segments = relPath.split(/[\\/]/).filter(Boolean);
  if (segments.length === 0) return false;

  let current = root;
  for (const seg of segments) {
    current = path.join(current, seg);
    if (shouldIgnoreFile(current, ignorePatterns)) return false;
    if (seg.startsWith('.') || seg === 'node_modules') return false;
    // collectFiles skips symlinked directory entries, so a cold scan never sees through them
    if (isSymlink(current)) return false;
  }
  return true;
}

function runRules(file: FileContent, rules: Rule[], config: RemediationConfig = {}): Violation[] {
  const violations: Violation[] = [];

  for (const rule of rules) {
    const ruleViolations = rule.detect(file);
    const filtered = ruleViolations.map(v => ({
      ...v,
      severity: getRuleSeverity(v.rule, config, v.severity) as Violation['severity'],
    })).filter(v => v.severity !== 'off');
    violations.push(...filtered);
  }

  return violations;
}

export function calculateFileRiskScore(violations: Violation[]): number {
  const errors = violations.filter(v => v.severity === 'error').length;
  const warnings = violations.filter(v => v.severity === 'warning').length;
  const infos = violations.filter(v => v.severity === 'info').length;

  const raw = (errors * 10) + (warnings * 2) + (infos * 0.5);
  const log = Math.log(raw + 1) * 15;

  return Math.min(Math.round(log), 100);
}

function calculateSummary(fileViolations: FileViolation[]): {
  total: number;
  errors: number;
  warnings: number;
  infos: number;
} {
  let errors = 0;
  let warnings = 0;
  let infos = 0;

  for (const file of fileViolations) {
    for (const violation of file.violations) {
      switch (violation.severity) {
        case 'error':
          errors++;
          break;
        case 'warning':
          warnings++;
          break;
        case 'info':
          infos++;
          break;
      }
    }
  }

  return {
    total: errors + warnings + infos,
    errors,
    warnings,
    infos,
  };
}

function calculateOverallRiskScore(fileViolations: FileViolation[]): number {
  const totalErrors = fileViolations.reduce((sum, f) =>
    sum + f.violations.filter(v => v.severity === 'error').length, 0);
  const totalWarnings = fileViolations.reduce((sum, f) =>
    sum + f.violations.filter(v => v.severity === 'warning').length, 0);
  const totalInfos = fileViolations.reduce((sum, f) =>
    sum + f.violations.filter(v => v.severity === 'info').length, 0);

  const raw = (totalErrors * 10) + (totalWarnings * 2) + (totalInfos * 0.5);
  const log = Math.log(raw + 1) * 15;

  return Math.min(Math.round(log), 100);
}

function groupViolationsByFile(violations: Violation[]): Map<string, Violation[]> {
  const grouped = new Map<string, Violation[]>();

  for (const violation of violations) {
    const existing = grouped.get(violation.file) || [];
    existing.push(violation);
    grouped.set(violation.file, existing);
  }

  return grouped;
}

function filterRulesByConfig(rules: Rule[], config: RemediationConfig): Rule[] {
  if (!config.rules) {
    return rules;
  }

  return rules.filter(rule => {
    const configured = config.rules![rule.name];
    return configured !== 'off';
  });
}

function filterViolationsByConfig(violations: Violation[], config: RemediationConfig): Violation[] {
  if (!config.rules) {
    return violations;
  }

  return violations.map(v => ({
    ...v,
    severity: getRuleSeverity(v.rule, config, v.severity) as Violation['severity'],
  })).filter(v => v.severity !== 'off');
}
