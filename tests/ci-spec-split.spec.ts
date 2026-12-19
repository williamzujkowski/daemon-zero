/**
 * Where CI runs each unit spec (#669): the unit shards run every spec but the checks-job ones, the `checks` job runs
 * exactly those, and a run without the CI variables (`make test`) runs them all. Asked of Vitest itself (`vitest list`), so
 * the config, the globs and the shard sequencer are the ones CI uses; and of ci.yml, so the jobs set the variables.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CHECKS_JOB_SPECS, HEAVY_SPEC_SEC, PARALLEL_WORKER_SPECS, specSelection, UNIT_SHARD_COUNT } from './shard-balance.mjs';

// The package's own bin entry; its exports map does not expose it to resolve().
const VITEST_CLI = join(__dirname, '..', 'node_modules', 'vitest', 'vitest.mjs');
const LIST_LIMIT_MS = 60_000;
// The CI unit shards, 1-based as `--shard` and the ci.yml matrix count them.
const SHARDS = Array.from({ length: UNIT_SHARD_COUNT }, (_, at) => at + 1);

// ci.yml parsed, for what its text cannot pin: a leg added through `matrix.include`, or a condition moved (#740).
const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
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
const parseJobs = (text: string): Record<string, z.infer<typeof Job>> => z.object({ jobs: z.record(z.string(), Job) }).parse(load(text)).jobs;
const jobs = () => parseJobs(readFileSync('.github/workflows/ci.yml', 'utf8'));
const workflowDefaults = () => z.looseObject({ defaults: Defaults }).parse(load(readFileSync('.github/workflows/ci.yml', 'utf8'))).defaults;
// The local reusable workflows ci.yml calls, by their `uses:` path: one it calls that is not listed here fails the spec.
const CALLED_WORKFLOWS: Record<string, () => string> = {
  './.github/workflows/dependency-review.yml': () => readFileSync('.github/workflows/dependency-review.yml', 'utf8'),
  './.github/workflows/android-release-emulator.yml': () => readFileSync('.github/workflows/android-release-emulator.yml', 'utf8'),
};
const step = (job: z.infer<typeof Job> | undefined, name: string) => {
  const at = job?.steps?.findIndex((entry) => entry.name === name) ?? -1;
  expect(at, name).toBeGreaterThanOrEqual(0);
  return { at, step: job?.steps?.[at] };
};
// A step's `run` under the hosted runner's default shell (bash -e), with only the given environment.
function bash(run: string | undefined, env: Record<string, string>, cwd?: string) {
  // Nothing from this process but PATH: Node leaves out a variable set to undefined.
  const only: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(only)) if (name !== 'PATH') only[name] = undefined;
  return spawnSync('bash', ['--noprofile', '--norc', '-e', '-c', run ?? 'false'], { cwd, env: { ...only, ...env }, encoding: 'utf8' });
}
const NEED_RESULT = /\$\{\{ needs(?:\.([\w-]+)|\['([\w-]+)'\])\.result \}\}/g;

/** verify's gate step env with each `needs.<job>.result` replaced by that job's result, as Actions would. */
function gateEnv(env: Record<string, string>, results: Record<string, string>): Record<string, string> {
  const filled = Object.entries(env).map(([name, value]) =>
    [name, value.replace(NEED_RESULT, (_, dot?: string, bracket?: string) => results[dot ?? bracket ?? ''] ?? 'unknown-need')]);
  // The variables every hosted step sees, so a script that behaves differently on a runner cannot pass here alone.
  return { CI: 'true', GITHUB_ACTIONS: 'true', ...Object.fromEntries(filled) };
}

/** A top-level job's text in ci.yml, from its key to the next job's. */
function job(workflow: string, name: string, next: string): string {
  const [start, end] = [workflow.indexOf(`\n  ${name}:\n`), workflow.indexOf(`\n  ${next}:\n`)];
  expect(start, name).toBeGreaterThan(0);
  expect(end, next).toBeGreaterThan(start);
  return workflow.slice(start, end);
}

