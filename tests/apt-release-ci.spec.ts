/**
 * scripts/apt-release-ci.sh, run before CI retries a timed-out `playwright install --with-deps` (#669, SS1 on #734): it
 * stops leftover apt and dpkg processes (KILL after a grace period), waits a bounded time for the lock files, then runs the
 * configure step under its own limit. Run without root: scratch processes under unique names, a scratch lock file and a
 * scratch configure command, through the script's APT_RELEASE_* variables. The real names, locks and sudo are pinned below.
 * Without its tools the spec skips, except under CI (`CI` set), where that fails the run, as audio-assets does.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

const script = join(__dirname, '..', 'scripts', 'apt-release-ci.sh');
const dir = mkdtempSync(join(tmpdir(), 'daemon-zero-apt-release-'));
// Copies of bash under names nothing else on the machine uses, standing in for apt-get and dpkg. Not copies of sleep: a
// multicall coreutils (the hosted runner's) picks the utility by its own name, so a renamed sleep never ran there (#734).
const [fakeApt, fakeDpkg] = ['zzaptget', 'zzdpkg'].map((name) => join(dir, name));
const lock = join(dir, 'lock');
const configured = join(dir, 'configured');
// Every path here is this spec's scratch directory, the system tool directories or the repository's own files, never input.
/* eslint-disable security/detect-non-literal-fs-filename */
const has = (path: string) => existsSync(path);
const read = (path: string) => readFileSync(path, 'utf8');
const tools = ['sleep', 'bash', 'pkill', 'ps', 'fuser', 'timeout'].every((tool) => ['/bin', '/usr/bin'].some((at) => has(join(at, tool))));
if (tools) {
  copyFileSync('/bin/bash', fakeApt ?? '');
  copyFileSync('/bin/bash', fakeDpkg ?? '');
  writeFileSync(lock, '');
}
/* eslint-enable security/detect-non-literal-fs-filename */
const base = { APT_RELEASE_SUDO: '', APT_RELEASE_NAMES: 'zzaptget|zzdpkg', APT_RELEASE_LOCKS: lock, APT_RELEASE_GRACE: '2',
  APT_RELEASE_LOCK_WAIT: '2', APT_RELEASE_CONFIGURE: `touch ${configured}`, APT_RELEASE_CONFIGURE_LIMIT: '5' };
const started: ChildProcess[] = [];

/** Spawns a leftover process; node reaps it once killed, and the script does not count a zombie as alive anyway. */
function leftover(command: string, args: string[]): ChildProcess {
  const child = spawn(command, args, { stdio: 'ignore' });
  started.push(child);
  return child;
}
const exited = (child: ChildProcess) => child.exitCode !== null || child.signalCode !== null;

/** Runs the script asynchronously, so node keeps reaping the leftovers it kills while it runs. */
function release(extra: Record<string, string> = {}): Promise<{ status: number | null; out: string; ms: number }> {
  const at = Date.now();
  return new Promise((resolve) => {
    const run = spawn('bash', [script], { env: { ...process.env, ...base, ...extra } });
    let out = '';
    run.stdout.on('data', (chunk: Buffer) => { out += chunk.toString(); });
    run.stderr.on('data', (chunk: Buffer) => { out += chunk.toString(); });
    run.on('close', (status) => { resolve({ status, out, ms: Date.now() - at }); });
  });
}
const pause = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
/** Waits until `ready` holds, up to 10 s, rather than a fixed time after spawning: a shard can be slow to start a process. */
async function until(ready: () => boolean, what: string): Promise<void> {
  for (let waited = 0; !ready(); waited += 50) {
    if (waited > 10_000) throw new Error(`not ready after 10 s: ${what}`);
    await pause(50);
  }
}
/** Whether a live (non-zombie) process has exactly this name, as the script itself checks. */
const running = (name: string) => spawnSync('ps', ['-eo', 'stat=,comm='], { encoding: 'utf8' }).stdout
  .split('\n').some((line) => { const [stat, comm] = line.trim().split(/\s+/); return comm === name && !(stat ?? 'Z').startsWith('Z'); });
const lockOpen = () => spawnSync('fuser', [lock]).status === 0;

afterEach(() => {
  for (const child of started.splice(0)) child.kill('SIGKILL');
  rmSync(configured, { force: true });
});
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

