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

export function createScanContext(projectPath: string, rules: Rule[]): ScanContext {
  const configDir = fs.statSync(projectPath).isFile() ? path.dirname(projectPath) : projectPath;
  const config = loadConfig(configDir);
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

/** Run the global rules and merge their violations into `fileViolations` (mutates it). */
export async function runProjectRules(
  projectPath: string,
  ctx: ScanContext,
  fileViolations: FileViolation[],
  progress?: ScanProgress
): Promise<void> {
  for (const rule of ctx.projectRules) {
    progress?.onProjectRule?.(rule.name);

    if (rule.detectProject) {
      const violations = await rule.detectProject(projectPath);
      const filtered = filterViolationsByConfig(violations, ctx.config);
      const grouped = groupViolationsByFile(filtered);

      for (const [filePath, ruleViolations] of grouped) {
        const existing = fileViolations.find(f => f.path === filePath);
        if (existing) {
          existing.violations.push(...ruleViolations);
          existing.riskScore = calculateFileRiskScore(existing.violations);
        } else {
          fileViolations.push({
            path: filePath,
            violations: ruleViolations,
            riskScore: calculateFileRiskScore(ruleViolations),
          });
        }
      }
    }
  }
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

  await runProjectRules(projectPath, ctx, fileViolations, progress);

  return buildScanResult(fileViolations);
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

function calculateFileRiskScore(violations: Violation[]): number {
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
