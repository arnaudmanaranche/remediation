import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';

const fake = vi.hoisted(() => ({ watcher: undefined as unknown }));

vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return { ...actual, watch: vi.fn(() => fake.watcher) };
});

import { watchDirectory } from './watcher';

describe('watchDirectory', () => {
  it('forwards watcher errors instead of letting them crash the process', () => {
    const emitter = Object.assign(new EventEmitter(), { close: vi.fn() });
    fake.watcher = emitter;

    const onError = vi.fn();
    watchDirectory('/some/dir', () => {}, 10, onError);

    const error = new Error('ENOSPC: watch limit');
    expect(() => emitter.emit('error', error)).not.toThrow();
    expect(onError).toHaveBeenCalledWith(error);
  });
});
