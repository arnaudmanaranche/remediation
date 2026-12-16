import { describe, it, expect, vi, afterEach } from 'vitest';
import { Command } from 'commander';
import { registerLiveCommand } from './live';

async function run(...args: string[]): Promise<{ exitCode: number | string | undefined; errors: string }> {
  const program = new Command().option('--no-telemetry');
  program.exitOverride();
  registerLiveCommand(program);
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  process.exitCode = undefined;
  try {
    await program.parseAsync(['node', 'remediation', '--no-telemetry', 'live', ...args]);
    return { exitCode: process.exitCode, errors: spy.mock.calls.map(c => c.join(' ')).join('\n') };
  } finally {
    spy.mockRestore();
    process.exitCode = undefined;
  }
}

afterEach(() => vi.restoreAllMocks());

describe('live option validation', () => {
  it('rejects --port without --serve, even when it equals the default', async () => {
    const r = await run('.', '--port', '7421');
    expect(r.exitCode).toBe(2);
    expect(r.errors).toContain('--port and --token only apply with --serve');
  });

  it('rejects --token without --serve', async () => {
    const r = await run('.', '--token', 'abcdefghijklmnop');
    expect(r.exitCode).toBe(2);
    expect(r.errors).toContain('only apply with --serve');
  });

  it('rejects --serve with --once', async () => {
    const r = await run('.', '--serve', '--once');
    expect(r.exitCode).toBe(2);
    expect(r.errors).toContain('--serve cannot be combined with --once');
  });

  it.each([['70000'], ['abc'], ['-1']])('rejects invalid --port %s', async (port) => {
    const r = await run('.', '--serve', '--port', port);
    expect(r.exitCode).toBe(2);
    expect(r.errors).toContain('--port must be 0-65535');
  });

  it('rejects a too-short --token', async () => {
    const r = await run('.', '--serve', '--token', 'short');
    expect(r.exitCode).toBe(2);
    expect(r.errors).toContain('--token must be at least 12 characters');
  });
});
