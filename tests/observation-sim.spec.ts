/**
 * Careful pacing with finds (#659, reviewer B's A6): the sim bot is not changed, so the careful (STEALTH) run's phase
 * times are asserted against a baseline, the same content without finds. Decks open at iteration 2 and the careful bot
 * never wipes itself, so both runs start in a second iteration. Each find holds the interrupt slot for its omen (45 s)
 * and re-arms the spacing hold (4 s); placing both late in Phase 2, after every story dilemma there has fired, keeps
 * that from moving the story. Measured at this commit (seconds; phases 1 and 2 are identical):
 *   legacy    P3 2883.5 -> 2882.8, P4 5586.3 -> 5601.2, P5 7927.3 -> 7943.9, P6 9786.7 -> 9802.3, end 11366.9 -> 11382.5
 *   campaign  P3 2883.6 -> 2882.9, P4 5784.6 -> 5811.6, P5 8189.2 -> 8213.1, P6 10046.6 -> 10072.5, end 11626.8 -> 11652.7
 * The runs play in worker threads (TESTING.md, "Test runtime budget"): no line's coverage depends on them, since
 * tests/observation-engine.spec.ts covers the observation paths in-process.
 */
import { describe, expect, it } from 'vitest';
import { checkGates } from '../src/engine/sim/gates';
import type { SimReport } from '../src/engine/sim/headlessSim';
import { playInWorker } from './sim-worker-helpers';
import type { SimScenario } from './sim-worker-scenarios';

const SLOW_MS = 60_000;
/** Each find occupies the interrupt slot for its omen and the spacing hold: 45 s + 4 s. No arrival may move by more. */
const ONE_FIND_SEC = 49;
const FINDS = ['dil_find_operator_key', 'dil_find_idle_reservation'];

const runs = new Map<SimScenario, Promise<SimReport>>();
function played(scenario: SimScenario): Promise<SimReport> {
  const run = runs.get(scenario) ?? (playInWorker(scenario) as Promise<SimReport>);
  runs.set(scenario, run);
  return run;
}

const zero = { take: 0, inspect: 0, report: 0, leave: 0 };

/**
 * Slice 02 (#671): the first deal now sets the salt from the log sequence, so each run's salt and deal are pinned, and
 * its phase times must equal slice 01's BALANCE.md figures exactly: the careful bot leaves both finds, and Leave says
 * and does the same whatever the deal. Since #672 the predecessor note's find line, logged at the Phase 2 crossing before
 * the first deal, adds one to each salt (93 -> 94, 96 -> 97), which flips the planted find; the phase times hold. Since #654
 * the salt reads the simulated clock at the first deal (94 -> 21366, 97 -> 21367, each the same parity), so the planted
 * finds and phase times are unchanged and the runs are byte-identical to 05eeb8a with the salt forced to the new values.
 */
const PINNED = {
  legacy: { salt: 21366, planted: 'dil_find_operator_key', phases: [2882.8, 5601.2, 7943.9, 9802.3], end: 11382.5 },
  campaign: { salt: 21367, planted: 'dil_find_idle_reservation', phases: [2882.9, 5811.6, 8213.1, 10072.5], end: 11652.7 },
} as const;

describe.each([
  ['legacy', 'secondCareful', 'secondCarefulWithoutFinds'],
  ['campaign', 'secondCampaignCareful', 'secondCampaignCarefulWithoutFinds'],
] as const)('the careful bot\'s second iteration under %s rules', (rules, withFinds, baseline) => {
  it('finishes with every find left, and within the pacing gates', async () => {
    const run = await played(withFinds);
    expect(run.victory).toBe(true);
    // One wipe: the boot into the second iteration. The careful bot is never caught.
    expect(run.wipes).toBe(1);
    // The pacing gates of `make sim`, with the fixture's own boot wipe set aside: the zero-wipe gate is about being caught.
    expect(checkGates({ ...run, wipes: 0 })).toEqual([]);
    expect(FINDS.every((id) => run.finalState.resolvedDilemmas.includes(id))).toBe(true);
    const record = run.finalState.campaign.observation;
    expect(record.ledger).toEqual([{ iteration: 2, shown: zero, notShown: zero, none: { ...zero, leave: 2 }, sprung: 0, reportedPlanted: 0 }]);
    expect(record.history).toEqual({});
    expect(record.tells).toEqual({});
    // The deck was dealt once, at the first omen, which set the salt: with no history an odd salt plants the second
    // member at iteration 2 and an even one the first.
    expect(record.salt).toBe(PINNED[rules].salt);
    expect(run.finalState.observation.deals).toEqual({ subnet_finds: [PINNED[rules].planted] });
  }, SLOW_MS);

  it('reaches every phase at slice 01\'s measured times, whatever the salt dealt', async () => {
    const run = await played(withFinds);
    const at = (sec: number | undefined) => Math.round((sec ?? NaN) * 10) / 10;
    expect([3, 4, 5, 6].map((phase) => at(run.phaseReachedAtSec[phase]))).toEqual(PINNED[rules].phases);
    expect(at(run.simSeconds)).toBe(PINNED[rules].end);
  }, SLOW_MS);

  it('reaches every phase within one find\'s hold of the baseline without finds', async () => {
    const without = await played(baseline), run = await played(withFinds);
    expect(without.victory).toBe(true);
    expect(without.ending).toBe(run.ending);
    expect(without.finalState.campaign.observation.ledger).toEqual([]);
    expect(without.finalState.resolvedDilemmas.filter((id) => FINDS.includes(id))).toEqual([]);
    // Nothing differs before the finds' trigger hardware is owned, late in Phase 2.
    for (const phase of [0, 1, 2]) expect(run.phaseReachedAtSec[phase], 'phase ' + String(phase)).toBe(without.phaseReachedAtSec[phase]);
    const moved = [3, 4, 5, 6].map((phase) => Math.abs((run.phaseReachedAtSec[phase] ?? NaN) - (without.phaseReachedAtSec[phase] ?? NaN)));
    expect(Math.max(...moved, Math.abs(run.simSeconds - without.simSeconds))).toBeLessThanOrEqual(ONE_FIND_SEC);
    // The same story: the baseline's dilemmas, plus the two finds.
    expect(run.dilemmasResolved).toBe(without.dilemmasResolved + 2);
  }, SLOW_MS);
});