// Off CI a machine without them skips the spec below; under CI that would turn it into a no-op, so it fails (#740, SS2 N3).
const onCi = Boolean(process.env.CI);
it('has sleep, bash, pkill, ps, fuser and timeout wherever CI is set, so the checks below cannot be skipped there', () => {
  expect(tools || !onCi, 'CI is set but a tool apt-release-ci.sh and this spec need is missing from /bin and /usr/bin').toBe(true);
});

describe.skipIf(!tools)('apt-release-ci.sh', () => {
  it('with nothing left over and no lock held, runs the configure step and succeeds', async () => {
    const run = await release();
    expect([run.status, has(configured)], run.out).toEqual([0, true]);
  }, 20_000);

  it('stops a leftover that obeys TERM, then configures', async () => {
    // Untrapped, so the default TERM action ends it at once, even while it waits on its sleep.
    const apt = leftover(fakeApt ?? '', ['-c', 'while :; do sleep 0.2; done']);
    await until(() => running('zzaptget'), 'zzaptget');
    const run = await release();
    expect([run.status, has(configured)], run.out).toEqual([0, true]);
    expect(run.out).toContain('stopping leftover apt and dpkg processes');
    expect(run.out).not.toContain('sending KILL');
    expect(exited(apt)).toBe(true);
  }, 20_000);

  it('kills a leftover that ignores TERM once the grace period is over', async () => {
    // It marks itself ready only once the trap is set, so the TERM cannot arrive first.
    const trapped = join(dir, 'trapped');
    const dpkg = leftover(fakeDpkg ?? '', ['-c', `trap '' TERM; touch ${trapped}; while :; do sleep 0.2; done`]);
    await until(() => has(trapped), 'the TERM trap');
    const run = await release({ APT_RELEASE_GRACE: '1' });
    expect([run.status, has(configured)], run.out).toEqual([0, true]);
    expect(run.out).toContain('still running after 1 s, sending KILL');
    expect(dpkg.signalCode).toBe('SIGKILL');
  }, 20_000);

  it('fails within its bound, without configuring, while another process keeps a lock file open', async () => {
    // A plain sleep holding the lock open on fd 3: not a name the script stops, like an image's own apt updater.
    leftover('bash', ['-c', `exec 3<${lock}; exec sleep 60`]);
    await until(lockOpen, 'the lock held open');
    const run = await release({ APT_RELEASE_LOCK_WAIT: '2' });
    expect([run.status, has(configured)], run.out).toEqual([1, false]);
    expect(run.out).toContain('locks still held after 2 s');
    expect(run.ms).toBeLessThan(8_000);
  }, 20_000);

  it('bounds the configure step and returns its status', async () => {
    const slow = await release({ APT_RELEASE_CONFIGURE: 'sleep 30', APT_RELEASE_CONFIGURE_LIMIT: '1' });
    expect(slow.status, slow.out).toBe(124);
    expect(slow.ms).toBeLessThan(8_000);
    const failing = await release({ APT_RELEASE_CONFIGURE: 'false' });
    expect(failing.status).toBe(1);
    expect(failing.out).toContain("'false' failed with status 1");
  }, 20_000);

  it('defaults to stopping apt-get, apt and dpkg as root, the dpkg and apt locks, and dpkg --configure -a; CI runs it before the retry', () => {
    const text = read(script);
    for (const line of ['SUDO="${APT_RELEASE_SUDO-sudo}"', 'NAMES="${APT_RELEASE_NAMES-apt-get|apt|dpkg}"',
      '/var/lib/dpkg/lock-frontend /var/lib/dpkg/lock /var/cache/apt/archives/lock /var/lib/apt/lists/lock',
      'CONFIGURE="${APT_RELEASE_CONFIGURE-dpkg --configure -a}"']) expect(text).toContain(line);
    const workflow = read(join(__dirname, '..', '.github', 'workflows', 'ci.yml'));
    expect(workflow.match(/RETRY_BEFORE: bash scripts\/apt-release-ci\.sh\n\s+run: bash scripts\/retry-with-timeout\.sh 180 2 pnpm exec playwright install --with-deps chromium\n/g)).toHaveLength(2);
  });
});
