/**
 * The CI shard split (#505): every spec runs in exactly one shard, the heavy ones spread out, and the weights stay near
 * what hosted CI measured (#669, tests/shard-measurements.json).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { median, specCosts, summarize, unflatten } from '../scripts/measure-shard-weights';
import { resolve } from 'node:path';
import type { TestSpecification, Vitest } from 'vitest/node';
import { assignShards, BalancedShardSequencer, CHECKS_JOB_SPECS, HEAVY_SPEC_SEC, HEAVY_THRESHOLD_SEC, LIGHT_SPEC_SEC, orderShard, PARALLEL_WORKER_SPECS, UNIT_SHARD_COUNT,
  weightIsFar } from './shard-balance.mjs';
import measured from './shard-measurements.json';

// The specs the unit shards run: the checks-job ones run elsewhere (tests/ci-spec-split.spec.ts proves the split).
const SPECS = readdirSync('tests').filter((file) => file.endsWith('.spec.ts')).map((file) => 'tests/' + file)
  .filter((path) => !CHECKS_JOB_SPECS.includes(path)).sort();
// The CI unit shards, 0-based (ci-spec-split.spec.ts checks ci.yml runs this many).
const SHARDS = Array.from({ length: UNIT_SHARD_COUNT }, (_, shard) => shard);
const load = (paths: readonly string[], shards: readonly number[], shard: number) =>
  paths.reduce((sum, path, at) => sum + (shards[at] === shard ? HEAVY_SPEC_SEC[path] ?? LIGHT_SPEC_SEC : 0), 0);

describe('assignShards', () => {
  it('names only specs that exist, so a renamed heavy spec cannot silently fall back to the light weight', () => {
    for (const path of Object.keys(HEAVY_SPEC_SEC)) expect(SPECS, path).toContain(path);
  });

  it('weights every spec that plays full campaigns in a worker thread as heavy (#671, reviewer W\'s B1)', () => {
    // A worker campaign counted as a light spec moved two heavy specs beside note-ghost-margin and timed it out.
    // Built from parts so this file's own text never matches it.
    const needle = ['from', "'./sim-worker-helpers'"].join(' ');
    // The paths come from listing tests/ itself, not from input.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const workers = SPECS.filter((path) => readFileSync(path, 'utf8').includes(needle));
    expect(workers.length).toBeGreaterThan(0);
    expect(workers.filter((path) => HEAVY_SPEC_SEC[path] === undefined)).toEqual([]);
  });

  it('puts every spec in exactly one of the CI shards, whatever order the files arrive in', () => {
    const shards = assignShards(SPECS, UNIT_SHARD_COUNT);
    expect(shards.every((shard) => shard >= 0 && shard < UNIT_SHARD_COUNT)).toBe(true);
    expect(new Set(shards).size).toBe(UNIT_SHARD_COUNT);
    const reversed = [...SPECS].reverse();
    const again = assignShards(reversed, UNIT_SHARD_COUNT);
    expect(reversed.map((path, at) => [path, again[at]]).sort()).toEqual(SPECS.map((path, at) => [path, shards[at]]).sort());
  });

  it('keeps each shard within the heaviest spec of the even share, and splits the heaviest one per shard apart', () => {
    const shards = assignShards(SPECS, UNIT_SHARD_COUNT);
    const total = SHARDS.map((shard) => load(SPECS, shards, shard));
    const heaviest = Math.max(...Object.values(HEAVY_SPEC_SEC));
    const even = total.reduce((sum, value) => sum + value, 0) / UNIT_SHARD_COUNT;
    for (const value of total) expect(Math.abs(value - even)).toBeLessThan(heaviest);
    const top = Object.entries(HEAVY_SPEC_SEC).sort(([, a], [, b]) => b - a).slice(0, UNIT_SHARD_COUNT).map(([path]) => shards[SPECS.indexOf(path)]);
    expect(new Set(top).size).toBe(UNIT_SHARD_COUNT);
  });

  it('is longest-first to the least-loaded shard, ties to the lower shard and equal weights in path order', () => {
    const weights = { a: 5, b: 4, c: 3, d: 3 };
    expect(assignShards(['d', 'c', 'b', 'a'], 2, weights)).toEqual([0, 1, 1, 0]);
    expect(assignShards(['x', 'y', 'z'], 3, {})).toEqual([0, 1, 2]);
    expect(assignShards(['x', 'y'], 1, {})).toEqual([0, 0]);
  });

  it('spreads the specs that play two workers at once before balancing time (#669)', () => {
    // Plain longest-first puts p1 and p2 together (x 10 | p1 5 + p2 4). Each plays two campaigns at once, so together they
    // starve their shard's CPU: on PR #704's first head three of them shared a shard and sim-reachable took 341 s (median 199).
    expect(assignShards(['x', 'p1', 'p2'], 2, { x: 10, p1: 5, p2: 4 }, [])).toEqual([0, 1, 1]);
    expect(assignShards(['x', 'p1', 'p2'], 2, { x: 10, p1: 5, p2: 4 }, ['p1', 'p2'])).toEqual([1, 0, 1]);
    // Where the count and the load disagree, the count decides (#740, XX2 N1): after p1 | p2, p3 the next goes to the
    // shard with fewer two-worker specs (0, at load 10), not the lighter one (1, at load 2), which least load alone picks.
    expect(assignShards(['p1', 'p2', 'p3', 'p4'], 2, { p1: 10, p2: 1, p3: 1, p4: 1 }, ['p1', 'p2', 'p3', 'p4'])).toEqual([0, 1, 1, 0]);
    // Never more than an even share of them in any shard, on the real list.
    const shards = assignShards(SPECS, UNIT_SHARD_COUNT);
    const counts = SHARDS.map((shard) => PARALLEL_WORKER_SPECS.filter((path) => shards[SPECS.indexOf(path)] === shard).length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });

  it('lists every spec that plays worker campaigns side by side, each also weighted as heavy', () => {
    for (const path of PARALLEL_WORKER_SPECS) {
      expect(SPECS, path).toContain(path);
      expect(HEAVY_SPEC_SEC[path], path).toBeDefined();
    }
    // A spec awaiting several worker plays at once in its own text (the notes-fooled specs do it through
    // tests/notes-fooled-helpers.ts and are listed by name). Built from parts so this file's own text never matches.
    const [together, worker] = ['Promise' + '.all(', 'playIn' + 'Worker'];
    // The paths come from listing tests/ itself, not from input.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    const side = SPECS.filter((path) => { const text = readFileSync(path, 'utf8'); return text.includes(together) && text.includes(worker); });
    expect(side.length).toBeGreaterThan(0);
    expect(side.filter((path) => !PARALLEL_WORKER_SPECS.includes(path))).toEqual([]);
  });
});

/**
 * The order inside a shard (#715). Without it Vitest runs larger files first when it has no cached timings, as on every CI
 * runner, and the small two-worker spec files went last: at 92a84b6 three of them started together 420-620 s into shard 2,
 * the shard took 14m37s on a slow runner and the job hit its 15-minute limit.
 */
