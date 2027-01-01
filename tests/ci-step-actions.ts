/**
 * The workflow steps the cache checks in tests/ci-spec-split.spec.ts read (#759, #835): every step action by name and the
 * commit it was classified at, the cache inputs set on an action with a built-in cache, and the environment variables
 * that turn such a cache on. Pure functions of the workflow text they are given; the spec reads the files.
 */
import { createRequire } from 'node:module';
import { z } from 'zod';

const { load } = z.object({ load: z.custom<(text: string) => unknown>((value) => typeof value === 'function') })
  .parse(createRequire(__filename)('js-yaml'));

const CacheStep = z.looseObject({
  id: z.string().optional(), name: z.string().optional(), if: z.string().optional(), uses: z.string().optional(), run: z.string().optional(),
  with: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});
/** Every step of a workflow with its job's name. */
export const workflowSteps = (text: string) => Object.entries(z.object({ jobs: z.record(z.string(), z.looseObject({ steps: z.array(CacheStep).optional() })) })
  .parse(load(text)).jobs).flatMap(([name, entry]) => (entry.steps ?? []).map((each) => ({ job: name, step: each })));

type Kind = 'none' | 'rule' | 'built-in';
const CACHE = '55cc8345863c7cc4c66a329aec7e433d2d1c52a9';
const CODEQL = '536ab0cf61cdc964bbc218ac93b5274e7c297b2c';

/**
 * Every action a workflow step may run (#759), by `uses` without its ref, the commit its caching was read at (#835 N2),
 * and what it caches:
 * - `none`: no cache of its own.
 * - `rule`: actions/cache itself, held to the tests of the download caches.
 * - `built-in`: a cache inside the action, on by default. jdx/mise-action (v5.7.1, a5ec3d50) restores and saves its tool
 *   cache in every ref unless told otherwise (`cache` and `cache_save` default to "true"; `cache_save` false skips the
 *   tool, binary and task cache saves, src/index.ts:191, :820 and :1954, verified in dist/index.js too, and leaves the
 *   restores). By the maintainer's
 *   decision on #833 (comment 7868492994) it saves only on a push to main: `saveOnlyOnMain` names that input, which every
 *   step must set to a condition true only then. github/codeql-action/init (v4.39.7, 536ab0cf) saves its TRAP cache only
 *   when analysing the default branch, and its dependency cache is off in an advanced workflow unless
 *   `dependency-caching` or the CODEQL_ACTION_DEPENDENCY_CACHING variable is set.
 * A step at another commit fails until its caching is read again there and the commit below is moved (the
 * dependency-update skill). A local composite action (`uses: ./...` on a step) is not listed, so it fails: this spec cannot
 * read what it caches.
 */
export const STEP_ACTIONS: Readonly<Record<string, { kind: Kind; sha: string; saveOnlyOnMain?: string }>> = {
  'actions/checkout': { kind: 'none', sha: '3d3c42e5aac5ba805825da76410c181273ba90b1' },
  'actions/upload-artifact': { kind: 'none', sha: 'cf430e030ddbb5b0abf93d22962f4752f3646cd9' },
  'actions/download-artifact': { kind: 'none', sha: '9000827ccba6bdab643e8b6fd33ac0654aef8333' },
  'actions/upload-pages-artifact': { kind: 'none', sha: '184611a949513b20f61dfa428290541c8711cfdf' },
  'actions/deploy-pages': { kind: 'none', sha: '368f82528645a54fb793d4d04e342629a3f51346' },
  'actions/dependency-review-action': { kind: 'none', sha: 'bbc44d14a204704ccc493733616cd1e93a0321ec' },
  'github/codeql-action/analyze': { kind: 'none', sha: CODEQL },
  'actions/cache': { kind: 'rule', sha: CACHE }, 'actions/cache/restore': { kind: 'rule', sha: CACHE },
  'actions/cache/save': { kind: 'rule', sha: CACHE },
  'jdx/mise-action': { kind: 'built-in', sha: 'a5ec3d509d64a7ab52a24d42140b1d69468bb72d', saveOnlyOnMain: 'cache_save' },
  'github/codeql-action/init': { kind: 'built-in', sha: CODEQL },
};

