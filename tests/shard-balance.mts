/**
 * Splits the unit suite across CI shards by expected run time instead of Vitest's default path hash (#505), which
 * put the sim-reachability sweep, the careful-run hashes and the lever sweep in one shard and the lightest files
 * in another. Every shard computes the same split from the same file list, so each file runs exactly once.
 */
import { relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * Seconds each heavy spec took under coverage at full local parallelism (16 threads), measured on #505 on top of
 * 8912b95 (#504's hostiles merged). Every other spec counts as LIGHT_SPEC_SEC. These steer balance only: a stale figure moves a file to another shard, never
 * skips one. A new spec that plays full campaigns belongs here, and docs/TESTING.md ("Test runtime budget") says why.
 */
export const HEAVY_SPEC_SEC: Readonly<Record<string, number>> = {
  'tests/sim-reachable.spec.ts': 143,
  'tests/sim-cooperative.spec.ts': 94,
  'tests/audio-assets.spec.ts': 83,
  'tests/ui-lever-reachability.spec.ts': 81,
  'tests/sim.spec.ts': 67,
  'tests/sim-assignment.spec.ts': 48,
  'tests/observation-sim.spec.ts': 30,
  // Four campaigns in worker threads (#671): 37 s in CI. Weighted light it moved production-export and ui-cooperative
  // beside note-ghost-margin, and STEALTH_RETURN timed out (reviewer W's B1 on #673).
  'tests/observation-policy-sim.spec.ts': 37,
  'tests/sim-report.spec.ts': 48,
  // Measured alone without coverage on a 2-core container at 26 s (#661); sim-assignment's ratio suggests about 45 under CI coverage.
  'tests/sim-evaluator.spec.ts': 45,
  // Six campaigns since #667 pinned EVALUATING_RETURN: 203-311 s under CI coverage, STEALTH_RETURN alone 74-140 s
  // against its 120 s allowance. Since #669 both ten-hour returns play in a worker; about 180 s expected.
  'tests/note-ghost-margin.spec.ts': 180,
  'tests/release-qualification.spec.ts': 33,
  'tests/channel-contact-load.spec.ts': 28,
  'tests/sim-lawful.spec.ts': 27,
  'tests/ui-action-hosts.spec.ts': 25,
  'tests/assignment-window.spec.ts': 20,
  // 27 s in CI under coverage once #671 raised its budget to 7.75 h (about 14 s at 6.25 h), 35-36 s on slow runners.
  // Since #669 the 7.75 h run plays in a worker: 8.6 s in CI on PR #684's first head (a70616c), a slow runner: its shard's
  // other tests took a median 1.34 times as long as on bfa4244 (reviewer T2: 1.38-1.46x per file).
  'tests/retraining-audit.spec.ts': 9,
  'tests/ending-saves.spec.ts': 18,
  'tests/routine-activity.spec.ts': 18,
  'tests/context-threats.spec.ts': 16,
  'tests/sim-contact.spec.ts': 15,
  'tests/unattended-auditor.spec.ts': 10,
  'tests/two-invoices.spec.ts': 30,
  'tests/reserved-transformer.spec.ts': 10,
  // Not listed before #669, so each counted as LIGHT_SPEC_SEC and a list of new light specs could stack them beside
  // note-ghost-margin (production-export and ui-cooperative did so on PR #673: 857-871 summed seconds in its shard against
  // 530 on main). Seconds from the merged CI coverage report of PR #676's first head, 0ef5e96, except production-export:
  // the median of 26 hosted coverage runs on 2026-12-12 (46.8-88.3 s, a cold all-platform Metro export; #660).
  'tests/production-export.spec.ts': 63,
  'tests/cooperative-route.spec.ts': 45,
  'tests/ending-concealment.spec.ts': 38,
  'tests/ui-cooperative.spec.ts': 35,
  'tests/continuity.spec.ts': 32,
  'tests/free-fallback-guard.spec.ts': 26,
  'tests/sim-ecophagy.spec.ts': 25,
  'tests/early-return-sim.spec.ts': 14,
  // Eight ten-hour campaigns in worker threads, two at a time (#682, spec revision 4): 77 s in CI on PR #683's head 28b0ab9
  // (115 s wall alone on a 2-core container).
  'tests/notes-decoder-sim.spec.ts': 77,
  // The re-pin guard's two reckless 4 h runs in worker threads (#682): 7.8 s in CI on PR #683's head 28b0ab9.
  'tests/sim-repin-guard.spec.ts': 8,
};
/** The mean of every other spec in the same measurement. */
export const LIGHT_SPEC_SEC = 1.4;

/**
 * The shard (0-based) of each path: heaviest first, each to the least-loaded shard, ties to the lower index and
 * equal weights in path order (longest-processing-time first). Pure, so every shard derives the same answer.
 */
export function assignShards(paths: readonly string[], count: number, weights: Readonly<Record<string, number>> = HEAVY_SPEC_SEC): number[] {
  const weight = (path: string): number => weights[path] ?? LIGHT_SPEC_SEC;
  const order = paths.map((path, at) => ({ path, at })).sort((a, b) => weight(b.path) - weight(a.path) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const load = Array.from({ length: count }, () => 0);
  const shard = paths.map(() => 0);
  for (const { path, at } of order) {
    const least = load.indexOf(Math.min(...load));
    shard[at] = least;
    load[least] = (load[least] ?? 0) + weight(path);
  }
  return shard;
}

/** Vitest's sequencer with the split above; sorting within a shard is Vitest's own. */
export class BalancedShardSequencer extends BaseSequencer {
  override shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard ?? { index: 1, count: 1 };
    const paths = files.map((file) => relative(this.ctx.config.root, file.moduleId).split('\\').join('/'));
    const shards = assignShards(paths, count);
    return Promise.resolve(files.filter((_, at) => shards[at] === index - 1));
  }
}
