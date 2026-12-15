/**
 * scripts/retry-with-timeout.sh, which bounds CI's `playwright install --with-deps` (#669): each attempt has a time limit,
 * a failed or timed-out attempt is retried up to the count, the first success ends it, and the last status is returned.
 * Runs scratch commands only.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const script = join(__dirname, '..', 'scripts', 'retry-with-timeout.sh');
const dir = mkdtempSync(join(tmpdir(), 'daemon-zero-retry-'));
const counter = join(dir, 'attempts');
const hasTimeout = spawnSync('timeout', ['--version']).status === 0;

function run(args: string[], extra: Record<string, string> = {}) {
  return spawnSync('bash', [script, ...args], { env: { ...process.env, ...extra }, encoding: 'utf8', timeout: 20_000 });
}
/** A command that records each attempt and succeeds from attempt `from` on (never, if 0). */
const flaky = (from: number) => ['bash', '-c', `echo x >> ${counter}; test $(wc -l < ${counter}) -ge ${String(from)} && test ${String(from)} -gt 0`];
/** A scratch file under this spec's own temporary directory. */
// eslint-disable-next-line security/detect-non-literal-fs-filename
const read = (path: string) => readFileSync(path, 'utf8');
const attempts = () => { try { return read(counter).split('\n').filter(Boolean).length; } catch { return 0; } };

afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

describe.skipIf(!hasTimeout)('retry-with-timeout.sh', () => {
  it('runs once and passes the output through when the first attempt succeeds', () => {
    rmSync(counter, { force: true });
    const ok = run(['5', '2', ...flaky(1)]);
    expect([ok.status, attempts(), ok.stdout]).toEqual([0, 1, '']);
    expect(run(['5', '2', 'echo', 'ran']).stdout).toBe('ran\n');
  });

  it('retries a failed attempt and stops at the first success, running RETRY_BEFORE between attempts only', () => {
    rmSync(counter, { force: true });
    const marker = join(dir, 'before');
    const ok = run(['5', '3', ...flaky(2)], { RETRY_BEFORE: `echo y >> ${marker}` });
    expect([ok.status, attempts()]).toEqual([0, 2]);
    expect(read(marker)).toBe('y\n');
    expect(ok.stdout).toContain('::warning::attempt 1 of 3 failed with status 1');
  });

  it('gives up after the count with the last status, and no RETRY_BEFORE after the last attempt', () => {
    rmSync(counter, { force: true });
    const marker = join(dir, 'after-last');
    const failed = run(['5', '2', ...flaky(0)], { RETRY_BEFORE: `echo y >> ${marker}` });
    expect([failed.status, attempts()]).toEqual([1, 2]);
    expect(read(marker)).toBe('y\n');
    expect(run(['5', '1', 'bash', '-c', 'exit 7']).status).toBe(7);
  });

  it('cuts an attempt at its limit, child processes included, and retries it', () => {
    const started = Date.now();
    // The grandchild sleep would hold the pipe open past the limit if only bash were signalled.
    const slow = run(['1', '2', 'bash', '-c', 'sleep 30 & wait']);
    expect(slow.status).toBe(124);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(slow.stdout.match(/timed out after 1 s/g)).toHaveLength(2);
  });

  it('bounds RETRY_BEFORE by RETRY_BEFORE_LIMIT and retries anyway when it fails or overruns', () => {
    rmSync(counter, { force: true });
    const started = Date.now();
    const ok = run(['5', '2', ...flaky(2)], { RETRY_BEFORE: 'sleep 30', RETRY_BEFORE_LIMIT: '1' });
    expect([ok.status, attempts()]).toEqual([0, 2]);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(ok.stdout).toContain("before retry 2, 'sleep 30' exited with status 124; retrying anyway");
  });

  it('calls a SIGKILL from elsewhere a failure, not a timeout', () => {
    const killed = run(['30', '1', 'bash', '-c', 'kill -KILL $$']);
    expect(killed.status).toBe(137);
    expect(killed.stdout).toContain('attempt 1 of 1 failed with status 137');
  });

  it('refuses a malformed call', () => {
    for (const args of [[], ['5', '2'], ['0', '2', 'true'], ['5', 'x', 'true'], ['-1', '2', 'true']]) expect(run(args).status, args.join(' ')).toBe(2);
  });
});
