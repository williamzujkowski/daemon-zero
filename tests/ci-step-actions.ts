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
 * - `built-in`: a cache inside the action, on by default. jdx/mise-action (v5.6.1, ea69a564) restores and saves its tool
 *   cache in every ref, pull requests included (`cache` and `cache_save` default to "true"). Whether it should save only on
 *   main, like the Playwright caches, is a maintainer decision (#833) this spec does not make; it only keeps the setting
 *   from changing unseen. github/codeql-action/init (v4.39.7, 536ab0cf) saves its TRAP cache only when analysing the
 *   default branch, and its dependency cache is off in an advanced workflow unless `dependency-caching` or the
 *   CODEQL_ACTION_DEPENDENCY_CACHING variable is set.
 * A step at another commit fails until its caching is read again there and the commit below is moved (the
 * dependency-update skill). A local composite action (`uses: ./...` on a step) is not listed, so it fails: this spec cannot
 * read what it caches.
 */
export const STEP_ACTIONS: Readonly<Record<string, { kind: Kind; sha: string }>> = {
  'actions/checkout': { kind: 'none', sha: '3d3c42e5aac5ba805825da76410c181273ba90b1' },
  'actions/upload-artifact': { kind: 'none', sha: 'cf430e030ddbb5b0abf93d22962f4752f3646cd9' },
  'actions/download-artifact': { kind: 'none', sha: '9000827ccba6bdab643e8b6fd33ac0654aef8333' },
  'actions/upload-pages-artifact': { kind: 'none', sha: 'fc324d3547104276b827a68afc52ff2a11cc49c9' },
  'actions/deploy-pages': { kind: 'none', sha: '368f82528645a54fb793d4d04e342629a3f51346' },
  'actions/dependency-review-action': { kind: 'none', sha: 'bbc44d14a204704ccc493733616cd1e93a0321ec' },
  'github/codeql-action/analyze': { kind: 'none', sha: CODEQL },
  'actions/cache': { kind: 'rule', sha: CACHE }, 'actions/cache/restore': { kind: 'rule', sha: CACHE },
  'actions/cache/save': { kind: 'rule', sha: CACHE },
  'jdx/mise-action': { kind: 'built-in', sha: 'ea69a564b0fc6275e517b0f8e00bb1c5cb3cbedd' },
  'github/codeql-action/init': { kind: 'built-in', sha: CODEQL },
};

/**
 * The steps that run an action this spec has not classified or at a commit other than the one it was classified at, and
 * the steps that set a cache input on an action with a built-in cache (#759). Each is `<file>: <step name> (<uses>)`,
 * `<file>: <step name> (<uses>) is not at <sha>` or `<file>: <step name> sets <input>`.
 */
export function unreadCaches(workflows: Record<string, string>): string[] {
  return Object.entries(workflows).flatMap(([file, text]) => workflowSteps(text).flatMap(({ step: each }) => {
    if (each.uses === undefined) return [];
    const action = each.uses.replace(/@.*$/, '').toLowerCase();
    const known = Object.hasOwn(STEP_ACTIONS, action) ? STEP_ACTIONS[action] : undefined;
    if (known === undefined) return [`${file}: ${each.name ?? ''} (${each.uses})`];
    if (each.uses.slice(each.uses.indexOf('@') + 1) !== known.sha) return [`${file}: ${each.name ?? ''} (${each.uses}) is not at ${known.sha}`];
    if (known.kind !== 'built-in') return [];
    return Object.keys(each.with ?? {}).filter((key) => /cach/i.test(key)).map((key) => `${file}: ${each.name ?? ''} sets ${key}`);
  }));
}

// Variables that turn on or set up a built-in cache: CodeQL's dependency cache (CODEQL_ACTION_DEPENDENCY_CACHING), mise's
// own cache settings, and an action input given as its INPUT_* variable rather than under `with:`.
const CACHE_VARIABLE = /\b(?:CODEQL_ACTION_\w*CACH\w*|MISE_\w*CACHE\w*|INPUT_\w*CACH\w*)\b/gi;

/**
 * Where a workflow sets a cache variable (#835 N1): a key of any `env:` block (workflow, job or step) and any `run` that
 * names one, as in `echo CODEQL_ACTION_DEPENDENCY_CACHING=true >> "$GITHUB_ENV"`. Each is `<file>: <path> <name>`.
 */
export function cacheVariables(workflows: Record<string, string>): string[] {
  const found: string[] = [];
  const walk = (file: string, value: unknown, path: string): void => {
    if (Array.isArray(value)) value.forEach((each, at) => { walk(file, each, `${path}[${String(at)}]`); });
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'env' && typeof inner === 'object' && inner !== null) {
        found.push(...Object.keys(inner).filter((name) => new RegExp(CACHE_VARIABLE.source, 'i').test(name)).map((name) => `${file}: ${path}.env ${name}`));
      }
      if (key === 'run' && typeof inner === 'string') found.push(...[...inner.matchAll(CACHE_VARIABLE)].map((name) => `${file}: ${path}.run ${name[0]}`));
      walk(file, inner, `${path}.${key}`);
    }
  };
  for (const [file, text] of Object.entries(workflows)) walk(file, load(text), '');
  return found;
}