/**
 * A condition written as `a == 'x' && b != 'y'`, evaluated on the given contexts (#669) as Actions would, comparing each
 * value with its literal ignoring case (#840). Anything else (`||`, `!`, a
 * function, a context not given) throws, so a condition cannot widen a save rule in a form this spec does not read.
 */
export function evaluate(condition: string | undefined, contexts: Record<string, string>): boolean {
  if (condition === undefined) throw new Error('a save step needs an if');
  return condition.split(' && ').every((term) => {
    const parts = /^([\w.-]+) (==|!=) '([^']*)'$/.exec(term.trim());
    if (parts === null) throw new Error(`unreadable term: ${term}`);
    const [, name = '', op = '', literal = ''] = parts;
    if (!Object.hasOwn(contexts, name)) throw new Error(`unknown context: ${name}`);
    // Actions compares strings ignoring case (#840): `refs/heads/Main` equals 'refs/heads/main' there, so here too.
    return (contexts[name]?.toLowerCase() === literal.toLowerCase()) === (op === '==');
  });
}

/** The runs a cache save must not happen in: every other event on main, and a push to any other ref. A condition that
 * only lists the ones it refuses could name all of these, so `onlyOnPushToMain` adds an event and a ref the condition
 * cannot name (#838 N1); that replaced a fixed unlisted name at the end of each list, which a condition could name. */
export const NOT_MAIN_EVENTS = ['pull_request', 'pull_request_target', 'workflow_dispatch', 'merge_group', 'schedule', 'workflow_run', 'workflow_call'] as const;
export const NOT_MAIN_REFS = ['refs/heads/feature', 'refs/pull/1/merge', 'refs/tags/v1'] as const;

/**
 * Whether a condition holds for a push to main and for no other run: none in NOT_MAIN_EVENTS or NOT_MAIN_REFS, and none
 * with an event or ref longer than the condition, which it therefore cannot name (#838 N1). A list of the events or refs
 * it refuses never passes, so only a condition that requires the push event and the main ref does. `extra` adds contexts
 * that hold on that push, such as a restore's cache-hit. Throws where `evaluate` does.
 */
export function onlyOnPushToMain(condition: string | undefined, extra: Record<string, string> = {}): boolean {
  const pushed = { 'github.event_name': 'push', 'github.ref': 'refs/heads/main', ...extra };
  const unnamed = `x-${'z'.repeat(condition?.length ?? 0)}`;
  return evaluate(condition, pushed) && [...NOT_MAIN_EVENTS, unnamed].every((event) => !evaluate(condition, { ...pushed, 'github.event_name': event }))
    && [...NOT_MAIN_REFS, `refs/heads/${unnamed}`].every((ref) => !evaluate(condition, { ...pushed, 'github.ref': ref }));
}

/**
 * A `saveOnlyOnMain` input as a step sets it (#833): one `${{ ... }}` expression that `onlyOnPushToMain` accepts. No brace
 * may appear inside it. For a split `${{ a }} && ${{ b }}` that only repeats what the evaluator's term grammar refuses
 * (#838 N2), but it also refuses a literal holding `}}`, which the evaluator would read and which this spec has not
 * checked against how Actions ends an expression.
 */
function mainOnlyInput(label: string, input: string, value: string | number | boolean | undefined): string[] {
  if (value === undefined) return [`${label} does not set ${input}`];
  const inner = typeof value === 'string' ? /^\$\{\{\s*([^{}]+?)\s*\}\}$/.exec(value)?.[1] : undefined;
  try {
    if (inner !== undefined && onlyOnPushToMain(inner)) return [];
  } catch {
    // An unreadable condition is refused below, like one that saves elsewhere.
  }
  return [`${label} sets ${input} to ${String(value)}, not true only on a push to main`];
}

