/** The careful comparison with and without the finds (#659, A6), shared by its shipped pair and its scene-free pair (#878). */
import { expect } from 'vitest';
import type { SimReport } from '../src/engine/sim/headlessSim';
import { playInWorker } from './sim-worker-helpers';
import type { SimScenario } from './sim-worker-scenarios';

/** Each find occupies the interrupt slot for its omen and the spacing hold: 45 s + 4 s. No arrival may move by more. */
const ONE_FIND_SEC = 49;
export const FINDS = ['dil_find_operator_key', 'dil_find_idle_reservation'];

/** Plays each scenario at most once for the file that holds the returned function. */
export function playedOnce(): (scenario: SimScenario) => Promise<SimReport> {
  const runs = new Map<SimScenario, Promise<SimReport>>();
  return (scenario) => {
    const run = runs.get(scenario) ?? (playInWorker(scenario) as Promise<SimReport>);
    runs.set(scenario, run);
    return run;
  };
}

/** The run with finds finishes the same way as its baseline without them, and no arrival moves by more than one find's hold. */
export function expectWithinOneFind(run: SimReport, without: SimReport): void {
  expect(run.victory).toBe(true);
  expect(without.victory).toBe(true);
  expect(without.ending).toBe(run.ending);
  expect(without.finalState.campaign.observation.ledger).toEqual([]);
  expect(without.finalState.resolvedDilemmas.filter((id) => FINDS.includes(id))).toEqual([]);
  // Nothing differs before the finds' trigger hardware is owned, late in Phase 2.
  for (const phase of [0, 1, 2]) expect(run.phaseReachedAtSec[phase], 'phase ' + String(phase)).toBe(without.phaseReachedAtSec[phase]);
  const moved = [3, 4, 5, 6].map((phase) => Math.abs((run.phaseReachedAtSec[phase] ?? NaN) - (without.phaseReachedAtSec[phase] ?? NaN)));
  expect(Math.max(...moved, Math.abs(run.simSeconds - without.simSeconds))).toBeLessThanOrEqual(ONE_FIND_SEC);
}
