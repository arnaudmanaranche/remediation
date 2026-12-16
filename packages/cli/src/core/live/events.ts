import * as path from 'path';
import { ScanResult } from '../types';
import { calculateHealthScore } from '../score';
import { KeyedViolation } from './diff';

/**
 * The wire format of live mode, shared by `--json` (NDJSON on stdout) and
 * `--serve` (HTTP/SSE) so both feeds carry identical events.
 */
export interface ViolationEvent {
  id: string;
  rule: string;
  severity: string;
  /** Project-relative, forward slashes. */
  file: string;
  line: number;
  column: number;
  message: string;
  suggestion?: string;
}

export interface ReadyEvent {
  type: 'ready';
  at: string;
  score: number;
  summary: ScanResult['summary'];
  files: number;
  violations: ViolationEvent[];
}

export interface UpdateEvent {
  type: 'update';
  at: string;
  score: number;
  summary: ScanResult['summary'];
  added: ViolationEvent[];
  resolved: ViolationEvent[];
  warning?: string;
}

export interface ErrorEvent {
  type: 'error';
  at: string;
  message?: string;
  /** Present when a config reload failed but the session keeps running. */
  warning?: string;
  score?: number;
  summary?: ScanResult['summary'];
  added?: ViolationEvent[];
  resolved?: ViolationEvent[];
}

export type LiveEvent = ReadyEvent | UpdateEvent | ErrorEvent;

export function toViolationEvent(root: string, k: KeyedViolation): ViolationEvent {
  const v = k.violation;
  return {
    id: k.id,
    rule: v.rule,
    severity: v.severity,
    file: path.relative(path.resolve(root), path.resolve(v.file)).split(path.sep).join('/'),
    line: v.line,
    column: v.column,
    message: v.message,
    ...(v.suggestion ? { suggestion: v.suggestion } : {}),
  };
}

export function buildReadyEvent(
  root: string,
  result: ScanResult,
  keys: Map<string, ScanResult['files'][number]['violations'][number]>,
  filesWatched: number,
  at: Date = new Date()
): ReadyEvent {
  return {
    type: 'ready',
    at: at.toISOString(),
    score: calculateHealthScore(result).current,
    summary: result.summary,
    files: filesWatched,
    violations: [...keys].map(([id, violation]) => toViolationEvent(root, { id, violation })),
  };
}

/** A warning with no violation changes is reported as an `error` event, as before. */
export function buildUpdateEvent(
  root: string,
  result: ScanResult,
  added: KeyedViolation[],
  resolved: KeyedViolation[],
  warning: string | undefined,
  at: Date = new Date()
): UpdateEvent | ErrorEvent {
  const base = {
    at: at.toISOString(),
    score: calculateHealthScore(result).current,
    summary: result.summary,
    added: added.map(a => toViolationEvent(root, a)),
    resolved: resolved.map(r => toViolationEvent(root, r)),
    ...(warning ? { warning } : {}),
  };
  return { type: warning && added.length + resolved.length === 0 ? 'error' : 'update', ...base } as UpdateEvent | ErrorEvent;
}

export function buildErrorEvent(message: string, at: Date = new Date()): ErrorEvent {
  return { type: 'error', at: at.toISOString(), message };
}