/**
 * The steps that run an action this spec has not classified or at a commit other than the one it was classified at, and
 * the steps that set a cache input on an action with a built-in cache (#759), other than its `saveOnlyOnMain` input set
 * as #833 requires. Each is `<file>: <step name> (<uses>)`, `<file>: <step name> (<uses>) is not at <sha>`,
 * `<file>: <step name> sets <input>`, or for the `saveOnlyOnMain` input `<file>: <step name> does not set <input>` or
 * `<file>: <step name> sets <input> to <value>, not true only on a push to main`.
 */
export function unreadCaches(workflows: Record<string, string>): string[] {
  return Object.entries(workflows).flatMap(([file, text]) => workflowSteps(text).flatMap(({ step: each }) => {
    if (each.uses === undefined) return [];
    const action = each.uses.replace(/@.*$/, '').toLowerCase();
    const known = Object.hasOwn(STEP_ACTIONS, action) ? STEP_ACTIONS[action] : undefined;
    if (known === undefined) return [`${file}: ${each.name ?? ''} (${each.uses})`];
    if (each.uses.slice(each.uses.indexOf('@') + 1) !== known.sha) return [`${file}: ${each.name ?? ''} (${each.uses}) is not at ${known.sha}`];
    if (known.kind !== 'built-in') return [];
    const label = `${file}: ${each.name ?? ''}`;
    const set = Object.keys(each.with ?? {}).filter((key) => /cach/i.test(key) && key !== known.saveOnlyOnMain).map((key) => `${label} sets ${key}`);
    return known.saveOnlyOnMain === undefined ? set : [...set, ...mainOnlyInput(label, known.saveOnlyOnMain, each.with?.[known.saveOnlyOnMain])];
  }));
}

// Variables that turn on or set up a built-in cache: CodeQL's dependency cache (CODEQL_ACTION_DEPENDENCY_CACHING), mise's
// own cache settings, and an action input given as its INPUT_* variable rather than under `with:`, a hyphenated input such
// as `dependency-caching` included (#836 N1b). The name is matched whole: `PROMISE_CACHE` is not `MISE_CACHE` (#836 N1d).
const CACHE_VARIABLE = /\b(?:CODEQL_ACTION_\w*CACH\w*|MISE_\w*CACHE\w*|INPUT_[\w-]*CACH[\w-]*)\b/gi;

// The workflow, a job and a step: the levels whose `env:` Actions reads as variables, by their path in `cacheVariables`.
const ENV_LEVEL = /^(?:|\.jobs\.[\w-]+|\.jobs\.[\w-]+\.steps\[\d+\])$/;
const isMapping = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Where a workflow sets a cache variable (#835 N1): a key of any `env:` block (workflow, job or step) and any `run` that
 * names one, as in `echo CODEQL_ACTION_DEPENDENCY_CACHING=true >> "$GITHUB_ENV"`. Each is `<file>: <path> <name>`.
 * An `env:` at one of those levels that is not a mapping, such as one `${{ fromJSON(...) }}` expression, a list or an
 * empty `env:`, is refused as `<file>: <path>.env is not a mapping (<value>)` (#840 N1a): its names are not known until the
 * run, so this spec cannot read them.
 */
export function cacheVariables(workflows: Record<string, string>): string[] {
  const found: string[] = [];
  const walk = (file: string, value: unknown, path: string): void => {
    if (Array.isArray(value)) value.forEach((each, at) => { walk(file, each, `${path}[${String(at)}]`); });
    if (!isMapping(value)) return;
    if (Object.hasOwn(value, 'env') && ENV_LEVEL.test(path) && !isMapping(value.env)) {
      found.push(`${file}: ${path}.env is not a mapping (${JSON.stringify(value.env)})`);
    }
    for (const [key, inner] of Object.entries(value)) {
      if (key === 'env' && isMapping(inner)) {
        found.push(...Object.keys(inner).filter((name) => new RegExp(CACHE_VARIABLE.source, 'i').test(name)).map((name) => `${file}: ${path}.env ${name}`));
      }
      if (key === 'run' && typeof inner === 'string') found.push(...[...inner.matchAll(CACHE_VARIABLE)].map((name) => `${file}: ${path}.run ${name[0]}`));
      walk(file, inner, `${path}.${key}`);
    }
  };
  for (const [file, text] of Object.entries(workflows)) walk(file, load(text), '');
  return found;
}
