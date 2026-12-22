/**
 * ci.yml and the reusable workflows it calls, parsed for the CI specs (tests/ci-spec-split.spec.ts and
 * tests/ci-gate-script.spec.ts), and verify's gate step run as a hosted runner would run it (#740, #744). The specs read the
 * files through these helpers so both hold the same reading.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { expect } from 'vitest';
import { z } from 'zod';

// ci.yml parsed, for what its text cannot pin: a leg added through `matrix.include`, or a condition moved (#740).
export const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));
const Step = z.looseObject({
  name: z.string().optional(), if: z.string().optional(), run: z.string().optional(), env: z.record(z.string(), z.string()).optional(),
  shell: z.string().optional(),
});
// `defaults.run.shell` on the workflow or a job: the shell of every `run` step that names none.
const Defaults = z.looseObject({ run: z.looseObject({ shell: z.string().optional() }).optional() }).optional();
const Job = z.looseObject({
  defaults: Defaults,
  if: z.string().optional(), needs: z.union([z.string(), z.array(z.string())]).optional(),
  strategy: z.unknown().optional(), steps: z.array(Step).optional(), uses: z.string().optional(),
});
export type WorkflowJob = z.infer<typeof Job>;
export const parseJobs = (text: string): Record<string, WorkflowJob> => z.object({ jobs: z.record(z.string(), Job) }).parse(load(text)).jobs;
const readCi = () => readFileSync('.github/workflows/ci.yml', 'utf8');
export const jobs = () => parseJobs(readCi());
export const workflowDefaults = () => z.looseObject({ defaults: Defaults }).parse(load(readCi())).defaults;
/** ci.yml's triggers, the keys of its `on:` mapping. */
export const ciEvents = () => Object.keys(z.object({ on: z.record(z.string(), z.unknown()) }).parse(load(readCi())).on);
// The local reusable workflows ci.yml calls, by their `uses:` path: one it calls that is not listed here fails the spec.
export const CALLED_WORKFLOWS: Record<string, () => string> = {
  './.github/workflows/dependency-review.yml': () => readFileSync('.github/workflows/dependency-review.yml', 'utf8'),
  './.github/workflows/android-release-emulator.yml': () => readFileSync('.github/workflows/android-release-emulator.yml', 'utf8'),
};

/**
 * The jobs of a workflow that themselves call a reusable workflow (a job-level `uses:`), each as `<file>: <job> uses
 * <path>` (#744 EF1 N2). The specs read one level of calls from ci.yml; a nested call would decide a result they never read.
 */
export function nestedCalls(workflows: Record<string, string>): string[] {
  return Object.entries(workflows).flatMap(([file, text]) => Object.entries(parseJobs(text))
    .flatMap(([name, entry]) => (entry.uses === undefined ? [] : [`${file}: ${name} uses ${entry.uses}`])));
}

export const step = (job: WorkflowJob | undefined, name: string) => {
  const at = job?.steps?.findIndex((entry) => entry.name === name) ?? -1;
  expect(at, name).toBeGreaterThanOrEqual(0);
  return { at, step: job?.steps?.[at] };
};
// A step's `run` under the hosted runner's default shell (bash -e), with only the given environment.
export function bash(run: string | undefined, env: Record<string, string>, cwd?: string) {
  // Nothing from this process but PATH: Node leaves out a variable set to undefined.
  const only: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(only)) if (name !== 'PATH') only[name] = undefined;
  return spawnSync('bash', ['--noprofile', '--norc', '-e', '-c', run ?? 'false'], { cwd, env: { ...only, ...env }, encoding: 'utf8' });
}
const NEED_RESULT = /\$\{\{ needs(?:\.([\w-]+)|\['([\w-]+)'\])\.result \}\}/g;

/**
 * The variables a hosted Ubuntu runner gives every step of `verify` (#744 EF1), for a run of ci.yml on `event`: a gate
 * script that exits early on one of them (a runner OS, an event, a re-run) behaves here as it would there. `temp` is the
 * caller's scratch directory, standing in for the runner's temp and workspace. `extra` overrides or adds variables.
 */
