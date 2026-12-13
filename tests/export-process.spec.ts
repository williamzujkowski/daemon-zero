/**
 * The production export's process bound (#660): a hung export fails as a timeout within its limit, even when a
 * grandchild holds the output pipes (pnpm -> expo -> Metro workers), and a failed one fails with its own log.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertFinished, groupTarget, runCommand } from './export-process';

const node = process.execPath;
const env = { ...process.env };

describe('runCommand', () => {
  it('kills a hung command at its limit and reports the timeout', async () => {
    const run = await runCommand(node, ['-e', 'console.log("bundling"); setInterval(() => {}, 1000)'], { env, timeoutMs: 1_000 });
    expect(run.timedOut).toBe(true);
    expect(run.ms).toBeLessThan(10_000);
    expect(() => { assertFinished(run, 'expo export', 1_000); }).toThrow(/expo export timed out: killed at its 1000 ms limit/);
    expect(() => { assertFinished(run, 'expo export', 1_000); }).toThrow(/bundling/);
  });

  // spawnSync's own timeout signalled only the wrapper; the grandchild kept the pipes open for minutes.
  it('kills the whole process group, so a grandchild holding the pipes cannot outlive the limit', async () => {
    const grandchild = `require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' }); process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000)`;
    const run = await runCommand(node, ['-e', grandchild], { env, timeoutMs: 1_000 });
    expect(run.timedOut).toBe(true);
    expect(run.ms).toBeLessThan(10_000);
    expect(() => { assertFinished(run, 'expo export', 1_000); }).toThrow(/timed out/);
  });

  it('fails a non-zero exit with its status and log', async () => {
    const run = await runCommand(node, ['-e', 'console.error("Unable to resolve module"); process.exit(3)'], { env, timeoutMs: 10_000 });
    expect(run).toMatchObject({ status: 3, timedOut: false });
    expect(() => { assertFinished(run, 'expo export', 10_000); }).toThrow(/exited with status 3[\s\S]*Unable to resolve module/);
  });

  it('fails a command killed by a signal', async () => {
    const run = await runCommand(node, ['-e', 'process.kill(process.pid, "SIGSEGV")'], { env, timeoutMs: 10_000 });
    expect(run.signal).toBe('SIGSEGV');
    expect(() => { assertFinished(run, 'expo export', 10_000); }).toThrow(/died on SIGSEGV/);
  });

  it('passes a clean exit and keeps its output', async () => {
    const run = await runCommand(node, ['-e', 'console.log("Exported: dist")'], { env, timeoutMs: 10_000 });
    expect(run).toMatchObject({ status: 0, signal: null, timedOut: false });
    expect(run.log).toContain('Exported: dist');
    expect(() => { assertFinished(run, 'expo export', 10_000); }).not.toThrow();
  });

  it('never signals the caller\'s own group or every process: only a real child pid becomes a group (#685 review)', () => {
    // process.kill(-0) signals the caller's own group and process.kill(-1) every process it may signal.
    expect([undefined, 0, 1, -5, Number.NaN, 2.5].map(groupTarget)).toEqual([null, null, null, null, null, null]);
    expect(groupTarget(4242)).toBe(-4242);
  });

  // The export is detached, so a Ctrl-C at the terminal never reaches it: the caller must take its group down (#685 review).
  it.each(['exit', 'SIGTERM', 'SIGINT'] as const)('leaves no orphaned group when the caller ends by %s mid-run', async (how) => {
    // The paths are this test's own temporary directory and source file.
    const dir = mkdtempSync(join(tmpdir(), 'export-orphan-'));
    const pidFile = join(dir, 'pid');
    const command = `require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000)`;
    const caller = `const { runCommand } = await import(${JSON.stringify(join(__dirname, 'export-process.ts'))});
      void runCommand(process.execPath, ['-e', ${JSON.stringify(command)}], { env: process.env, timeoutMs: 60_000 });
      const fs = await import('node:fs');
      const ready = setInterval(() => { if (fs.existsSync(${JSON.stringify(pidFile)})) { clearInterval(ready); ${how === 'exit' ? 'process.exit(0);' : "process.stdout.write('ready');"} } }, 20);
      setInterval(() => {}, 1000);`;
    const parent = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', caller], { stdio: ['ignore', 'pipe', 'inherit'] });
    if (how !== 'exit') parent.stdout.once('data', () => { parent.kill(how); });
    await new Promise((resolve) => parent.once('exit', resolve));
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const pid = Number(readFileSync(pidFile, 'utf8'));
    expect(pid).toBeGreaterThan(1);
    const alive = (): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
    for (let wait = 0; wait < 50 && alive(); wait++) await new Promise((resolve) => setTimeout(resolve, 100));
    const survived = alive();
    if (survived) process.kill(pid, 'SIGKILL');
    expect(survived, 'the detached command outlived its caller').toBe(false);
  }, 30_000);

  it('rejects when the command cannot start', async () => {
    await expect(runCommand('/nonexistent/daemon-zero-export', [], { env, timeoutMs: 1_000 })).rejects.toThrow(/ENOENT/);
  });

  it('keeps only the tail of a long log', async () => {
    const run = await runCommand(node, ['-e', 'process.stdout.write("x".repeat(9000) + "END"); process.exit(1)'], { env, timeoutMs: 10_000 });
    let message = '';
    try { assertFinished(run, 'expo export', 10_000); } catch (error) { message = (error as Error).message; }
    expect(message).toMatch(/\.\.\.x+END$/);
    expect(message.length).toBeLessThan(4_200);
  });
});
