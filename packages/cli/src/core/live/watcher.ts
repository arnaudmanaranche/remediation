import * as fs from 'fs';
import * as path from 'path';

export interface DirectoryWatcher {
  close(): void;
}

const NOISE = new Set(['node_modules', '.git']);

/**
 * Debounced recursive watch (`fs.watch` recursive: macOS, Windows, Linux Node ≥ 20).
 * Calls `onChange` with the unique paths (relative to `root`) touched in the
 * window. An empty string means "unknown file — rescan everything".
 */
export function watchDirectory(
  root: string,
  onChange: (relPaths: string[]) => void,
  debounceMs = 100,
  onError?: (error: Error) => void
): DirectoryWatcher {
  let pending = new Set<string>();
  let timer: NodeJS.Timeout | undefined;

  const watcher = fs.watch(root, { recursive: true }, (_event, filename) => {
    const rel = filename ? filename.toString() : '';
    if (rel && rel.split(path.sep).some(seg => NOISE.has(seg))) return;

    pending.add(rel);
    clearTimeout(timer);
    timer = setTimeout(() => {
      const batch = [...pending];
      pending = new Set();
      onChange(batch);
    }, debounceMs);
  });

  // Without a listener, an 'error' event (watched tree removed, watch limit hit)
  // is thrown as an uncaught exception and kills the process.
  watcher.on('error', (error) => onError?.(error));

  return {
    close() {
      clearTimeout(timer);
      watcher.close();
    },
  };
}
