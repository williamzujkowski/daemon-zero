/**
 * Where CI runs each unit spec (#669): the three unit shards run every spec but the checks-job ones, the `checks` job runs
 * exactly those, and a run without the CI variables (`make test`) runs them all. Asked of Vitest itself (`vitest list`), so
 * the config, the globs and the shard sequencer are the ones CI uses; and of ci.yml, so the jobs set the variables.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHECKS_JOB_SPECS, HEAVY_SPEC_SEC, PARALLEL_WORKER_SPECS, specSelection } from './shard-balance.mjs';

// The package's own bin entry; its exports map does not expose it to resolve().
const VITEST_CLI = join(__dirname, '..', 'node_modules', 'vitest', 'vitest.mjs');
const LIST_LIMIT_MS = 60_000;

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

  it('runs every spec exactly once in CI: in one of the three shards or in the checks job, and all of them in make test', { timeout: 5 * LIST_LIMIT_MS }, () => {
    const all = listed({});
    const checks = listed({ VITEST_CHECKS_RUN: '1' });
    const shards = [1, 2, 3].map((shard) => listed({ VITEST_SHARD_RUN: '1' }, [`--shard=${String(shard)}/3`]));
    expect(checks).toEqual([...CHECKS_JOB_SPECS].sort());
    expect(all).toEqual(expect.arrayContaining(checks));
    expect(all.length).toBeGreaterThan(100);
    expect([...checks, ...shards.flat()].sort()).toEqual(all);
  });

  it('keeps the checks-job specs out of the shard weights, which would otherwise steer files that never arrive', () => {
    for (const path of CHECKS_JOB_SPECS) {
      expect(HEAVY_SPEC_SEC[path], path).toBeUndefined();
      expect(PARALLEL_WORKER_SPECS, path).not.toContain(path);
    }
  });

  it('has ci.yml set the variables: VITEST_SHARD_RUN in the unit shards, VITEST_CHECKS_RUN in a checks step without coverage', () => {
    const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
    const job = (name: string, next: string) => workflow.slice(workflow.indexOf(`\n  ${name}:\n`), workflow.indexOf(`\n  ${next}:\n`));
    const [checks, unit] = [job('checks', 'unit'), job('unit', 'unit-coverage')];
    expect(unit).toContain("VITEST_SHARD_RUN: '1'");
    expect(unit).toContain('--shard=${{ matrix.shard }}/3');
    expect(unit).not.toContain('VITEST_CHECKS_RUN');
    expect(checks).toMatch(/VITEST_CHECKS_RUN: '1'\n\s+run: pnpm exec vitest run\n/);
    expect(checks).not.toContain('VITEST_SHARD_RUN:');
  });
});
