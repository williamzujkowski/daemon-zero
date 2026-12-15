/**
 * Fleeing AEGIS is not an answer to it (#691, amending #498's planned-wipe rule; approved spec revision 2): GREEDY that
 * purges before a strike, with the decoder or without notes, at the normal and the 7-second-idle start, stays below
 * Phase 4, because a purge AEGIS is watching is seen and hardens the probes. A lineage that flees just under the seen
 * line is unseen and the wall still stands. The flee wrapper (tests/aegis-flee-policies.ts) is a test instrument, not a
 * bot change. Report only, in no `make sim` gate; the runs play in worker threads (#548), two at a time. Wipe counts are
 * not pinned here: docs/BALANCE.md reports them. The last block checks the decoder rows' recorded share on these flights (#692).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { aegisCritical } from '../src/ui/registry/widgetRegistry';
import { criticalByHud } from './aegis-flee-policies';
import { playInWorker } from './sim-worker-helpers';
import type { ScenarioResult, SimScenario } from './sim-worker-scenarios';

const SLOW_MS = 300_000;
const ABOVE = ['decoderRecklessFlee10', 'decoderRecklessFlee10Idle', 'decoderRecklessFlee30', 'decoderRecklessFlee30Idle',
  'baselineRecklessFlee30', 'baselineRecklessFlee30Idle', 'baselineRecklessFleeCritical', 'baselineRecklessFleeCriticalIdle',
  'decoderRecklessFleeCritical', 'decoderRecklessFleeCriticalIdle'] as const satisfies readonly SimScenario[];
const UNDER = 'baselineRecklessFleeUnderLine' satisfies SimScenario;
const NAMES = [...ABOVE, UNDER] as const;
type Name = (typeof NAMES)[number];
type FleeRun = ScenarioResult<'decoderRecklessFlee10'>;
const runs = new Map<Name, FleeRun>();
const run = (name: Name): FleeRun => {
  const found = runs.get(name);
  if (found === undefined) throw new Error('not played: ' + name);
  return found;
};

// Two workers at a time, as the other worker specs play them.
beforeAll(async () => {
  for (let at = 0; at < NAMES.length; at += 2) {
    const pair = NAMES.slice(at, at + 2);
    const played = await Promise.all(pair.map(async (name): Promise<FleeRun> => playInWorker(name)));
    pair.forEach((name, index) => { const result = played[index]; if (result !== undefined) runs.set(name, result); });
  }
}, SLOW_MS);

const reachedPhase4OrEnding = (r: FleeRun): boolean => r.ending !== null || r.lives.some((life) => life.peakPhase >= 4);
/** Lives that reached Phase 3 and ended in a purge of the lineage's own choosing. */
const fledFromPhase3 = (r: FleeRun) => r.lives.filter((life) => life.phase3At !== null && life.wipe?.cause === CONTENT.narrative.wipeVoluntary);

describe('the flee wrapper reads CRITICAL as the HUD does', () => {
  it.each([[89.94, false], [89.95, true], [90, true]] as const)('lock %s: CRITICAL %s', (lock, critical) => {
    expect(criticalByHud(lock, CONTENT)).toBe(critical);
    expect(aegisCritical(lock)).toBe(critical);
  });
});

describe('a purge AEGIS is watching is seen, and fleeing does not escape Phase 3 (#691, #498)', () => {
  it.each(ABOVE)('%s: below Phase 4, fled from Phase 3, every flight seen', (name) => {
    const r = run(name);
    expect(reachedPhase4OrEnding(r)).toBe(false);
    expect(fledFromPhase3(r).length).toBeGreaterThan(0);
    expect(r.flights.filter((flight) => flight.phase === 3).length).toBeGreaterThan(0);
    const share = CONTENT.balance.voluntaryWipeBonus.seenAtLockShare;
    expect(r.flights.every((flight) => flight.lock >= share * flight.strikeAt)).toBe(true);
    expect(r.flights.every((flight) => flight.counted === 0)).toBe(true);
    expect(r.voluntaryWipes).toBe(0);
  });

  it(`${UNDER}: fleeing just under the line is unseen, and the wall still stands`, () => {
    const r = run(UNDER);
    expect(reachedPhase4OrEnding(r)).toBe(false);
    expect(fledFromPhase3(r).length).toBeGreaterThan(0);
    expect(r.flights.length).toBeGreaterThan(0);
    expect(r.flights.every((flight) => flight.counted === 1)).toBe(true);
    expect(r.voluntaryWipes).toBe(r.flights.length);
  });
});

describe('the decoder rows record what a flight kept (#692, reviewer W1 N1)', () => {
  it.each(NAMES)('%s: the recorded share equals the run record\'s kept share at every wipe, seen or unseen flights included', (name) => {
    const wipes = run(name).lives.flatMap((life) => life.wipe ? [life.wipe] : []);
    expect(wipes.some((wipe) => wipe.kind === 'VOLUNTARY')).toBe(true);
    expect(wipes.every((wipe) => wipe.share === wipe.kept && wipe.withLead >= wipe.share)).toBe(true);
  });
});
