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
  debounceMs = 100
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

  return {
    close() {
      clearTimeout(timer);
      watcher.close();
    },
  };
}
