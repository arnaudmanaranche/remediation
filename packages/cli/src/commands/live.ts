import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import pc from 'picocolors';
import { allRules } from '../core/index';
import { LiveSession } from '../core/live/session';
import { watchDirectory } from '../core/live/watcher';
import { keyViolations, diffViolations, summariesEqual, KeyedViolation } from '../core/live/diff';
import { renderFrame, renderLogLines, LiveFrameState } from '../core/live/render';
import { calculateHealthScore } from '../core/score';
import { withTelemetry } from '../telemetry/instrument';

const PROJECT_RULES_DEBOUNCE_MS = 1000;

interface LiveOptions {
  json?: boolean;
  once?: boolean;
  failOn?: string;
  projectRules?: boolean;
  ignoreBaseline?: boolean;
}

function toEvent(root: string, k: KeyedViolation) {
  const v = k.violation;
  return {
    id: k.id,
    rule: v.rule,
    severity: v.severity,
    file: path.relative(path.resolve(root), path.resolve(v.file)).split(path.sep).join('/'),
    line: v.line,
    column: v.column,
    message: v.message,
  };
}

export function registerLiveCommand(program: Command) {
  program
    .command('live')
    .description('Watch a directory and show design-token drift update in real time')
    .option('--json', 'Emit NDJSON events (ready / update / error) instead of a terminal view', false)
    .option('--once', 'Scan once, print, and exit (exit code 1 per --fail-on) — for CI', false)
    .option('--fail-on <severity>', 'With --once: exit 1 on this severity or worse (error, warning)', 'error')
    .option('--no-project-rules', 'Skip global rules (drift, token-bypass): faster, but scores differ from `scan`')
    .option('--ignore-baseline', 'Ignore .remediation-baseline.json even if it exists', false)
    .argument('[path]', 'Directory to watch', '.')
    .action(async (watchPath: string, options: LiveOptions, command: Command) => {
      await withTelemetry('live', command.parent?.opts().telemetry, async (span) => {
        if (!fs.existsSync(watchPath) || !fs.statSync(watchPath).isDirectory()) {
          console.error(pc.red(`live needs a directory: ${watchPath}`));
          process.exitCode = 2;
          return;
        }
        if (!['error', 'warning'].includes(options.failOn ?? 'error')) {
          console.error(pc.red(`--fail-on must be "error" or "warning", got "${options.failOn}"`));
          process.exitCode = 2;
          return;
        }

        const session = new LiveSession(watchPath, allRules, {
          projectRules: options.projectRules !== false,
          baseline: !options.ignoreBaseline,
        });
        const startedAt = Date.now();
        await session.start();

        let result = session.snapshot();
        let keys = keyViolations(result, watchPath);
        let lastSummary = result.summary;
        const initialScore = calculateHealthScore(result).current;
        let updates = 0;
        let projectRuns = options.projectRules === false ? 0 : 1; // start() ran them once unless disabled

        const emit = (added: KeyedViolation[], resolved: KeyedViolation[], warning?: string) => {
          const state: LiveFrameState = {
            root: watchPath, result, initialScore, added, resolved,
            filesWatched: session.filesWatched, updatedAt: new Date(), warning,
          };
          if (options.json) {
            const { current } = calculateHealthScore(result);
            console.log(JSON.stringify({
              type: warning && added.length + resolved.length === 0 ? 'error' : 'update',
              at: state.updatedAt.toISOString(),
              score: current,
              summary: result.summary,
              added: added.map(a => toEvent(watchPath, a)),
              resolved: resolved.map(r => toEvent(watchPath, r)),
              ...(warning ? { warning } : {}),
            }));
          } else if (process.stdout.isTTY) {
            process.stdout.write('\x1b[2J\x1b[H' + renderFrame(state) + '\n');
          } else {
            console.log(renderLogLines(state).join('\n'));
          }
        };

        const reportError = (message: string) => {
          if (options.json) {
            console.log(JSON.stringify({ type: 'error', at: new Date().toISOString(), message }));
          } else {
            console.error(pc.red(`live: ${message}`));
          }
        };

        const publish = (warning?: string) => {
          result = session.snapshot();
          const next = keyViolations(result, watchPath);
          const { added, resolved } = diffViolations(keys, next);
          keys = next;
          // A config reload can change severities (hence the score) while every
          // violation id stays the same, so identity changes alone aren't enough.
          const summaryChanged = !summariesEqual(lastSummary, result.summary);
          lastSummary = result.summary;
          updates++;
          if (added.length > 0 || resolved.length > 0 || summaryChanged || warning) emit(added, resolved, warning);
        };

        // Initial frame: everything currently present counts as "added" for NDJSON consumers.
        if (options.json) {
          const { current } = calculateHealthScore(result);
          console.log(JSON.stringify({
            type: 'ready', at: new Date().toISOString(), score: current, summary: result.summary,
            files: session.filesWatched,
            violations: [...keys].map(([id, violation]) => toEvent(watchPath, { id, violation })),
          }));
        } else {
          emit([], []);
        }

        span?.setAttributes({ 'live.once': Boolean(options.once), 'live.files_watched': session.filesWatched });

        if (options.once) {
          const failing = options.failOn === 'warning'
            ? result.summary.errors + result.summary.warnings
            : result.summary.errors;
          if (failing > 0) process.exitCode = 1;
          return;
        }

        // Watch-mode counters; also recorded on the early exit when the watcher can't start.
        const recordSessionAttributes = () => span?.setAttributes({
          'live.updates': updates,
          'live.project_rule_runs': projectRuns,
          'live.duration_s': Math.round((Date.now() - startedAt) / 1000),
        });

        // Watch mode: serialize work so overlapping saves can't interleave scans.
        let chain: Promise<void> = Promise.resolve();
        const enqueue = (job: () => Promise<void> | void) => {
          chain = chain.then(job).catch(err => {
            // Rejections aren't always Errors; consumers must see that updates may have stopped.
            reportError(`scan failed: ${err instanceof Error ? err.message : String(err)}`);
          });
        };

        let projectTimer: NodeJS.Timeout | undefined;
        const scheduleProjectRules = () => {
          if (options.projectRules === false) return;
          clearTimeout(projectTimer);
          projectTimer = setTimeout(() => enqueue(async () => {
            await session.refreshProjectRules();
            projectRuns++;
            publish();
          }), PROJECT_RULES_DEBOUNCE_MS);
        };

        let stopWatching: () => void = () => {};
        let watcher: ReturnType<typeof watchDirectory>;
        try {
          watcher = watchDirectory(watchPath, (rels) => enqueue(() => {
            const outcome = session.applyChanges(rels);
            const warning = outcome.configError ? `remediation.config.js not reloaded: ${outcome.configError}` : undefined;
            if (outcome.filesUpdated > 0 || warning) publish(warning);
            if (outcome.projectDirty) scheduleProjectRules();
          }), undefined, (error) => {
            // The watch itself failed (tree removed, watch limit hit): nothing more will arrive.
            reportError(`file watcher failed: ${error.message}`);
            process.exitCode = 1;
            stopWatching();
          });
        } catch (error) {
          // fs.watch throws synchronously when it can't start (no recursive support on
          // old Linux Node, EMFILE/ENOSPC, EACCES) — it never reaches the 'error' event.
          reportError(`could not start file watcher: ${error instanceof Error ? error.message : String(error)}`);
          process.exitCode = 1;
          recordSessionAttributes();
          return;
        }

        await new Promise<void>((resolve) => {
          stopWatching = () => {
            clearTimeout(projectTimer);
            watcher.close();
            resolve();
          };
          process.once('SIGINT', stopWatching);
          process.once('SIGTERM', stopWatching);
        });
        await chain;

        recordSessionAttributes();
      });
    });
}