export function runnerEnv(event: 'push' | 'pull_request', temp: string, extra: Record<string, string> = {}): Record<string, string> {
  const pr = event === 'pull_request';
  const ref = pr ? 'refs/pull/1/merge' : 'refs/heads/main';
  const files = Object.fromEntries(['GITHUB_ENV', 'GITHUB_OUTPUT', 'GITHUB_PATH', 'GITHUB_STATE', 'GITHUB_STEP_SUMMARY']
    .map((name) => [name, join(temp, name.toLowerCase())]));
  return {
    CI: 'true', GITHUB_ACTIONS: 'true', HOME: '/home/runner', USER: 'runner', LANG: 'C.UTF-8', ImageOS: 'ubuntu26',
    RUNNER_OS: 'Linux', RUNNER_ARCH: 'X64', RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_NAME: 'GitHub Actions 1000000001',
    RUNNER_TEMP: temp, RUNNER_TOOL_CACHE: '/opt/hostedtoolcache', RUNNER_WORKSPACE: temp, GITHUB_WORKSPACE: temp,
    GITHUB_EVENT_NAME: event, GITHUB_EVENT_PATH: join(temp, 'event.json'), GITHUB_REF: ref, GITHUB_REF_NAME: pr ? '1/merge' : 'main',
    GITHUB_REF_TYPE: 'branch', GITHUB_REF_PROTECTED: pr ? 'false' : 'true', GITHUB_BASE_REF: pr ? 'main' : '', GITHUB_HEAD_REF: pr ? 'feature' : '',
    GITHUB_SHA: 'a'.repeat(40), GITHUB_REPOSITORY: 'williamzujkowski/daemon-zero', GITHUB_REPOSITORY_OWNER: 'williamzujkowski',
    GITHUB_ACTOR: 'williamzujkowski', GITHUB_TRIGGERING_ACTOR: 'williamzujkowski', GITHUB_WORKFLOW: 'ci', GITHUB_JOB: 'verify',
    GITHUB_WORKFLOW_REF: `williamzujkowski/daemon-zero/.github/workflows/ci.yml@${ref}`, GITHUB_ACTION: '__run',
    GITHUB_RUN_ID: '1000000001', GITHUB_RUN_NUMBER: '1', GITHUB_RUN_ATTEMPT: '1', GITHUB_RETENTION_DAYS: '90',
    GITHUB_SERVER_URL: 'https://github.com', GITHUB_API_URL: 'https://api.github.com', GITHUB_GRAPHQL_URL: 'https://api.github.com/graphql',
    ...files, ...extra,
  };
}

/** verify's gate step env with each `needs.<job>.result` replaced by that job's result, as Actions would, over `runner`. */
export function gateEnv(env: Record<string, string>, results: Record<string, string>, runner: Record<string, string>): Record<string, string> {
  const filled = Object.entries(env).map(([name, value]) =>
    [name, value.replace(NEED_RESULT, (_, dot?: string, bracket?: string) => results[dot ?? bracket ?? ''] ?? 'unknown-need')]);
  // The variables every hosted step sees, so a script that behaves differently on a runner cannot pass here alone.
  return { ...runner, ...Object.fromEntries(filled) };
}

/**
 * Where a gate script does not do its job on `runner`: it must exit 0 when every need succeeded and 1 when any one need
 * failed, was cancelled or was skipped. Each problem is `<need> <result>: exit <status>`, or `all success: exit <status>`.
 */
export function gateProblems(run: string | undefined, env: Record<string, string>, needs: string[], runner: Record<string, string>): string[] {
  const passed = Object.fromEntries(needs.map((need) => [need, 'success']));
  const status = (results: Record<string, string>) => bash(run, gateEnv(env, results, runner)).status;
  const problems = status(passed) === 0 ? [] : [`all success: exit ${String(status(passed))}`];
  for (const need of needs) {
    for (const result of ['failure', 'cancelled', 'skipped']) {
      const code = status({ ...passed, [need]: result });
      if (code !== 1) problems.push(`${need} ${result}: exit ${String(code)}`);
    }
  }
  return problems;
}
