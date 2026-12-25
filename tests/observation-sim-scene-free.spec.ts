/**
 * The scene-free pair of the careful comparison (#878, the approved ruling on #659's A6; issue comment 8043362114): the
 * comparison as it was before the three news scenes, whole, on content with those scenes removed by exact id. It measures what a
 * find costs; tests/observation-sim.spec.ts keeps every timing check on shipped content too. A file of its own, so its four
 * full runs are weighed and sharded apart from that one's (TESTING.md, "Test runtime budget").
 */
import { describe, expect, it } from 'vitest';
import type { SimReport } from '../src/engine/sim/headlessSim';
import { expectWithinOneFind, playedOnce } from './observation-sim-compare';
import { NEWS_SCENES } from './observation-sim-helpers';

const SLOW_MS = 60_000;
const played = playedOnce();
const newsScenesIn = (run: SimReport): string[] => run.finalState.resolvedDilemmas.filter((id) => (NEWS_SCENES as readonly string[]).includes(id));

describe.each([
  ['legacy', 'secondCarefulSceneFree', 'secondCarefulSceneFreeWithoutFinds'],
  ['campaign', 'secondCampaignCarefulSceneFree', 'secondCampaignCarefulSceneFreeWithoutFinds'],
] as const)('without the news scenes, the careful bot\'s second iteration under %s rules', (_rules, withFinds, baseline) => {
  // A test of its own, so each full run has the whole time allowance; the comparison below reuses it.
  it('plays the baseline to its end, with no news scene in it', async () => {
    const without = await played(baseline);
    expect(without.victory).toBe(true);
    expect(newsScenesIn(without)).toEqual([]);
  }, SLOW_MS);

  it('reaches every phase within one find\'s hold of the baseline without finds', async () => {
    const without = await played(baseline), run = await played(withFinds);
    expect(newsScenesIn(run)).toEqual([]);
    expectWithinOneFind(run, without);
    // The same story: the baseline's dilemmas, plus the two finds.
    expect(run.dilemmasResolved).toBe(without.dilemmasResolved + 2);
  }, SLOW_MS);
});
