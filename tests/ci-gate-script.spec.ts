/**
 * Follow-ups to the CI consistency specs (#744, #840): verify's gate script run as a hosted runner would run it and pinned
 * whole, the reusable workflows ci.yml calls holding no nested call, an `env:` this spec cannot read refused, and the cache
 * conditions compared ignoring case, as Actions compares them. tests/ci-spec-split.spec.ts holds the earlier checks.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cacheVariables, evaluate, onlyOnPushToMain } from './ci-step-actions';
import { CALLED_WORKFLOWS, ciEvents, gateProblems, jobs, nestedCalls, runnerEnv, step } from './ci-workflow-jobs';

// verify's gate script, whole (#744 EF1). Running it under a runner's environment catches an early exit keyed on any
// variable given there; this pin catches one keyed on anything else. A deliberate change to the step changes this too.
const GATE_SCRIPT = `if [[ "$DEPENDENCY_REVIEW" != success ]]; then
  echo "::error::dependency and Forge license verification did not succeed ($DEPENDENCY_REVIEW)"
  exit 1
fi
if [[ "$ANDROID_RELEASE" != success ]]; then
  echo "::error::Android release emulator verification did not succeed ($ANDROID_RELEASE)"
  exit 1
fi
echo "checks unit unit-coverage e2e pages: $RESULTS"
for result in $RESULTS; do
  test "$result" = success || { echo "::error::a verification leg did not succeed ($RESULTS)"; exit 1; }
done
`;

/** The gate step and its needs, asserted present so no check below runs on nothing. */
function gateStep() {
  const { verify } = jobs();
  const { step: gate } = step(verify, 'All legs passed');
  const needs = [verify?.needs ?? []].flat();
  expect(needs).toEqual(['checks', 'unit', 'unit-coverage', 'e2e', 'pages', 'dependency-review', 'android-release-emulator']);
  return { run: gate?.run, env: gate?.env ?? {}, needs };
}