describe('orderShard', () => {
  it('queues the heaviest first, with equal weights in the order they arrive', () => {
    expect(orderShard(['light-big', 'heavy-small', 'light-small'], 3, { 'heavy-small': 10 }, [])).toEqual(['heavy-small', 'light-big', 'light-small']);
  });

  it('starts a two-worker spec only when no other is running while other files wait, and the rest once nothing else is left', () => {
    // Heaviest first alone would queue p1, p2, x, y: p1 and p2 together on two slots. Here p2 waits until p1's weight runs out.
    expect(orderShard(['z', 'y', 'x', 'p2', 'p1'], 2, { p1: 10, p2: 9, x: 8, y: 7, z: 1 }, ['p1', 'p2'])).toEqual(['p1', 'x', 'y', 'p2', 'z']);
    expect(orderShard(['p2', 'p1'], 3, { p1: 5, p2: 4 }, ['p1', 'p2'])).toEqual(['p1', 'p2']);
    expect(orderShard(['a', 'b'], 0, { a: 1, b: 2 }, [])).toEqual(['b', 'a']);
  });

  it('on the real shards, queues every heavy spec that is not two-worker before any light one, and keeps every file', () => {
    const shards = assignShards(SPECS, UNIT_SHARD_COUNT);
    for (const shard of SHARDS) {
      const mine = SPECS.filter((_, at) => shards[at] === shard);
      const order = orderShard(mine, 3);
      expect([...order].sort()).toEqual(mine);
      const firstLight = order.findIndex((path) => HEAVY_SPEC_SEC[path] === undefined);
      const lastHeavy = Math.max(...order.map((path, at) => (HEAVY_SPEC_SEC[path] !== undefined && !PARALLEL_WORKER_SPECS.includes(path) ? at : -1)));
      expect(lastHeavy).toBeLessThan(firstLight);
    }
  });

  it('is the order BalancedShardSequencer.sort gives Vitest, which on its own runs the larger file first', async () => {
    // A heavy small file and a light large one, as a CI runner sees them: no cached results, so Vitest sorts by size.
    const [heavy, light] = ['tests/sim-repin-guard.spec.ts', 'tests/shard-balance.spec.ts'];
    const project = { name: '', config: { sequence: { groupOrder: 0 }, isolate: true } };
    const files = [heavy, light].map((path) => ({ moduleId: resolve(path), project })) as unknown as TestSpecification[];
    const ctx = { config: { root: resolve('.'), maxWorkers: 3 }, cache: { getTestSpecificationResult: () => undefined } } as unknown as Vitest;
    expect(HEAVY_SPEC_SEC[light]).toBeUndefined();
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    expect(readFileSync(light, 'utf8').length).toBeGreaterThan(readFileSync(heavy, 'utf8').length);
    const sorted = await new BalancedShardSequencer(ctx).sort([...files].reverse());
    expect(sorted.map((file) => file.moduleId)).toEqual([resolve(heavy), resolve(light)]);
  });
});

