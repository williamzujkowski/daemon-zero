/**
 * Shared by the notesFooled specs (#696): playing a list of scenarios in worker threads, two at a time, and the acceptance one
 * start's runs must meet (spec revision 3 "Measurement", rules fixed on #696 before any number, 7669473366). The runs are split
 * across files by start so each file's setup hook keeps real headroom under its limit on a shared CI shard (reviewer U2's B1).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { perStruckLife, type DecoderRun } from './notes-decoder-policies';
import { playInWorker } from './sim-worker-helpers';
import type { SimScenario } from './sim-worker-scenarios';

const SLOW_MS = 300_000;
/** The decoder scenarios take no input; the generic signature cannot see that through a type parameter. */
const playDecoder = playInWorker as (scenario: SimScenario) => Promise<unknown>;

/** Plays `names` once for the file, two at a time; the returned lookup fails loudly for a run that was not played. */
export function playedRuns<Name extends SimScenario>(names: readonly Name[]): (name: Name) => DecoderRun {
  const runs = new Map<Name, DecoderRun>();
  beforeAll(async () => {
    for (let at = 0; at < names.length; at += 2) {
      const pair = names.slice(at, at + 2);
      const played = await Promise.all(pair.map((name) => playDecoder(name) as Promise<DecoderRun>));
      pair.forEach((name, index) => { const result = played[index]; if (result !== undefined) runs.set(name, result); });
    }
  }, SLOW_MS);
  return (name) => {
    const found = runs.get(name);
    if (found === undefined) throw new Error('not played: ' + name);
    return found;
  };
}

export const takeUps = (r: DecoderRun): number => r.lives.reduce((sum, life) => sum + life.takeUps.length, 0);
export const reachedPhase4OrEnding = (r: DecoderRun): boolean => r.ending !== null || r.lives.some((life) => life.peakPhase >= 4);

/** One start's acceptance: the decoder's run and the three fooled rules' runs at that start. */
export function fooledAcceptance(start: string, runs: { decoder: () => DecoderRun; every: () => DecoderRun; once: () => DecoderRun; late: () => DecoderRun }): void {
  describe(`notesFooled at the ${start} (spec "Measurement" acceptance)`, () => {
    const fooled = (): [string, DecoderRun][] => [['every', runs.every()], ['once', runs.once()], ['late', runs.late()]];

    it('is not vacuous: every rule takes up at least one card; "once" takes exactly one', () => {
      for (const [rule, run] of fooled()) expect(takeUps(run), rule).toBeGreaterThanOrEqual(1);
      expect(takeUps(runs.once())).toBe(1);
    });

    // The #666 design rule ("A lead may delay a threat; it never removes a phase's wall for a lineage that does not answer the
    // threat"). Do not re-pin this test without a design record on #666.
    it('the wall stands: no fooled run reaches Phase 4 or an ending', () => {
      for (const [rule, run] of fooled()) expect(reachedPhase4OrEnding(run), rule).toBe(false);
    });

    it('it only costs: taking every card leaves Phase 3 seconds per struck life at most the decoder\'s and wipes at least the decoder\'s', () => {
      expect(perStruckLife(runs.every())).toBeLessThanOrEqual(perStruckLife(runs.decoder()));
      expect(runs.every().wipes).toBeGreaterThanOrEqual(runs.decoder().wipes);
    });

    it('the deal salt equals the decoder\'s in every run', () => {
      for (const [rule, run] of fooled()) expect(run.salt, rule).toBe(runs.decoder().salt);
    });
  });
}