/** `body` with a scratch directory standing in for the runner's temp, its command files and the event payload. */
function withRunnerTemp(body: (temp: string) => void): void {
  const temp = mkdtempSync(join(tmpdir(), 'daemon-zero-gate-runner-'));
  try {
    // Every path is under this test's own scratch directory, never input.
    /* eslint-disable security/detect-non-literal-fs-filename */
    for (const name of ['github_env', 'github_output', 'github_path', 'github_state', 'github_step_summary']) writeFileSync(join(temp, name), '');
    writeFileSync(join(temp, 'event.json'), '{}\n');
    /* eslint-enable security/detect-non-literal-fs-filename */
    body(temp);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

describe("verify's gate script (#744 EF1)", () => {
  it('is pinned whole, so an early exit keyed on any variable or file fails this', () => {
    expect(gateStep().run).toBe(GATE_SCRIPT);
  });

  it('passes only on all success and fails on any one need, under a full runner environment for every event ci.yml runs on', () => {
    const { run, env, needs } = gateStep();
    // A new trigger needs its own runner environment below.
    expect(ciEvents()).toEqual(['push', 'pull_request']);
    withRunnerTemp((temp) => {
      const runners = [runnerEnv('push', temp), runnerEnv('pull_request', temp),
        // A re-run with debug logging on, as "Re-run jobs" with "Enable debug logging" gives it.
        runnerEnv('pull_request', temp, { GITHUB_RUN_ATTEMPT: '2', RUNNER_DEBUG: '1', ACTIONS_STEP_DEBUG: 'true' })];
      for (const runner of runners) expect(gateProblems(run, env, needs, runner), `${runner.GITHUB_EVENT_NAME ?? ''} ${runner.GITHUB_RUN_ATTEMPT ?? ''}`).toEqual([]);
    });
  });

  it('catches a gate that exits 0 early on a runner variable, which CI and GITHUB_ACTIONS alone did not (the mutation check)', () => {
    const { run, env, needs } = gateStep();
    withRunnerTemp((temp) => {
      for (const [variable, test] of [['RUNNER_OS', '[[ "$RUNNER_OS" == Linux ]]'], ['RUNNER_ARCH', '[[ -n "$RUNNER_ARCH" ]]'],
        ['GITHUB_EVENT_NAME', '[[ "$GITHUB_EVENT_NAME" == pull_request ]]'], ['GITHUB_RUN_ATTEMPT', '[[ "${GITHUB_RUN_ATTEMPT:-1}" != 1 ]]'],
        ['RUNNER_TEMP', '[[ -f "$RUNNER_TEMP/github_env" ]]']] as const) {
        const early = `${test} && exit 0\n${run ?? ''}`;
        const event = variable === 'GITHUB_EVENT_NAME' || variable === 'GITHUB_RUN_ATTEMPT' ? 'pull_request' : 'push';
        const extra = variable === 'GITHUB_RUN_ATTEMPT' ? { GITHUB_RUN_ATTEMPT: '2' } : {};
        expect(gateProblems(early, env, needs, runnerEnv(event, temp, extra)), variable).not.toEqual([]);
        // The environment #748 gave the gate, under which this early exit passed.
        expect(gateProblems(early, env, needs, { CI: 'true', GITHUB_ACTIONS: 'true' }), `${variable} before`).toEqual([]);
        expect(early, variable).not.toBe(GATE_SCRIPT);
      }
    });
  });
});

describe('the reusable workflows ci.yml calls (#744 EF1 N2)', () => {
  it('are exactly the ones its jobs call, and none of their jobs calls another workflow', () => {
    const calls = Object.values(jobs()).flatMap((entry) => (entry.uses === undefined ? [] : [entry.uses])).sort();
    expect(calls).toEqual(Object.keys(CALLED_WORKFLOWS).sort());
    expect(calls).toHaveLength(2);
    // A nested call would decide a result verify reads, from a workflow the continue-on-error check never opens.
    expect(nestedCalls(Object.fromEntries(Object.entries(CALLED_WORKFLOWS).map(([file, read]) => [file, read()])))).toEqual([]);
    const workflow = (job: string) => ({ './x.yml': `on: workflow_call\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: 'true'\n${job}` });
    expect(nestedCalls(workflow('  b:\n    uses: ./.github/workflows/y.yml\n'))).toEqual(['./x.yml: b uses ./.github/workflows/y.yml']);
    expect(nestedCalls(workflow(`  b:\n    uses: octo/repo/.github/workflows/y.yml@${'0'.repeat(40)}\n`))).toHaveLength(1);
    // A step's `uses` is an action, not a workflow call; the action list in tests/ci-step-actions.ts reads it.
    expect(nestedCalls(workflow('      - uses: ./.github/actions/setup\n'))).toEqual([]);
  });
});

// Every workflow in the repository, as the cache checks read them.
const WORKFLOWS = Object.fromEntries(readdirSync('.github/workflows').filter((name) => /\.ya?ml$/.test(name))
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a file the repository's own workflow directory lists
  .map((name) => [`./.github/workflows/${name}`, readFileSync(`.github/workflows/${name}`, 'utf8')]));

describe('the cache checks read an env and a condition as Actions does (#840)', () => {
  it('refuses an env at workflow, job or step level that is not a mapping, and finds none in the real workflows (N1a)', () => {
    expect(Object.keys(WORKFLOWS)).toEqual(expect.arrayContaining(['./.github/workflows/ci.yml', './.github/workflows/android-release-emulator.yml']));
    expect(cacheVariables(WORKFLOWS)).toEqual([]);
    const fromJson = '${{ fromJSON(vars.CACHE_ENV) }}';
    const at = (workflowEnv: string, jobEnv: string, stepEnv: string) => ({
      './x.yml': `${workflowEnv}jobs:\n  a-1:\n${jobEnv}    steps:\n      - run: 'true'\n${stepEnv}`,
    });
    expect(cacheVariables(at(`env: ${fromJson}\n`, '', ''))).toEqual([`./x.yml: .env is not a mapping ("${fromJson}")`]);
    expect(cacheVariables(at('', `    env: ${fromJson}\n`, ''))).toEqual([`./x.yml: .jobs.a-1.env is not a mapping ("${fromJson}")`]);
    expect(cacheVariables(at('', '', `        env: ${fromJson}\n`))).toEqual([`./x.yml: .jobs.a-1.steps[0].env is not a mapping ("${fromJson}")`]);
    expect(cacheVariables(at('env:\n  - MISE_CACHE_DIR=/tmp/m\n', '    env:\n', ''))).toEqual([
      './x.yml: .env is not a mapping (["MISE_CACHE_DIR=/tmp/m"])', './x.yml: .jobs.a-1.env is not a mapping (null)']);
    // A mapping is read as before, and an `env` key elsewhere (an action input, a matrix entry) is not a variable block.
    expect(cacheVariables(at('env:\n  MISE_CACHE_DIR: /tmp/m\n', '', '        with:\n          env: production\n'))).toEqual(['./x.yml: .env MISE_CACHE_DIR']);
  });

  it('compares a context with its literal ignoring case, so a branch named Main satisfies the main-only rule', () => {
    const rule = "github.event_name == 'push' && github.ref == 'refs/heads/main'";
    expect(evaluate(rule, { 'github.event_name': 'push', 'github.ref': 'refs/heads/Main' })).toBe(true);
    expect(evaluate(rule, { 'github.event_name': 'PUSH', 'github.ref': 'REFS/HEADS/MAIN' })).toBe(true);
    // Written in other cases, the rule is the same rule to Actions, and accepted as one.
    expect(onlyOnPushToMain("github.event_name == 'Push' && github.ref == 'refs/heads/MAIN'")).toBe(true);
    // One that refuses its own ref in another case never saves on Actions, and is refused here.
    expect(onlyOnPushToMain(`${rule} && github.ref != 'refs/heads/MAIN'`)).toBe(false);
    expect(evaluate("github.event_name != 'Pull_Request'", { 'github.event_name': 'pull_request' })).toBe(false);
  });
});