/**
 * The guard (#669): the committed table of hosted medians against the weights. It reads committed numbers, never the
 * clock of the run it is in, so a slow or fast runner cannot make it pass or fail; the table changes only when someone
 * regenerates it (docs/TESTING.md, "Test runtime budget"), and a spec changed since then is judged at the next refresh.
 */
describe('the weights against hosted measurements', () => {
  const onDisk = (spec: string) => SPECS.includes(spec);
  const medians = Object.entries(measured.specs).filter(([spec]) => onDisk(spec));

  it('comes from at least twelve hosted heads, by the documented method', () => {
    expect(measured.heads.length).toBeGreaterThanOrEqual(12);
    expect(measured.method).toContain('collect + run');
    expect(medians.length).toBeGreaterThan(SPECS.length / 2);
  });

  it('lists every spec whose hosted median reaches the threshold', () => {
    const unlisted = medians.filter(([spec, { medianSec }]) => medianSec >= HEAVY_THRESHOLD_SEC && HEAVY_SPEC_SEC[spec] === undefined);
    expect(unlisted.map(([spec, { medianSec }]) => spec + ' ' + String(medianSec))).toEqual([]);
  });

  it('keeps every listed weight near its hosted median', () => {
    const far = medians.filter(([spec, { medianSec }]) => HEAVY_SPEC_SEC[spec] !== undefined && weightIsFar(HEAVY_SPEC_SEC[spec] ?? 0, medianSec));
    expect(far.map(([spec, { medianSec }]) => `${spec}: weight ${String(HEAVY_SPEC_SEC[spec])}, median ${String(medianSec)}`)).toEqual([]);
  });

  it('weighs an unlisted spec at the mean median of the unlisted specs', () => {
    const light = medians.filter(([spec]) => HEAVY_SPEC_SEC[spec] === undefined).map(([, { medianSec }]) => medianSec);
    const mean = light.reduce((sum, value) => sum + value, 0) / light.length;
    expect(weightIsFar(LIGHT_SPEC_SEC, mean, 0.5), `LIGHT_SPEC_SEC ${String(LIGHT_SPEC_SEC)}, mean ${mean.toFixed(2)}`).toBe(false);
  });

  it('calls a weight far only when it is off by half again and by more than the slack', () => {
    expect([weightIsFar(10, 51.8), weightIsFar(18, 74.3), weightIsFar(94, 212.3), weightIsFar(150, 94)]).toEqual([true, true, true, true]);
    expect([weightIsFar(52, 67.1), weightIsFar(8, 9.7), weightIsFar(3, 7.9), weightIsFar(100, 149)]).toEqual([false, false, false, false]);
    expect([weightIsFar(1.4, 2.4, 0.5), weightIsFar(2.4, 2.0, 0.5)]).toEqual([true, false]);
  });
});

describe('the measurement script (scripts/measure-shard-weights.ts)', () => {
  // A blob report as Vitest writes it with flatted: entry 0 is the root, strings inside are indices of other entries.
  const blob = JSON.stringify([
    ['1', '2', '3'], '4.0.0',
    ['4', '5'],
    {},
    { filepath: '6', collectDuration: 1500, result: '7' },
    { filepath: '8', result: '9' },
    '/home/runner/work/daemon-zero/daemon-zero/tests/a.spec.ts', { duration: 2500 },
    '/home/runner/work/daemon-zero/daemon-zero/tests/b.spec.ts', {},
  ]);

  it('reads a flatted blob report, cycles and shared references included', () => {
    expect(unflatten(blob)).toEqual(['4.0.0', [
      { filepath: '/home/runner/work/daemon-zero/daemon-zero/tests/a.spec.ts', collectDuration: 1500, result: { duration: 2500 } },
      { filepath: '/home/runner/work/daemon-zero/daemon-zero/tests/b.spec.ts', result: {} },
    ], {}]);
    const cyclic = unflatten(JSON.stringify([{ self: '0', name: '1' }, 'loop'])) as { self: unknown; name: string };
    expect([cyclic.self === cyclic, cyclic.name]).toEqual([true, 'loop']);
  });

  it('costs a spec its collection plus its run, in seconds', () => {
    expect([...specCosts(unflatten(blob))]).toEqual([['tests/a.spec.ts', 4], ['tests/b.spec.ts', 0]]);
  });

  it('takes the median over the heads that ran each spec\'s current version', () => {
    expect([median([3, 1, 2]), median([4, 1, 3, 2]), median([])]).toEqual([2, 2.5, 0]);
    const byHead = new Map([
      ['old', [new Map([['tests/a.spec.ts', 90], ['tests/b.spec.ts', 1]])]],
      ['new', [new Map([['tests/a.spec.ts', 10], ['tests/b.spec.ts', 3]]), new Map([['tests/a.spec.ts', 12]])]],
    ]);
    const table = summarize(byHead, (spec, head) => head === 'new' || spec === 'tests/b.spec.ts');
    expect(table.heads).toEqual(['new', 'old']);
    expect(table.specs).toEqual({ 'tests/a.spec.ts': { medianSec: 11, runs: 2 }, 'tests/b.spec.ts': { medianSec: 2, runs: 2 } });
  });
});
