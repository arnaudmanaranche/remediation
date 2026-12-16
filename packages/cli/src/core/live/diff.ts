import * as path from 'path';
import { ScanResult, Violation } from '../types';

export interface KeyedViolation {
  /** Shift-tolerant identity: stable when lines move, unlike the baseline key. */
  id: string;
  violation: Violation;
}

/**
 * Identity = JSON `[rule, project-relative file, message, n]` where n is the
 * nth occurrence of that triple in the file (ordered by position). Inserting a line above a violation
 * changes its `line` but not its id, so edits don't look like resolve+re-add.
 */
export function keyViolations(result: ScanResult, root: string): Map<string, Violation> {
  const keyed = new Map<string, Violation>();

  for (const file of result.files) {
    const rel = path.relative(path.resolve(root), path.resolve(file.path)).split(path.sep).join('/');
    const sorted = [...file.violations].sort((a, b) => a.line - b.line || a.column - b.column);
    const seen = new Map<string, number>();

    for (const v of sorted) {
      // JSON-encode the tuple: a delimiter string could appear inside a path or
      // message and make two different violations collide on the same id.
      const base = JSON.stringify([v.rule, rel, v.message]);
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      keyed.set(JSON.stringify([v.rule, rel, v.message, n]), v);
    }
  }

  return keyed;
}

export function summariesEqual(a: ScanResult['summary'], b: ScanResult['summary']): boolean {
  return a.total === b.total && a.errors === b.errors && a.warnings === b.warnings && a.infos === b.infos;
}

export function diffViolations(
  prev: Map<string, Violation>,
  next: Map<string, Violation>
): { added: KeyedViolation[]; resolved: KeyedViolation[] } {
  const added: KeyedViolation[] = [];
  const resolved: KeyedViolation[] = [];

  for (const [id, violation] of next) if (!prev.has(id)) added.push({ id, violation });
  for (const [id, violation] of prev) if (!next.has(id)) resolved.push({ id, violation });

  return { added, resolved };
}
