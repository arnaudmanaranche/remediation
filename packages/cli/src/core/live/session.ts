import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { FileViolation, Rule, ScanResult } from '../types';
import {
  ScanContext,
  DEFAULT_EXTENSIONS,
  buildScanResult,
  collectFiles,
  createScanContext,
  detectProjectViolations,
  isScannableDirectory,
  isScannableFile,
  mergeFileViolations,
  scanFile,
} from '../scanner';
import { applyBaseline } from '../baseline';
import { loadConfigStrict } from '../config';

const CONFIG_FILE = 'remediation.config.js';

export interface LiveSessionOptions {
  extensions?: string[];
  /** Run the global rules (`drift`, `token-bypass`). Off = faster, but scores differ from `scan`. */
  projectRules?: boolean;
  /** Apply `.remediation-baseline.json` like `scan` does. */
  baseline?: boolean;
}

export interface ChangeOutcome {
  /** Files whose cached result was recomputed or dropped. */
  filesUpdated: number;
  /** The config file changed and everything was rescanned. */
  configReloaded: boolean;
  /** Global rules may now be stale and should be re-run. */
  projectDirty: boolean;
  /** Config failed to load; the previous config is still in effect. */
  configError?: string;
}

function isDirectory(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

interface CacheEntry {
  hash: string;
  result: FileViolation | null;
}

/**
 * Incremental scan state for a directory. File rules are cached per file by
 * content hash; global rules are cached as a whole and re-run on demand via
 * `refreshProjectRules()` because one edit can affect other files.
 *
 * Invariant (tested): `snapshot()` equals a cold `scanProject` of the same tree.
 */
export class LiveSession {
  private ctx: ScanContext;
  private readonly cache = new Map<string, CacheEntry>();
  private projectCache: FileViolation[] = [];
  private readonly extensions: string[];
  private readonly runProjectRules: boolean;
  private readonly useBaseline: boolean;
  private configFingerprint: string;

  constructor(
    readonly root: string,
    private readonly rules: Rule[],
    options: LiveSessionOptions = {}
  ) {
    if (!fs.statSync(root).isDirectory()) {
      throw new Error(`live mode needs a directory, got a file: ${root}`);
    }
    this.extensions = options.extensions ?? DEFAULT_EXTENSIONS;
    this.runProjectRules = options.projectRules ?? true;
    this.useBaseline = options.baseline ?? true;
    this.ctx = createScanContext(root, rules);
    this.configFingerprint = this.readConfigFingerprint();
  }

  get filesWatched(): number {
    return this.cache.size;
  }

  /** Initial full scan. */
  async start(): Promise<void> {
    this.sync();
    await this.refreshProjectRules();
  }

  /** Reconcile the cache with the tree on disk (adds, edits, deletes). */
  sync(): number {
    const onDisk = new Set(collectFiles(this.root, this.extensions, this.ctx.config));
    let updated = 0;

    for (const file of this.cache.keys()) {
      if (!onDisk.has(file)) {
        this.cache.delete(file);
        updated++;
      }
    }
    for (const file of onDisk) if (this.refreshFile(file)) updated++;
    return updated;
  }

  /** Apply watcher events (paths relative to `root`). */
  applyChanges(relPaths: string[]): ChangeOutcome {
    const outcome: ChangeOutcome = { filesUpdated: 0, configReloaded: false, projectDirty: false };

    const unknownEvent = relPaths.includes('');
    const touchesConfig = relPaths.some(p => path.basename(p) === CONFIG_FILE && path.dirname(p) === '.');

    if (touchesConfig || unknownEvent) {
      // Only pay for a reload + full rescan when the config really changed. A
      // filename-less event (or a touch) with the same content just reconciles.
      const fingerprint = this.readConfigFingerprint();
      if (fingerprint !== this.configFingerprint) {
        this.configFingerprint = fingerprint;
        const reload = this.reloadConfig();
        outcome.configReloaded = reload.reloaded;
        outcome.configError = reload.error;
        if (reload.reloaded) {
          this.cache.clear();
          outcome.filesUpdated = this.sync();
          outcome.projectDirty = true;
          return outcome;
        }
      }
      // Config unchanged, or temporarily invalid (old one kept): an "unknown
      // file" event still means something changed, so reconcile with it.
      if (unknownEvent) {
        outcome.filesUpdated += this.sync();
        outcome.projectDirty = true;
      }
    }

    for (const rel of relPaths) {
      if (!rel) continue;
      const abs = path.join(this.root, rel);

      if (!isDirectory(abs) && isScannableFile(this.root, rel, this.extensions, this.ctx.config)) {
        outcome.projectDirty = true;
        if (this.refreshFile(abs)) outcome.filesUpdated++;
        continue;
      }

      // Recursive fs.watch (macOS) may report only a directory when it is
      // renamed, moved or deleted, with no events for its children. Reconcile
      // the subtree (also covers a deleted path that was a directory).
      if (isScannableDirectory(this.root, rel, this.ctx.config)) {
        const updated = this.reconcileSubtree(abs);
        if (updated > 0) {
          outcome.filesUpdated += updated;
          outcome.projectDirty = true;
        }
      }
    }

    return outcome;
  }

  async refreshProjectRules(): Promise<void> {
    this.projectCache = this.runProjectRules && this.ctx.projectRules.length > 0
      ? await detectProjectViolations(this.root, this.ctx)
      : [];
  }

  snapshot(): ScanResult {
    const fileResults = [...this.cache.values()]
      .map(e => e.result)
      .filter((r): r is FileViolation => r !== null);
    const merged = mergeFileViolations(fileResults, this.projectCache);
    merged.sort((a, b) => a.path.localeCompare(b.path));

    const result = buildScanResult(merged);
    return this.useBaseline ? applyBaseline(result, this.root).result : result;
  }

  /** Recompute one file if its content changed (or it was deleted). Returns true if the cache changed. */
  private refreshFile(file: string): boolean {
    let content: string;
    try {
      content = fs.readFileSync(file, 'utf-8');
    } catch {
      return this.cache.delete(file);
    }

    const hash = crypto.createHash('sha1').update(content).digest('hex');
    if (this.cache.get(file)?.hash === hash) return false;

    this.cache.set(file, { hash, result: scanFile({ path: file, content }, this.ctx) });
    return true;
  }

  /** Re-sync cached files under `dir` with disk (dir may have been deleted or just appeared). */
  private reconcileSubtree(dir: string): number {
    const prefix = dir + path.sep;
    const present = new Set(isDirectory(dir) ? collectFiles(dir, this.extensions, this.ctx.config) : []);
    let updated = 0;

    for (const file of [...this.cache.keys()]) {
      if (file.startsWith(prefix) && !present.has(file)) {
        this.cache.delete(file);
        updated++;
      }
    }
    for (const file of present) if (this.refreshFile(file)) updated++;
    return updated;
  }

  /** Content hash of the config file ('absent' when there is none). */
  private readConfigFingerprint(): string {
    try {
      return crypto.createHash('sha1').update(fs.readFileSync(path.join(this.root, CONFIG_FILE))).digest('hex');
    } catch {
      return 'absent';
    }
  }

  private reloadConfig(): { reloaded: boolean; error?: string } {
    // loadConfig() swallows errors and falls back to defaults; a half-typed
    // config would silently reset ignores/rules. Load strictly — once, so a
    // stateful config module isn't executed twice — and keep the old context on failure.
    try {
      const config = loadConfigStrict(this.root);
      this.ctx = createScanContext(this.root, this.rules, config);
      return { reloaded: true };
    } catch (error) {
      return { reloaded: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
}
