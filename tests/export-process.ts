/**
 * Runs a build command (the production `expo export`) in its own process group and bounds it with a limit that holds:
 * at the limit the whole group is killed, so a grandchild holding the output pipes cannot outlive it (#660). A run
 * that timed out, died on a signal or exited non-zero fails as exactly that, before any caller counts its output.
 */
import { spawn } from 'node:child_process';

export interface CommandRun {
  readonly status: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly timedOut: boolean;
  readonly ms: number;
  readonly log: string;
}

export interface CommandOptions {
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
}

/**
 * The process group to signal for a child with this pid: its negative pid, or null when there is no real child pid. A
 * missing pid or 0 would make `process.kill(-pid)` signal the caller's own group, and 1 every process (#685 review).
 */
export function groupTarget(pid: number | undefined): number | null {
  return pid !== undefined && Number.isInteger(pid) && pid > 1 ? -pid : null;
}

/** Spawns `command` detached (its own process group) and resolves when every process holding its pipes has exited. */
export function runCommand(command: string, args: readonly string[], options: CommandOptions): Promise<CommandRun> {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: options.env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    let timedOut = false;
    // A negative pid signals the group: pnpm, expo and Metro's workers alike.
    const killGroup = (): void => {
      const group = groupTarget(child.pid);
      try { if (group === null) child.kill('SIGKILL'); else process.kill(group, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
    };
    const orphans = watchCaller(killGroup);
    child.stdout.setEncoding('utf8').on('data', (text: string) => { log += text; });
    child.stderr.setEncoding('utf8').on('data', (text: string) => { log += text; });
    const timer = setTimeout(() => { timedOut = true; killGroup(); }, options.timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); orphans(); reject(error); });
    child.on('close', (status, signal) => {
      clearTimeout(timer);
      orphans();
      resolve({ status, signal, timedOut, ms: Math.round(performance.now() - started), log });
    });
  });
}

/**
 * Kills the detached group if the calling process exits or is told to stop while it runs, so an interrupted test run
 * (Ctrl-C, a killed worker) leaves no orphaned export behind; a detached group gets no signal from the terminal. A
 * signal is passed on after the kill, so the caller still ends as it would have. Returns the function that stops watching.
 */
function watchCaller(killGroup: () => void): () => void {
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
  const onSignal = (signal: NodeJS.Signals): void => { stop(); killGroup(); process.kill(process.pid, signal); };
  const stop = (): void => {
    process.off('exit', killGroup);
    for (const signal of signals) process.off(signal, onSignal);
  };
  process.once('exit', killGroup);
  for (const signal of signals) process.once(signal, onSignal);
  return stop;
}

function tail(log: string): string {
  return log.length > 4000 ? `...${log.slice(-4000)}` : log;
}

/** Throws a message that names what happened when the run did not finish cleanly. */
export function assertFinished(run: CommandRun, what: string, timeoutMs: number): void {
  if (run.timedOut) throw new Error(`${what} timed out: killed at its ${String(timeoutMs)} ms limit after ${String(run.ms)} ms\n${tail(run.log)}`);
  if (run.signal !== null) throw new Error(`${what} died on ${run.signal} after ${String(run.ms)} ms\n${tail(run.log)}`);
  if (run.status !== 0) throw new Error(`${what} exited with status ${String(run.status)} after ${String(run.ms)} ms\n${tail(run.log)}`);
}
