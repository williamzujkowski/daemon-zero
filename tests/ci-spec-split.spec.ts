/**
 * Where CI runs each unit spec (#669): the unit shards run every spec but the checks-job ones, the `checks` job runs
 * exactly those, and a run without the CI variables (`make test`) runs them all. Asked of Vitest itself (`vitest list`), so
 * the config, the globs and the shard sequencer are the ones CI uses; and of ci.yml, so the jobs set the variables.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHECKS_JOB_SPECS, HEAVY_SPEC_SEC, PARALLEL_WORKER_SPECS, specSelection, UNIT_SHARD_COUNT } from './shard-balance.mjs';

// The package's own bin entry; its exports map does not expose it to resolve().
const VITEST_CLI = join(__dirname, '..', 'node_modules', 'vitest', 'vitest.mjs');
const LIST_LIMIT_MS = 60_000;
// The CI unit shards, 1-based as `--shard` and the ci.yml matrix count them.
const SHARDS = Array.from({ length: UNIT_SHARD_COUNT }, (_, at) => at + 1);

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
});