/** The spec files a Vitest run with these variables (and arguments) would collect, repo-relative and sorted. */
function listed(vars: Record<string, string>, args: string[] = []): string[] {
  // This file runs inside Vitest, a unit shard included: its own VITEST_* variables must not leak into the child.
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(env)) if (name.startsWith('VITEST')) env[name] = undefined;
  const run = spawnSync(process.execPath, [VITEST_CLI, 'list', '--filesOnly', '--json', ...args],
    { env: { ...env, ...vars }, encoding: 'utf8', timeout: LIST_LIMIT_MS, maxBuffer: 16 * 1024 * 1024 });
  expect(run.status, run.stderr).toBe(0);
  return (JSON.parse(run.stdout) as { file: string }[]).map(({ file }) => relative(process.cwd(), file).split('\\').join('/')).sort();
}

describe('the CI spec split', () => {
  it('selects by the variables: shards leave the checks-job specs out, the checks run takes only them, others take all', () => {
    expect(specSelection({})).toEqual({ include: ['tests/**/*.spec.ts'], exclude: [] });
    expect(specSelection({ VITEST_SHARD_RUN: '1' })).toEqual({ include: ['tests/**/*.spec.ts'], exclude: [...CHECKS_JOB_SPECS] });
    expect(specSelection({ VITEST_CHECKS_RUN: '1' })).toEqual({ include: [...CHECKS_JOB_SPECS], exclude: [] });
    expect(specSelection({ VITEST_SHARD_RUN: '0' })).toEqual(specSelection({}));
  });

  it('runs every spec exactly once in CI: in one of the shards or in the checks job, and all of them in make test', { timeout: (SHARDS.length + 2) * LIST_LIMIT_MS }, () => {
    const all = listed({});
    const checks = listed({ VITEST_CHECKS_RUN: '1' });
    const shards = SHARDS.map((shard) => listed({ VITEST_SHARD_RUN: '1' }, [`--shard=${String(shard)}/${String(UNIT_SHARD_COUNT)}`]));
    expect(checks).toEqual([...CHECKS_JOB_SPECS].sort());
    expect(all).toEqual(expect.arrayContaining(checks));
    expect(all.length).toBeGreaterThan(100);
    expect([...checks, ...shards.flat()].sort()).toEqual(all);
    for (const [at, files] of shards.entries()) expect(files.length, `shard ${String(at + 1)}`).toBeGreaterThan(0);
  });

  it('keeps the checks-job specs out of the shard weights, which would otherwise steer files that never arrive', () => {
    for (const path of CHECKS_JOB_SPECS) {
      expect(HEAVY_SPEC_SEC[path], path).toBeUndefined();
      expect(PARALLEL_WORKER_SPECS, path).not.toContain(path);
    }
  });

  it('has ci.yml set the variables: VITEST_SHARD_RUN in the unit shards, VITEST_CHECKS_RUN in a checks step without coverage', () => {
    const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
    const [checks, unit] = [job(workflow, 'checks', 'unit'), job(workflow, 'unit', 'unit-coverage')];
    expect(unit).toContain("VITEST_SHARD_RUN: '1'");
    expect(unit).not.toContain('VITEST_CHECKS_RUN');
    expect(checks).toMatch(/VITEST_CHECKS_RUN: '1'\n\s+run: pnpm exec vitest run\n/);
    expect(checks).not.toContain('VITEST_SHARD_RUN:');
  });

  it(`has ci.yml run UNIT_SHARD_COUNT (${String(UNIT_SHARD_COUNT)}) unit shards, merge every shard's report and gate verify on them all`, () => {
    const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
    const [unit, coverage, verify] = [job(workflow, 'unit', 'unit-coverage'), job(workflow, 'unit-coverage', 'e2e'), job(workflow, 'verify', 'deploy-pages')];
    const count = String(UNIT_SHARD_COUNT);
    expect(unit).toContain(`name: unit (\${{ matrix.shard }}/${count})`);
    expect(unit).toContain(`shard: [${SHARDS.join(', ')}]`);
    expect(unit).toContain(`--shard=\${{ matrix.shard }}/${count} --reporter=blob`);
    // Exactly one shard count in the job: a second `/N` would be a leftover the checks above miss.
    expect(unit.match(/matrix\.shard \}\}\/\d+/g)).toEqual([`matrix.shard }}/${count}`, `matrix.shard }}/${count}`]);
    // One blob artifact per shard, all of them downloaded into one directory for the merge.
    expect(unit).toContain('name: vitest-blob-${{ matrix.shard }}');
    expect(coverage).toContain('needs: unit\n');
    expect(coverage).toMatch(/pattern: vitest-blob-\*\n\s+path: \.vitest\/blob\/\n\s+merge-multiple: true\n/);
    expect(coverage).toContain('run: pnpm exec vitest run --merge-reports --coverage');
    // `verify` needs the whole matrix (a matrix job's result is every leg's) and fails unless it and the merge succeeded.
    expect(verify).toMatch(/needs: \[checks, unit, unit-coverage,/);
    expect(verify).toContain("${{ needs.unit.result }} ${{ needs['unit-coverage'].result }}");
  });

  it('keeps verify from passing on a failed or skipped leg: always() runs it, and it accepts only success from each need (#740)', () => {
    const { unit, 'unit-coverage': coverage, verify } = jobs();
    // Every leg to its end, a failed one too, and one leg per shard: a fifth through `matrix.include` would run --shard=5/4.
    expect(unit?.strategy).toEqual({ 'fail-fast': false, matrix: { shard: SHARDS } });
    // The merge runs after a failed shard, so its log names the failing test (#505); verify still sees the shard's failure.
    expect([coverage?.needs, coverage?.if]).toEqual(['unit', 'success() || failure()']);
    // Without always() a failed leg skips verify, and a skipped required check can count as passing.
    expect(verify?.if).toBe('${{ always() }}');
    const { step: gate } = step(verify, 'All legs passed');
    expect(gate?.run).toContain('if [[ "$DEPENDENCY_REVIEW" != success ]]; then');
    expect(gate?.run).toContain('if [[ "$ANDROID_RELEASE" != success ]]; then');
    expect(gate?.run).toMatch(/\nfor result in \$RESULTS; do\n {2}test "\$result" = success \|\| \{ echo "[^"]*"; exit 1; \}\ndone\n$/);
  });

  it('has verify fail when any one need did not succeed, by running its gate step on those results (#744)', () => {
    const { verify } = jobs();
    const { step: gate } = step(verify, 'All legs passed');
    // The gate as Actions runs it (#744, EF1 N1 and EF2 N1 on #748): never skipped by its own `if`, and under bash, the
    // runner's default on Linux. Under sh (dash) `[[` is not found, an `if` whose test fails skips its branch, and a failed
    // leg passes; a skipped step leaves verify green.
    expect(gate?.if, 'gate step if').toBeUndefined();
    for (const [where, shell] of [['step', gate?.shell], ['job', verify?.defaults?.run?.shell], ['workflow', workflowDefaults()?.run?.shell]]) {
      expect(shell ?? 'bash', `${String(where)} shell`).toBe('bash');
    }
    const needs = [verify?.needs ?? []].flat();
    const passed = Object.fromEntries(needs.map((need) => [need, 'success']));
    const env = gateEnv(gate?.env ?? {}, passed);
    // Every expression is a need's result: one for a job verify does not need would never be success.
    expect(Object.values(env).join(' ')).not.toContain('${{');
    expect(bash(gate?.run, env).status).toBe(0);
    // A need whose result is in an env var the script never reads, or a branch that exits 0, passes here and fails this.
    for (const need of needs) {
      for (const result of ['failure', 'cancelled', 'skipped']) {
        expect(bash(gate?.run, gateEnv(gate?.env ?? {}, { ...passed, [need]: result })).status, `${need} ${result}`).toBe(1);
      }
    }
  });

  it('lets no job verify needs, verify itself, a workflow they call or any of their steps continue on error (#744)', () => {
    const all = jobs();
    const names = ['verify', ...[all.verify?.needs ?? []].flat()];
    for (const name of names) {
      const entry = all[name];
      expect(entry, name).toBeDefined();
      // A local reusable workflow (dependency review, Android): its own jobs decide the result verify reads.
      const read = entry?.uses === undefined ? undefined : CALLED_WORKFLOWS[entry.uses];
      if (entry?.uses !== undefined) expect(read, `${name} calls ${entry.uses}, not in CALLED_WORKFLOWS`).toBeDefined();
      const called = read === undefined ? [] : Object.entries(parseJobs(read()));
      for (const [label, each] of [[name, entry] as const, ...called]) {
        // On a job or a step, continue-on-error turns a failure into the success verify accepts.
        expect(each?.['continue-on-error'], label).toBeUndefined();
        for (const entryStep of each?.steps ?? []) expect(entryStep['continue-on-error'], `${label}: ${entryStep.name ?? ''}`).toBeUndefined();
      }
    }
  });

  it('has the coverage job name every shard whose blob report it did not merge, after the merge and also when it failed (#740)', () => {
    const coverage = jobs()['unit-coverage'];
    const merge = step(coverage, 'Merged results and coverage thresholds');
    const count = step(coverage, "Every shard's blob report was merged");
    expect(count.at).toBeGreaterThan(merge.at);
    expect(count.step?.if).toBe('success() || failure()');
    const total = String(UNIT_SHARD_COUNT);
    expect(count.step?.run).toContain(`for shard in ${SHARDS.join(' ')}; do`);
    expect(count.step?.run).toContain(`test -f ".vitest/blob/blob-$shard-${total}.json" || {`);
    // The step itself, on Vitest's own blob names (blob-<shard>-<count>.json): it passes on all of them, fails on one short.
    const dir = mkdtempSync(join(tmpdir(), 'daemon-zero-blob-count-'));
    try {
      // Every path is under this test's own scratch directory, never input.
      /* eslint-disable security/detect-non-literal-fs-filename */
      mkdirSync(join(dir, '.vitest', 'blob'), { recursive: true });
      for (const shard of SHARDS) writeFileSync(join(dir, '.vitest', 'blob', `blob-${String(shard)}-${total}.json`), '');
      /* eslint-enable security/detect-non-literal-fs-filename */
      const ran = () => bash(count.step?.run, {}, dir);
      expect(ran().status).toBe(0);
      rmSync(join(dir, '.vitest', 'blob', `blob-${total}-${total}.json`));
      expect([ran().status, ran().stdout.trim()]).toEqual([1, `::error::no blob report from unit shard ${total}/${total}`]);
      // Two missing: both named, not only the first (#744).
      rmSync(join(dir, '.vitest', 'blob', `blob-1-${total}.json`));
      expect([ran().status, ran().stdout.trim().split('\n')]).toEqual([1, ['1', total].map((shard) => `::error::no blob report from unit shard ${shard}/${total}`)]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// The download caches (#669, maintainer decision 7762570939): any run may restore one, only a push to main may write one.
const CacheStep = z.looseObject({
  id: z.string().optional(), name: z.string().optional(), if: z.string().optional(), uses: z.string().optional(), run: z.string().optional(),
  with: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});
const workflowSteps = (text: string) => Object.entries(z.object({ jobs: z.record(z.string(), z.looseObject({ steps: z.array(CacheStep).optional() })) })
  .parse(load(text)).jobs).flatMap(([name, entry]) => (entry.steps ?? []).map((each) => ({ job: name, step: each })));
// Every workflow in the repository, not only ci.yml and the ones it calls (#752 N4): a scheduled or manual workflow that
// saves a cache is held to the same rule.
const WORKFLOWS: Record<string, () => string> = Object.fromEntries(readdirSync('.github/workflows').filter((name) => /\.ya?ml$/.test(name))
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a file the repository's own workflow directory lists
  .map((name) => [`./.github/workflows/${name}`, () => readFileSync(`.github/workflows/${name}`, 'utf8')]));

/**
 * Every action a workflow step may run (#759), by `uses` without its ref, and what it caches:
 * - `none`: no cache of its own.
 * - `rule`: actions/cache itself, held to the tests in this block.
 * - `built-in`: a cache inside the action, on by default. jdx/mise-action (v5.6.1, ea69a564) restores and saves its tool
 *   cache in every ref, pull requests included (`cache` and `cache_save` default to "true"). Whether it should save only on
 *   main, like the Playwright caches below, is a maintainer decision this spec does not make; it only keeps the setting
 *   from changing unseen. github/codeql-action/init (v4.39.7, 536ab0cf) saves its TRAP cache only when analysing the
 *   default branch, and its dependency cache is off in an advanced workflow unless `dependency-caching` is set.
 * A local composite action (`uses: ./...` on a step) is not listed, so it fails: this spec cannot read what it caches.
 */
const STEP_ACTIONS: Readonly<Record<string, 'none' | 'rule' | 'built-in'>> = {
  'actions/checkout': 'none', 'actions/upload-artifact': 'none', 'actions/download-artifact': 'none',
  'actions/upload-pages-artifact': 'none', 'actions/deploy-pages': 'none', 'actions/dependency-review-action': 'none',
  'github/codeql-action/analyze': 'none',
  'actions/cache': 'rule', 'actions/cache/restore': 'rule', 'actions/cache/save': 'rule',
  'jdx/mise-action': 'built-in', 'github/codeql-action/init': 'built-in',
};

/**
 * The steps that run an action this spec has not classified, and the steps that set a cache input on an action with a
 * built-in cache (#759). Each is `<file>: <step name> (<uses>)` or `<file>: <step name> sets <input>`.
 */
function unreadCaches(workflows: Record<string, string>): string[] {
  return Object.entries(workflows).flatMap(([file, text]) => workflowSteps(text).flatMap(({ step: each }) => {
    if (each.uses === undefined) return [];
    const action = each.uses.replace(/@.*$/, '').toLowerCase();
    const kind = Object.hasOwn(STEP_ACTIONS, action) ? STEP_ACTIONS[action] : undefined;
    if (kind === undefined) return [`${file}: ${each.name ?? ''} (${each.uses})`];
    if (kind !== 'built-in') return [];
    return Object.keys(each.with ?? {}).filter((key) => /cach/i.test(key)).map((key) => `${file}: ${each.name ?? ''} sets ${key}`);
  }));
}

/**
 * A step `if` written as `a == 'x' && b != 'y'`, evaluated on the given contexts. Anything else (`||`, `!`, a function,
 * a context not given) is refused, so a condition cannot widen the save rule in a form this spec does not read.
 */
function evaluate(condition: string | undefined, contexts: Record<string, string>): boolean {
  expect(condition, 'a save step needs an if').toBeDefined();
  return (condition ?? '').split(' && ').every((term) => {
    const parts = /^([\w.-]+) (==|!=) '([^']*)'$/.exec(term.trim());
    expect(parts, `unreadable term: ${term}`).not.toBeNull();
    const [, name = '', op = '', literal = ''] = parts ?? [];
    expect(Object.keys(contexts), `unknown context: ${name}`).toContain(name);
    return (contexts[name] === literal) === (op === '==');
  });
}

describe('the download caches', () => {
  it('reads the save condition as Actions would, and refuses a widened one (the mutation check)', () => {
    const main = { 'github.event_name': 'push', 'github.ref': 'refs/heads/main', 'steps.gradle-restore.outputs.cache-hit': 'false' };
    const rule = "github.event_name == 'push' && github.ref == 'refs/heads/main' && steps.gradle-restore.outputs.cache-hit != 'true'";
    expect(evaluate(rule, main)).toBe(true);
    expect(evaluate(rule, { ...main, 'github.event_name': 'pull_request' })).toBe(false);
    // Each mutation lets a pull request write the cache, or cannot be read; each fails the test below.
    expect(evaluate(rule.replace("github.event_name == 'push' && ", ''), { ...main, 'github.event_name': 'pull_request' })).toBe(true);
    expect(() => evaluate(`${rule} || github.event_name == 'pull_request'`, main)).toThrow();
    expect(() => evaluate("always() && github.ref == 'refs/heads/main'", main)).toThrow();
    expect(() => evaluate(undefined, main)).toThrow();
  });

  it('saves a cache only on a push to main, after the step it serves, under the key and paths it restored', () => {
    const saves = Object.entries(WORKFLOWS).flatMap(([file, read]) => workflowSteps(read()).map((entry) => ({ file, ...entry })))
      .filter(({ step: each }) => each.uses?.startsWith('actions/cache/save@') === true);
    // The Gradle cache's save; a new one gets the same checks by being in this list.
    expect(saves.map(({ file, step: each }) => `${file}: ${each.name ?? ''}`)).toEqual(['./.github/workflows/android-release-emulator.yml: Save Gradle downloads']);
    for (const { file, job: name, step: save } of saves) {
      const steps = workflowSteps(WORKFLOWS[file]?.() ?? '').filter(({ job: other }) => other === name).map(({ step: each }) => each);
      const restoreAt = steps.findIndex((each) => each.uses?.startsWith('actions/cache/restore@') === true && each.with?.path === save.with?.path);
      const restore = steps[restoreAt];
      expect(restore?.id, 'the restore step that the save pairs with').toBeDefined();
      const hit = `steps.${restore?.id ?? ''}.outputs.cache-hit`;
      const pushed = { 'github.event_name': 'push', 'github.ref': 'refs/heads/main', [hit]: 'false' };
      expect(evaluate(save.if, pushed)).toBe(true);
      for (const event of ['pull_request', 'pull_request_target', 'workflow_dispatch', 'merge_group']) {
        expect(evaluate(save.if, { ...pushed, 'github.event_name': event }), event).toBe(false);
      }
      for (const ref of ['refs/heads/feature', 'refs/pull/1/merge', 'refs/tags/v1']) expect(evaluate(save.if, { ...pushed, 'github.ref': ref }), ref).toBe(false);
      expect(evaluate(save.if, { ...pushed, [hit]: 'true' }), 'an exact hit is not saved again').toBe(false);
      expect(save.with?.key).toBe(`\${{ steps.${restore?.id ?? ''}.outputs.cache-primary-key }}`);
      // After the step that fills it: no status function in its if, so it runs only when that step succeeded.
      expect(steps.findIndex((each) => each.name === save.name) - restoreAt, 'the save follows a step after the restore').toBeGreaterThan(1);
    }
  });

  it('keeps the Gradle cache on a weekly key, restored within the week, and never written by actions/cache itself', () => {
    const steps = workflowSteps(CALLED_WORKFLOWS['./.github/workflows/android-release-emulator.yml']?.() ?? '').map(({ step: each }) => each);
    const restore = steps.find((each) => each.id === 'gradle-restore');
    const week = steps.find((each) => each.id === 'gradle-cache');
    // Run as Actions would: one ISO week (a TTL of about 7 days), not a day or a month.
    const dir = mkdtempSync(join(tmpdir(), 'daemon-zero-cache-week-'));
    try {
      const output = join(dir, 'output');
      expect(bash(week?.run, { GITHUB_OUTPUT: output }).status).toBe(0);
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- this test's own scratch file
      expect(readFileSync(output, 'utf8')).toMatch(/^week=\d{4}-W(0[1-9]|[1-4]\d|5[0-3])\n$/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(restore?.with?.key).toMatch(/^gradle-downloads-\$\{\{ runner\.os \}\}-\$\{\{ steps\.gradle-cache\.outputs\.week \}\}-\$\{\{ hashFiles\('pnpm-lock\.yaml', /);
    expect(restore?.with?.['restore-keys']).toBe('gradle-downloads-${{ runner.os }}-${{ steps.gradle-cache.outputs.week }}-\n');
    // The combined action saves at the end of any run, a pull request's included.
    for (const read of Object.values(WORKFLOWS)) {
      for (const { step: each } of workflowSteps(read())) {
        if (each.uses?.startsWith('actions/cache@') === true) expect(each.with?.path, each.name).not.toContain('gradle');
      }
    }
  });

  it('runs only actions whose caches it has read: no new setup-* cache, local composite action or cache input (#759)', () => {
    const texts = Object.fromEntries(Object.entries(WORKFLOWS).map(([file, read]) => [file, read()]));
    expect(unreadCaches(texts)).toEqual([]);
    expect(Object.values(texts).join('\n')).toContain('jdx/mise-action@');
    // The #758 reviews' cases, each in a workflow of its own (the mutation check).
    const step = (body: string) => ({ './x.yml': `jobs:\n  a:\n    steps:\n      - name: s\n${body}` });
    expect(unreadCaches(step("        uses: actions/setup-node@v6\n        with:\n          cache: pnpm\n"))).toEqual(['./x.yml: s (actions/setup-node@v6)']);
    expect(unreadCaches(step('        uses: ./.github/actions/setup\n'))).toEqual(['./x.yml: s (./.github/actions/setup)']);
    expect(unreadCaches(step('        uses: docker://alpine:3\n'))).toEqual(['./x.yml: s (docker://alpine:3)']);
    expect(unreadCaches(step('        uses: jdx/mise-action@v5\n        with:\n          cache_tasks: true\n'))).toEqual(['./x.yml: s sets cache_tasks']);
    expect(unreadCaches(step('        uses: github/codeql-action/init@v4\n        with:\n          dependency-caching: true\n')))
      .toEqual(['./x.yml: s sets dependency-caching']);
    expect(unreadCaches(step('        uses: JDX/Mise-Action@v5\n        with:\n          install: true\n'))).toEqual([]);
  });

  it('reads every workflow, and allows the combined action only for the Playwright browser download it already held', () => {
    expect(Object.keys(WORKFLOWS)).toEqual(expect.arrayContaining(['./.github/workflows/ci.yml', './.github/workflows/ui-atlas.yml',
      './.github/workflows/live-journey.yml', './.github/workflows/codeql.yml', ...Object.keys(CALLED_WORKFLOWS)]));
    // actions/cache saves in whatever ref ran it, so its saves cannot be held to the main-only rule above. These two
    // predate that rule (a pull request's save stays in the pull request's scope); #751 measured re-keying them at about
    // 0.8 s per job and left them. Any other cache that saves must use restore and save, and so meets the rule.
    const combined = Object.entries(WORKFLOWS).flatMap(([file, read]) => workflowSteps(read())
      .filter(({ step: each }) => each.uses?.startsWith('actions/cache@') === true)
      .map(({ job: name, step: each }) => `${file}/${name}: ${each.name ?? ''} (${String(each.with?.path ?? '')})`));
    expect(combined).toEqual([
      './.github/workflows/ci.yml/e2e: Cache the Playwright browser (~/.cache/ms-playwright)',
      './.github/workflows/ci.yml/pages: Cache the Playwright browser (~/.cache/ms-playwright)',
    ]);
  });
});
