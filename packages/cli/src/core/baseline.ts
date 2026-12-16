import * as fs from 'fs';
import * as path from 'path';
import { Violation, ScanResult } from './types';
import { buildScanResult, calculateFileRiskScore } from './scanner';

const BASELINE_FILENAME = '.remediation-baseline.json';
const BASELINE_VERSION = 1;

interface BaselineViolation {
  rule: string;
  file: string;
  line: number;
  column: number;
  message: string;
}

interface BaselineFile {
  version: number;
  createdAt: string;
  violations: BaselineViolation[];
}

function baselinePath(projectPath: string): string {
  return path.join(path.resolve(projectPath), BASELINE_FILENAME);
}

function toRelative(filePath: string, projectPath: string): string {
  const absProject = path.resolve(projectPath);
  const absFile = path.resolve(filePath);
  if (absFile.startsWith(absProject)) {
    return path.relative(absProject, absFile);
  }
  return path.relative(process.cwd(), absFile);
}

export function saveBaseline(violations: Violation[], projectPath: string): void {
  const baselineViolations: BaselineViolation[] = violations.map((v) => ({
    rule: v.rule,
    file: toRelative(v.file, projectPath),
    line: v.line,
    column: v.column,
    message: v.message,
  }));

  const baseline: BaselineFile = {
    version: BASELINE_VERSION,
    createdAt: new Date().toISOString(),
    violations: baselineViolations,
  };

  fs.writeFileSync(baselinePath(projectPath), JSON.stringify(baseline, null, 2), 'utf-8');
}

function isBaselineViolation(v: unknown): v is BaselineViolation {
  if (!v || typeof v !== 'object') return false;
  const b = v as Record<string, unknown>;
  return typeof b.rule === 'string' && typeof b.file === 'string' &&
    typeof b.line === 'number' && typeof b.column === 'number' && typeof b.message === 'string';
}

function loadBaseline(projectPath: string): BaselineViolation[] | null {
  const filePath = baselinePath(projectPath);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    // A valid-JSON-but-wrong-shape file must read as "no baseline", not crash the scan.
    if (!parsed || !Array.isArray(parsed.violations)) return null;
    return parsed.violations.filter(isBaselineViolation);
  } catch {
    return null;
  }
}

function filterNewViolations(
  violations: Violation[],
  baseline: BaselineViolation[],
  projectPath: string
): { fresh: Violation[]; suppressed: number } {
  const baselineSet = new Set<string>(
    baseline.map((b) => `${b.rule}::${b.file}::${b.line}::${b.message}`)
  );

  const fresh: Violation[] = [];
  let suppressed = 0;

  for (const v of violations) {
    const relFile = toRelative(v.file, projectPath);
    const key = `${v.rule}::${relFile}::${v.line}::${v.message}`;
    if (baselineSet.has(key)) {
      suppressed++;
    } else {
      fresh.push(v);
    }
  }

  return { fresh, suppressed };
}

/**
 * Apply a saved baseline to a scan result: drops baselined violations and
 * recomputes the summary. Returns the input unchanged (suppressed = 0) when no
 * baseline exists or nothing matched.
 */
export function applyBaseline(
  result: ScanResult,
  projectPath: string
): { result: ScanResult; suppressed: number } {
  const baseline = loadBaseline(projectPath);
  if (baseline === null) return { result, suppressed: 0 };

  const all = result.files.flatMap((f) => f.violations);
  const { fresh, suppressed } = filterNewViolations(all, baseline, projectPath);
  if (suppressed === 0) return { result, suppressed: 0 };

  const freshSet = new Set(fresh);
  const files = result.files
    .map((f) => {
      const violations = f.violations.filter((v) => freshSet.has(v));
      // Per-file and overall risk must reflect what is left, not the suppressed violations.
      return { ...f, violations, riskScore: calculateFileRiskScore(violations) };
    })
    .filter((f) => f.violations.length > 0);

  return { result: buildScanResult(files), suppressed };
}
