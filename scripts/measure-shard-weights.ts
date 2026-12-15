/**
 * Measures what each unit spec costs a CI shard (#669): from the Vitest blob reports the `unit (n/N)` jobs upload, a
 * spec's cost is its collection time plus its run time (tests and hooks), the wall time it holds a shard worker. The
 * median over the runs since the spec last changed goes to tests/shard-measurements.json, which
 * tests/shard-balance.spec.ts checks the shard weights against. docs/TESTING.md ("Test runtime budget") says how to refresh it.
 *
 *   tsx scripts/measure-shard-weights.ts <dir>...   each <dir> is named for the head SHA its blob reports came from
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

/**
 * The value a flatted text encodes (Vitest writes blob reports with flatted): a JSON array whose first entry is the
 * root, where every string inside an object or array is the index of another entry and an entry that is a string is
 * that string. Repeated and cyclic references come back as the same object.
 */
export function unflatten(text: string): unknown {
  const input = JSON.parse(text) as unknown[];
  const done = new Map<number, unknown>();
  const at = (index: number): unknown => {
    if (done.has(index)) return done.get(index);
    const raw = input[index];
    if (typeof raw !== 'object' || raw === null) { done.set(index, raw); return raw; }
    const copy: Record<string, unknown> = Array.isArray(raw) ? ([] as unknown as Record<string, unknown>) : {};
    done.set(index, copy);
    for (const [key, value] of Object.entries(raw)) copy[key] = typeof value === 'string' ? at(Number(value)) : value;
    return copy;
  };
  return at(0);
}

interface BlobFile { filepath: string; collectDuration?: number; result?: { duration?: number } }

/** Each spec's cost in seconds in one blob report, keyed `tests/<name>.spec.ts`. */
export function specCosts(report: unknown): Map<string, number> {
  const files = (report as unknown[])[1] as BlobFile[];
  const costs = new Map<string, number>();
  for (const file of files) {
    const at = file.filepath.lastIndexOf('/tests/');
    costs.set(file.filepath.slice(at + 1), ((file.collectDuration ?? 0) + (file.result?.duration ?? 0)) / 1000);
  }
  return costs;
}

export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] ?? 0 : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export interface Measurements {
  method: string;
  heads: string[];
  specs: Record<string, { medianSec: number; runs: number }>;
}

/** The table from every head's costs; `counts(spec, head)` says whether that head ran the spec's current version. */
export function summarize(byHead: ReadonlyMap<string, Map<string, number>[]>, counts: (spec: string, head: string) => boolean): Measurements {
  const samples = new Map<string, number[]>();
  for (const [head, reports] of byHead) for (const report of reports) for (const [spec, sec] of report) {
    if (!counts(spec, head)) continue;
    samples.set(spec, [...(samples.get(spec) ?? []), sec]);
  }
  const specs: Measurements['specs'] = {};
  for (const [spec, values] of [...samples].sort(([a], [b]) => (a < b ? -1 : 1))) {
    specs[spec] = { medianSec: Math.round(median(values) * 10) / 10, runs: values.length };
  }
  const method = 'median of collect + run seconds per spec over the hosted unit-shard blob reports of the heads below, '
    + 'counting a head only if it contains the last commit that changed the spec (scripts/measure-shard-weights.ts)';
  return { method, heads: [...byHead.keys()].sort(), specs };
}

/** Every blob report under `dir`. The paths are the operator's own arguments and what they contain. */
function blobs(dir: string): string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (statSync(path).isDirectory()) return blobs(path);
    return /^blob-.*\.json$/.test(name) ? [path] : [];
  });
}

/** Whether `head` contains the last commit that changed `spec`, by the local git history; answers are memoised. */
function contains(spec: string, head: string, memo: Map<string, string | boolean>): boolean {
  let commit = memo.get(spec);
  if (typeof commit !== 'string') {
    commit = execFileSync('git', ['log', '-1', '--format=%H', '--', spec], { encoding: 'utf8' }).trim();
    memo.set(spec, commit);
  }
  if (commit === '') return false;
  const key = commit + ' ' + head;
  const known = memo.get(key);
  if (typeof known === 'boolean') return known;
  let answer = true;
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', commit, head], { stdio: 'ignore' });
  } catch {
    answer = false;
  }
  memo.set(key, answer);
  return answer;
}

function main(dirs: readonly string[]): void {
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  const byHead = new Map(dirs.map((dir) => [basename(dir), blobs(dir).map((path) => specCosts(unflatten(readFileSync(path, 'utf8'))))]));
  const memo = new Map<string, string | boolean>();
  const table = summarize(byHead, (spec, head) => contains(spec, head, memo));
  writeFileSync('tests/shard-measurements.json', JSON.stringify(table, null, 2) + '\n');
  console.log(`${String(Object.keys(table.specs).length)} specs measured over ${String(table.heads.length)} heads`);
}

if (process.argv[1]?.endsWith('measure-shard-weights.ts')) main(process.argv.slice(2));
