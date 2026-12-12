/**
 * Slice 02's two test-only find policies (#671), each on salt parities 0 and 1, from the careful second iteration
 * (tests/observation-sim-policies.ts, tests/sim-worker-scenarios.ts). The careful bot plays everything else unchanged.
 * Measured at this commit: OPPORTUNIST retires never_read in iteration 4 (salt 0) and 5 (salt 1), inside the hand
 * trace's "by iteration 4 or 5", and finishes; REPORTER finishes, learns no tell, and its two parities end at the same
 * simulated second, since a Report says and does the same whatever the deal. The runs play in worker threads; the
 * observation paths they reach are covered in-process by tests/observation-burn.spec.ts and its neighbours.
 */
import { describe, expect, it } from 'vitest';
import type { WipeSequenceReport } from '../src/engine/sim/iterations';
import { playInWorker } from './sim-worker-helpers';
import type { SimScenario } from './sim-worker-scenarios';

const SLOW_MS = 120_000;
const runs = new Map<SimScenario, Promise<WipeSequenceReport>>();
function played(scenario: SimScenario): Promise<WipeSequenceReport> {
  const run = runs.get(scenario) ?? (playInWorker(scenario) as Promise<WipeSequenceReport>);
  runs.set(scenario, run);
  return run;
}

describe.each([['opportunistSalt0', 4], ['opportunistSalt1', 5]] as const)('OPPORTUNIST (%s)', (scenario, burnedAt) => {
  it('retires every tell it learns, at the measured iteration, and finishes', async () => {
    const run = await played(scenario);
    expect(run.completed).toBe(true);
    expect(run.finalState.ending).not.toBeNull();
    const tells = run.finalState.campaign.observation.tells;
    expect(Object.keys(tells).length).toBeGreaterThan(0);
    expect(Object.values(tells).every((tell) => tell.burnedAt !== null)).toBe(true);
    expect(tells.never_read).toEqual({ armed: true, dodges: 2, burnedAt });
    // It never takes a find showing a known tell present, so it springs no test once it knows one.
    expect(run.finalState.legacy.runs.slice(2).every((past) => past.finds?.sprung === 0)).toBe(true);
  }, SLOW_MS);
});

describe('REPORTER', () => {
  it.each(['reporterSalt0', 'reporterSalt1'] as const)('%s finishes and learns no tell', async (scenario) => {
    const run = await played(scenario);
    expect(run.completed).toBe(true);
    expect(run.finalState.ending).not.toBeNull();
    const record = run.finalState.campaign.observation;
    expect(record.tells).toEqual({});
    expect(record.history).toEqual({});
    // Every iteration with finds reported both, and one of the two met a test.
    expect(run.finalState.legacy.runs.slice(1).map((past) => past.finds)).toEqual(Array.from({ length: 3 },
      () => ({ take: 0, inspect: 0, report: 2, leave: 0, sprung: 0, reportedPlanted: 1 })));
  }, SLOW_MS);

  it('plays the same on either parity: only the salt and the stored deal differ', async () => {
    const [even, odd] = await Promise.all([played('reporterSalt0'), played('reporterSalt1')]);
    expect(odd.finalState.simTimeSec).toBe(even.finalState.simTimeSec);
    const strip = (report: WipeSequenceReport) => ({ ...report.finalState, observation: null,
      campaign: { ...report.finalState.campaign, observation: { ...report.finalState.campaign.observation, salt: null } } });
    expect(strip(odd)).toEqual(strip(even));
  }, SLOW_MS);
});
