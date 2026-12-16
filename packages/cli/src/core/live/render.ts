import * as path from 'path';
import pc from 'picocolors';
import { ScanResult, Violation } from '../types';
import { calculateHealthScore, getHealthLabel } from '../score';
import { KeyedViolation } from './diff';

export interface LiveFrameState {
  root: string;
  result: ScanResult;
  /** Health score of the first snapshot, for the "since start" delta. */
  initialScore: number;
  added: KeyedViolation[];
  resolved: KeyedViolation[];
  filesWatched: number;
  updatedAt: Date;
  /** Shown as a warning line (e.g. config failed to load). */
  warning?: string;
  /** `--serve` feed; shown in the TTY frame (the screen is redrawn, so it can't be printed once). */
  feed?: { url: string; token: string };
}

const MAX_CHANGES = 8;
const TOP_FILES = 5;

function rel(root: string, file: string): string {
  return path.relative(path.resolve(root), path.resolve(file)).split(path.sep).join('/');
}

function scoreColor(score: number): (s: string) => string {
  return score >= 70 ? pc.green : score >= 40 ? pc.yellow : pc.red;
}

function formatDelta(delta: number): string {
  if (delta === 0) return pc.dim('±0');
  return delta > 0 ? pc.green(`▲ +${delta}`) : pc.red(`▼ ${delta}`);
}

function severityIcon(v: Violation): string {
  return v.severity === 'error' ? pc.red('✖') : v.severity === 'warning' ? pc.yellow('⚠') : pc.blue('ℹ');
}

function violationLine(root: string, sign: string, { violation: v }: KeyedViolation): string {
  const where = pc.dim(`${rel(root, v.file)}:${v.line}`);
  return `  ${sign} ${severityIcon(v)} ${v.rule.padEnd(22)} ${where}  ${pc.dim(v.message)}`;
}

/** Full-screen frame for a TTY. */
export function renderFrame(state: LiveFrameState): string {
  const { root, result, initialScore } = state;
  const { current } = calculateHealthScore(result);
  const { errors, warnings, infos, total } = result.summary;
  const width = 30;
  const filled = Math.round((current / 100) * width);
  const color = scoreColor(current);
  const lines: string[] = [];

  lines.push(`${pc.cyan('⚡')} ${pc.bold('remediation live')} ${pc.dim(path.resolve(root))}`);
  lines.push('');
  lines.push(
    `  ${color('█'.repeat(filled))}${pc.dim('░'.repeat(width - filled))}  ${pc.bold(String(current))}/100  ` +
    `${pc.dim(getHealthLabel(current))}  ${formatDelta(current - initialScore)} ${pc.dim('since start')}`
  );
  lines.push(
    `  ${pc.red(`${errors} errors`)}  ${pc.yellow(`${warnings} warnings`)}  ${pc.blue(`${infos} infos`)}` +
    `  ${pc.dim(`${total} total in ${result.files.length} files`)}`
  );

  if (state.warning) {
    lines.push('', `  ${pc.yellow('⚠')} ${state.warning}`);
  }

  if (state.added.length > 0 || state.resolved.length > 0) {
    lines.push('', pc.bold('Last change:'));
    for (const a of state.added.slice(0, MAX_CHANGES)) lines.push(violationLine(root, pc.red('+'), a));
    for (const r of state.resolved.slice(0, MAX_CHANGES)) lines.push(violationLine(root, pc.green('−'), r));
    const hidden = Math.max(0, state.added.length - MAX_CHANGES) + Math.max(0, state.resolved.length - MAX_CHANGES);
    if (hidden > 0) lines.push(pc.dim(`  … and ${hidden} more`));
  }

  if (result.files.length > 0) {
    const top = [...result.files].sort((a, b) => b.violations.length - a.violations.length).slice(0, TOP_FILES);
    lines.push('', pc.bold('Top offenders:'));
    for (const f of top) {
      lines.push(`  ${pc.yellow(String(f.violations.length).padStart(3))}  ${pc.dim(rel(root, f.path))}`);
    }
  } else {
    lines.push('', pc.green('✓ No violations'));
  }

  if (state.feed) {
    lines.push('', `${pc.bold('Feed')} ${pc.cyan(state.feed.url)}  ${pc.dim('token')} ${state.feed.token}`);
  }

  lines.push('', pc.dim(`watching ${state.filesWatched} files · updated ${state.updatedAt.toLocaleTimeString()} · Ctrl+C to exit`));
  return lines.join('\n');
}

/** Plain log lines for non-TTY output (CI logs, pipes). */
export function renderLogLines(state: LiveFrameState): string[] {
  const { current } = calculateHealthScore(state.result);
  const { errors, warnings, infos } = state.result.summary;
  const time = state.updatedAt.toLocaleTimeString();
  const lines = [
    `[${time}] score ${current}/100 (${current - state.initialScore >= 0 ? '+' : ''}${current - state.initialScore} since start) ` +
    `${errors}E ${warnings}W ${infos}I`,
  ];
  for (const a of state.added) lines.push(stripColor(violationLine(state.root, '+', a)));
  for (const r of state.resolved) lines.push(stripColor(violationLine(state.root, '-', r)));
  if (state.warning) lines.push(`  warning: ${state.warning}`);
  return lines;
}

function stripColor(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\u001b\[[0-9;]*m/g, '');
}
