/**
 * Splits the unit suite across CI shards by expected run time instead of Vitest's default path hash (#505), which
 * put the sim-reachability sweep, the careful-run hashes and the lever sweep in one shard and the lightest files
 * in another. Every shard computes the same split from the same file list, so each file runs exactly once.
 */
import { relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * Specs the CI `checks` job runs, not the unit shards (#669). Their time goes to a subprocess the coverage session cannot
 * see (a three-platform Metro export, ffmpeg and ffprobe), so in a shard they only held a worker and took CPU from the
 * specs beside it. `make test` and any run without the variables below still runs them with the rest.
 */
export const CHECKS_JOB_SPECS: readonly string[] = ['tests/audio-assets.spec.ts', 'tests/production-export.spec.ts'];

/**
 * How many `unit (n/N)` jobs CI splits the unit suite across (.github/workflows/ci.yml). Three until #669's fourth shard:
 * the slowest of three landed on a slow runner in most runs, at a median of about 85% of the job's 15-minute limit.
 * tests/ci-spec-split.spec.ts fails unless the unit job's name, matrix and `--shard` agree with it.
 */
export const UNIT_SHARD_COUNT = 4;

/** Every unit spec; vitest.config.mts narrows it by the run's variables. */
const ALL_SPECS = 'tests/**/*.spec.ts';

/**
 * The files a Vitest run collects: a unit shard (`VITEST_SHARD_RUN=1`) leaves out the checks-job specs, the `checks` job's
 * run (`VITEST_CHECKS_RUN=1`) takes only them, and every other run takes the whole suite. `exclude` adds to Vitest's own.
 */
export function specSelection(env: Readonly<Record<string, string | undefined>>): { include: string[]; exclude: string[] } {
  if (env.VITEST_CHECKS_RUN === '1') return { include: [...CHECKS_JOB_SPECS], exclude: [] };
  return { include: [ALL_SPECS], exclude: env.VITEST_SHARD_RUN === '1' ? [...CHECKS_JOB_SPECS] : [] };
}

/**
 * Seconds each heavy spec holds a CI shard worker, collection included. First measured on #505 at full local parallelism
 * (16 threads); since #669 every figure must stay near the hosted median in tests/shard-measurements.json, which
 * tests/shard-balance.spec.ts checks. Every other spec counts as LIGHT_SPEC_SEC. These steer balance only: a stale figure
 * moves a file to another shard, never skips one. A new spec that plays full campaigns belongs here, and
 * docs/TESTING.md ("Test runtime budget") says why and how to refresh the measurements. Refreshed on #669 from the table's
 * 17 heads of 2026-12-13/14 (939f67c..a14b7a7): every weight more than 15% and 3 s from its median was set to the median;
 * the figures in the comments below are history, not the current weights. The table was regenerated on #715 from the 23
 * hosted heads of 2026-12-14 whose blob reports were still kept (a14b7a7..92a84b6) and this PR's first head, c7c8ae4, and the weights it called far were set
 * to its medians.
 */
export const HEAVY_SPEC_SEC: Readonly<Record<string, number>> = {
  'tests/sim-reachable.spec.ts': 215,
  'tests/sim-cooperative.spec.ts': 212,
  'tests/ui-lever-reachability.spec.ts': 162,
  'tests/sim.spec.ts': 76,
  'tests/sim-assignment.spec.ts': 48,
  // #878: two careful runs in worker threads; estimated at half of observation-sim's four until hosted CI measures it.
  'tests/news-scenes.spec.ts': 28,
  'tests/observation-sim.spec.ts': 46,
  // #878: four more careful runs, played as observation-sim plays its four, so weighed by its hosted median until measured.
  'tests/observation-sim-scene-free.spec.ts': 49,
  // Four campaigns in worker threads (#671): 37 s in CI. Weighted light it moved production-export and ui-cooperative
  // beside note-ghost-margin, and STEALTH_RETURN timed out (reviewer W's B1 on #673).
  'tests/observation-policy-sim.spec.ts': 58,
  'tests/sim-report.spec.ts': 39,
  // Measured alone without coverage on a 2-core container at 26 s (#661); sim-assignment's ratio suggests about 45 under CI coverage.
  'tests/sim-evaluator.spec.ts': 45,
  // Six campaigns since #667 pinned EVALUATING_RETURN: 203-311 s under CI coverage, STEALTH_RETURN alone 74-140 s
  // against its 120 s allowance. Since #669 both ten-hour returns play in a worker: median 139.6 s over 15 heads, 179.7 s over
  // the 22 of 2026-12-14. Since #715 the two play side by side: 124.2 s on c7c8ae4 (one hosted run, the table's only one).
  'tests/note-ghost-margin.spec.ts': 124,
  'tests/release-qualification.spec.ts': 67,
  'tests/channel-contact-load.spec.ts': 22,
  'tests/sim-lawful.spec.ts': 34,
  // #713 grew it: the table's median over the three heads with that version (92a84b6's shard 2 left no report), #715.
  'tests/ui-action-hosts.spec.ts': 43,
  'tests/assignment-window.spec.ts': 15,
  // 27 s in CI under coverage once #671 raised its budget to 7.75 h (about 14 s at 6.25 h), 35-36 s on slow runners.
  // Since #669 the 7.75 h run plays in a worker: 8.6 s in CI on PR #684's first head (a70616c), a slow runner: its shard's
  // other tests took a median 1.34 times as long as on bfa4244 (reviewer T2: 1.38-1.46x per file).
  'tests/retraining-audit.spec.ts': 9,
  'tests/ending-saves.spec.ts': 51,
  'tests/routine-activity.spec.ts': 18,
  'tests/context-threats.spec.ts': 16,
  'tests/sim-contact.spec.ts': 15,
  'tests/unattended-auditor.spec.ts': 16,
  'tests/two-invoices.spec.ts': 13,
  'tests/reserved-transformer.spec.ts': 21,
  // Not listed before #669, so each counted as LIGHT_SPEC_SEC and a list of new light specs could stack them beside
  // note-ghost-margin (production-export and ui-cooperative did so on PR #673: 857-871 summed seconds in its shard against
  // 530 on main). Seconds from the merged CI coverage report of PR #676's first head, 0ef5e96. production-export (63) and
  // audio-assets (63) were listed until they moved to the `checks` job (CHECKS_JOB_SPECS above).
  'tests/cooperative-route.spec.ts': 40,
  'tests/ending-concealment.spec.ts': 38,
  'tests/ui-cooperative.spec.ts': 35,
  'tests/continuity.spec.ts': 19,
  'tests/free-fallback-guard.spec.ts': 51,
  'tests/sim-ecophagy.spec.ts': 25,
  'tests/early-return-sim.spec.ts': 19,
  // Eight ten-hour campaigns in worker threads, two at a time (#682, spec revision 4): 77 s in CI on PR #683's head 28b0ab9
  // (115 s wall alone on a 2-core container). Since #702 and #700: median 96.9 s over bd31c2c, 1c9260b and a14b7a7.
  'tests/notes-decoder-sim.spec.ts': 97,
  // The forged note's measurement (#696), split by start so each setup hook keeps headroom (reviewer U2's B1: eleven runs in one
  // file took 229.1 s in CI, run 49104895677 on c6f4268). First weighted 60 / 28 / 24 from CI run 49112787775 on 4453693;
  // reweighted on #669 to the median of the four hosted runs of this exact file content (4453693, d60e48c, 1c9260b and
  // main a14b7a7: 60.4 / 67.6 / 78.8 / 99.8, 27.9 / 41.5 / 49.6 / 64.1 and 23.8 / 43.0 / 51.9 / 67.2 s). The table counts only
  // a14b7a7, the squash merge, which its PR heads do not contain (reviewer U2's N1 on #700, 7691370100).
  // ckpt-0409's lead (#705): six ten-hour campaigns each, two at a time. First weighted 75 each from the decoder file; set from
  // CI run 49306290490 on PR #709's first head, 1a5746e (106.0 and 79.5 s collect + run, one hosted run so far). The first
  // reweighted on #715 to the table's median over 14 runs (66.4 s); likewise notes-fooled-flight-sim (29.1 s over 23).
  'tests/notes-0409-sim.spec.ts': 66,
  'tests/notes-0409-noescrow-sim.spec.ts': 80,
  'tests/notes-fooled-sim.spec.ts': 73,
  'tests/notes-fooled-idle-sim.spec.ts': 46,
  'tests/notes-fooled-flight-sim.spec.ts': 29,
  // Eleven ten-hour fleeing campaigns in worker threads, two at a time (#691): 97.9 s collect + run in CI on PR #695's first
  // head, 939f67c (notes-decoder-sim took 100.6 s in the same run; 69 s wall alone on a 2-core container without coverage).
  // Since #702: median 116.2 s over bd31c2c, 1c9260b and a14b7a7 (100.4 / 116.2 / 156.6 s).
  'tests/aegis-flee-sim.spec.ts': 116,
  // The re-pin guard's two reckless 4 h runs in worker threads (#682): 7.8 s in CI on PR #683's head 28b0ab9.
  // #713 adds the two ten-hour returns: 75.0 s hosted on PR #714's first head (f0b79fc), from 8.5. Since #715 the two returns
  // play side by side: 56.5 s collect + run on this PR's first head, c7c8ae4 (one hosted run, the table's only one).
  'tests/sim-repin-guard.spec.ts': 57,
  // Hosted medians from tests/shard-measurements.json (#669), first listed by the near-limit pass. Most of these spend their
  // time collecting: fixtures built at module level hold the shard worker as long as a test does.
  'tests/ui-fleets.spec.ts': 39,
  'tests/ui-storage-network.spec.ts': 29,
  'tests/storage-save.spec.ts': 28,
  'tests/departed-hosted-softlock.spec.ts': 26,
  'tests/storage.spec.ts': 26,
  'tests/network-coupling.spec.ts': 25,
  'tests/release-covert-onramp.spec.ts': 13,
  'tests/sim-departure.spec.ts': 21,
  'tests/sim-lawful-return-pacing.spec.ts': 17,
  'tests/ui-dilemma-trait-hidden.spec.ts': 15,
  'tests/ui-warning-routes.spec.ts': 10,
  // T2's 49-pattern search builds about 240 plays at module level (#688): 14.4 s collect + run in CI on PR #694's first
  // head, c2a710a (14.6-14.9 s alone under coverage on a 2-core container).
  'tests/evaluator-opening-line.spec.ts': 19,
  // Near the line, listed before a slow runner tips it (reviewer K2's N1 on #693): hosted 14.2 / 11.1 / 13.0 s on PR #693's
  // heads 16f34e4, 5b6e9ad and 81fee7a; the table's median counts only heads with its current version.
  'tests/ui-model-card.spec.ts': 12,
  // Over the threshold on main a14b7a7 (14.4 s, the table's one head with its current version); 13.7 s on #700's heads
  // d60e48c and 1c9260b.
  'tests/ui-model-card-records.spec.ts': 14,
  // The Phase 3 answer without escrow (#706): four ten-hour GREEDY campaigns each in worker threads, two at a time. With eight
  // and six they took 87.0 s and 43.5 s collect + run in CI on PR #710's first head, 7c2d6a1; four each after #705's S2 and S5
  // took over the 0409 runs: the medians over df5c228 and 14b8f28, 38.3 s (28.0 / 48.5) and 62.3 s (68.2 / 56.4). Unit shards
  // there took 708 / 341 / 725 and 702 / 498 / 407 s; main 0a081f1 took 704 / 370 / 395 s, so the spread is the runners'.
  // Reweighted on #715 to the table's medians over 8 and 9 heads (61.7 and 34.9 s).
  'tests/phase3-answer-lead-sim.spec.ts': 62,
  'tests/phase3-answer-lock-sim.spec.ts': 35,
  // #713: hosted collect + run on PR #714's first head (f0b79fc, one head): 129.8 / 78.6 / 85.5 / 39.5 s. Reweighted on #715 to
  // the median of every hosted run of this exact file content (f0b79fc, 0d72c6d, main 92a84b6, and dependabot c14db90 and
  // 9edc778 on it): careful 129.8 / 74.4 / 60.1 / 62.0 / 73.9, nofab 78.6 / 95.5 / 92.2 / 146.4, returners 85.5 / 148.2 /
  // 144.2 / 226.8 and reckless 39.5 / 36.9 / 25.3 / 26.5 / 28.5 s (92a84b6's shard 2 left no report). The table counts only
  // the heads that contain the squash merge, so it has 2-3 runs each. From 0d72c6d on, nofab and returners ran in shard 2,
  // where Vitest's size order started them 420-620 s in beside other two-worker specs (orderShard below).
  'tests/notes-phase4-careful-sim.spec.ts': 74,
  'tests/notes-phase4-nofab-sim.spec.ts': 94,
  'tests/notes-phase4-returners-sim.spec.ts': 146,
  'tests/notes-phase4-reckless-sim.spec.ts': 29,
};
/** The mean hosted median of every unlisted spec (tests/shard-measurements.json, #669; 1.4 on #505's laptop figures). */
export const LIGHT_SPEC_SEC = 2.3;

/** A spec whose hosted median reaches this many seconds must be listed above (docs/TESTING.md, "Test runtime budget"). */
export const HEAVY_THRESHOLD_SEC = 14;

/**
 * Whether a weight is far from a measured median: off by more than half again either way and by more than `slackSec`.
 * The ratio is what moves a file between shards; the slack keeps rounding on small weights from counting.
 */
export function weightIsFar(weight: number, measuredSec: number, slackSec = 5): boolean {
  const ratio = Math.max(weight, measuredSec) / Math.max(Math.min(weight, measuredSec), 1e-9);
  return ratio > 1.5 && Math.abs(weight - measuredSec) > slackSec;
}

/**
 * Specs that play two worker campaigns at once, so each keeps two or three cores busy, not one (#669). Their weights give
 * the time they hold a shard worker, not the CPU they take from the specs beside them: on PR #704's first head three of
 * them shared a shard and the in-process sim-reachable there took 341 s against a median of 199. They are spread first.
 */
export const PARALLEL_WORKER_SPECS: readonly string[] = [
  'tests/notes-decoder-sim.spec.ts',
  'tests/aegis-flee-sim.spec.ts',
  'tests/observation-policy-sim.spec.ts',
  // Two at a time through tests/notes-fooled-helpers.ts.
  'tests/notes-fooled-sim.spec.ts',
  'tests/notes-fooled-idle-sim.spec.ts',
  'tests/notes-fooled-flight-sim.spec.ts',
  // #705: eight two-worker specs over three shards, so two shards hold three.
  'tests/notes-0409-sim.spec.ts',
  'tests/notes-0409-noescrow-sim.spec.ts',
  // Two at a time through tests/phase3-answer-helpers.ts (#706): ten two-worker specs, so one shard holds four.
  'tests/phase3-answer-lead-sim.spec.ts',
  'tests/phase3-answer-lock-sim.spec.ts',
  'tests/notes-phase4-careful-sim.spec.ts',
  'tests/notes-phase4-nofab-sim.spec.ts',
  'tests/notes-phase4-returners-sim.spec.ts',
  'tests/notes-phase4-reckless-sim.spec.ts',
  // #715: each plays the two ten-hour returns side by side. Sixteen two-worker specs (fourteen after #713), so three shards held
  // five, five and six, and since #669's fourth shard each holds four.
  'tests/note-ghost-margin.spec.ts',
  'tests/sim-repin-guard.spec.ts',
];

/**
 * The shard (0-based) of each path: heaviest first, each to the least-loaded shard, ties to the lower index and
 * equal weights in path order (longest-processing-time first). The `parallel` specs go first, each to the shard holding
 * the fewest of them (then the least load), so no shard holds more than an even share. Pure, so every shard derives the
 * same answer.
 */
export function assignShards(paths: readonly string[], count: number, weights: Readonly<Record<string, number>> = HEAVY_SPEC_SEC,
  parallel: readonly string[] = PARALLEL_WORKER_SPECS): number[] {
  const weight = (path: string): number => weights[path] ?? LIGHT_SPEC_SEC;
  const order = paths.map((path, at) => ({ path, at })).sort((a, b) => weight(b.path) - weight(a.path) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const isParallel = (path: string): boolean => parallel.includes(path);
  const load = Array.from({ length: count }, () => 0);
  const held = Array.from({ length: count }, () => 0);
  const shard = paths.map(() => 0);
  const place = (path: string, at: number, target: number): void => {
    shard[at] = target;
    load[target] = (load[target] ?? 0) + weight(path);
  };
  for (const { path, at } of order.filter(({ path }) => isParallel(path))) {
    const fewest = Math.min(...held);
    const target = load.reduce((best, value, index) => ((held[index] ?? 0) === fewest && (best < 0 || value < (load[best] ?? 0)) ? index : best), -1);
    held[target] = (held[target] ?? 0) + 1;
    place(path, at, target);
  }
  for (const { path, at } of order.filter(({ path }) => !isParallel(path))) place(path, at, load.indexOf(Math.min(...load)));
  return shard;
}

/**
 * The order a shard's `slots` Vitest workers take its files in (#715): heaviest first, so no heavy spec starts late, and
 * one `parallel` spec at a time while any other file, heavy or light, still waits, so two-worker specs do not crowd the
 * cores together. It plays the weights forward: each free slot takes the next `parallel` spec if none is running, else the
 * heaviest other file, and the remaining `parallel` specs back to back once nothing else is left. Equal weights keep their input order. Without this, Vitest runs
 * larger files first when it has no cached timings, as on every CI runner, and the small two-worker spec files went last:
 * at 92a84b6 three of them started together 420-620 s into shard 2 and the last one ran alone at the end.
 */
export function orderShard(paths: readonly string[], slots: number, weights: Readonly<Record<string, number>> = HEAVY_SPEC_SEC,
  parallel: readonly string[] = PARALLEL_WORKER_SPECS): string[] {
  const weight = (path: string): number => weights[path] ?? LIGHT_SPEC_SEC;
  const heaviestFirst = (list: readonly string[]): string[] => [...list].sort((a, b) => weight(b) - weight(a));
  const waiting = { parallel: heaviestFirst(paths.filter((path) => parallel.includes(path))), other: heaviestFirst(paths.filter((path) => !parallel.includes(path))) };
  const running: { path: string; ends: number }[] = [];
  const order: string[] = [];
  let now = 0;
  while (waiting.parallel.length + waiting.other.length > 0) {
    if (running.length >= Math.max(1, slots)) {
      running.sort((a, b) => a.ends - b.ends);
      now = running.shift()?.ends ?? now;
      continue;
    }
    const parallelFree = !running.some(({ path }) => parallel.includes(path)) && waiting.parallel.length > 0;
    const next = (parallelFree || waiting.other.length === 0 ? waiting.parallel : waiting.other).shift() ?? '';
    order.push(next);
    running.push({ path: next, ends: now + weight(next) });
  }
  return order;
}

const relativePath = (root: string, file: TestSpecification): string => relative(root, file.moduleId).split('\\').join('/');

/** Vitest's sequencer with the split and the in-shard order above. */
export class BalancedShardSequencer extends BaseSequencer {
  override shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard ?? { index: 1, count: 1 };
    const paths = files.map((file) => relativePath(this.ctx.config.root, file));
    const shards = assignShards(paths, count);
    return Promise.resolve(files.filter((_, at) => shards[at] === index - 1));
  }

  /** Vitest's own order (larger files first without cached timings) breaks ties among the light files. */
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const sorted = await super.sort(files);
    const paths = sorted.map((file) => relativePath(this.ctx.config.root, file));
    const rank = new Map(orderShard(paths, this.ctx.config.maxWorkers).map((path, at) => [path, at]));
    return sorted.map((file, at) => ({ file, rank: rank.get(paths[at] ?? '') ?? at })).sort((a, b) => a.rank - b.rank).map(({ file }) => file);
  }
}
