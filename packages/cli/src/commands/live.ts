import { Command } from 'commander';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import pc from 'picocolors';
import { allRules } from '../core/index';
import { LiveSession } from '../core/live/session';
import { watchDirectory } from '../core/live/watcher';
import { keyViolations, diffViolations, summariesEqual, KeyedViolation } from '../core/live/diff';
import { renderFrame, renderLogLines, LiveFrameState } from '../core/live/render';
import { buildReadyEvent, buildUpdateEvent, buildErrorEvent } from '../core/live/events';
import { calculateHealthScore } from '../core/score';
import { startLiveServer, LiveServer } from '../core/live/server';
import { version } from '../../package.json';
import { withTelemetry } from '../telemetry/instrument';

const PROJECT_RULES_DEBOUNCE_MS = 1000;
const DEFAULT_SERVE_PORT = '7421';
const MIN_TOKEN_LENGTH = 12;

interface LiveOptions {
  json?: boolean;
  once?: boolean;
  failOn?: string;
  projectRules?: boolean;
  ignoreBaseline?: boolean;
  serve?: boolean;
  port?: string;
  token?: string;
}

export function registerLiveCommand(program: Command) {
  program
    .command('live')
    .description('Watch a directory and show design-token drift update in real time')
    .option('--json', 'Emit NDJSON events (ready / update / error) instead of a terminal view', false)
    .option('--once', 'Scan once, print, and exit (exit code 1 per --fail-on) — for CI', false)
    .option('--fail-on <severity>', 'With --once: exit 1 on this severity or worse (error, warning)', 'error')
    .option('--no-project-rules', 'Skip global rules (drift, token-bypass): faster, but scores differ from `scan`')
    .option('--serve', 'Also serve a read-only feed on 127.0.0.1 (GET /state, SSE /events) for dev overlays', false)
    .option('--port <port>', 'With --serve: port to listen on (0 = pick a free one)', DEFAULT_SERVE_PORT)
    .option('--token <token>', 'With --serve: fixed access token (default: random per run)')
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

        const port = Number(options.port ?? DEFAULT_SERVE_PORT);
        // Compare by source, not value: an explicit `--port 7421` equals the default.
        const portGivenOnCli = command.getOptionValueSource('port') === 'cli';
        if (options.serve) {
          const problem =
            options.once ? '--serve cannot be combined with --once' :
            !/^\d+$/.test(options.port ?? DEFAULT_SERVE_PORT) || port > 65535 ? `--port must be 0-65535, got "${options.port}"` :
            options.token !== undefined && options.token.length < MIN_TOKEN_LENGTH ? `--token must be at least ${MIN_TOKEN_LENGTH} characters` :
            undefined;
          if (problem) {
            console.error(pc.red(problem));
            process.exitCode = 2;
            return;
          }
        } else if (options.token !== undefined || portGivenOnCli) {
          console.error(pc.red('--port and --token only apply with --serve'));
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

        let server: LiveServer | undefined;
        const token = options.token ?? crypto.randomBytes(16).toString('hex');
        if (options.serve) {
          try {
            server = await startLiveServer({
              port,
              token,
              version,
              getState: () => buildReadyEvent(watchPath, result, keys, session.filesWatched),
            });
          } catch (error) {
            console.error(pc.red(`could not start feed server: ${error instanceof Error ? error.message : String(error)}`));
            process.exitCode = 1;
            return;
          }
        }

        const emit = (added: KeyedViolation[], resolved: KeyedViolation[], warning?: string) => {
          const state: LiveFrameState = {
            root: watchPath, result, initialScore, added, resolved,
            filesWatched: session.filesWatched, updatedAt: new Date(), warning,
            feed: server ? { url: server.url, token } : undefined,
          };
          const event = buildUpdateEvent(watchPath, result, added, resolved, warning, state.updatedAt);
          server?.broadcast(event);
          if (options.json) {
            console.log(JSON.stringify(event));
          } else if (process.stdout.isTTY) {
            process.stdout.write('\x1b[2J\x1b[H' + renderFrame(state) + '\n');
          } else {
            console.log(renderLogLines(state).join('\n'));
          }
        };

        const reportError = (message: string) => {
          const event = buildErrorEvent(message);
          server?.broadcast(event);
          if (options.json) {
            console.log(JSON.stringify(event));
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
          console.log(JSON.stringify(buildReadyEvent(watchPath, result, keys, session.filesWatched)));
        } else {
          emit([], []);
        }
        if (server && (options.json || !process.stdout.isTTY)) {
          // A TTY shows the feed in the frame; machine/log output gets it once, here.
          if (options.json) {
            // stderr, not stdout: stdout must stay a pure ready/update/error NDJSON stream.
            console.error(JSON.stringify({ type: 'listening', at: new Date().toISOString(), url: server.url, token }));
          } else {
            console.log(`feed: ${server.url}  token: ${token}`);
          }
        }

        span?.setAttributes({ 'live.once': Boolean(options.once), 'live.serve': Boolean(options.serve), 'live.files_watched': session.filesWatched });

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
          await server?.close();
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
        await server?.close();

        recordSessionAttributes();
      });
    });
}
