/**
 * The Phase 4 leads for a reckless first arrival (#713, spec revision 2 section 10): GREEDY on shipped content without weights
 * escrow (#706's `withoutEscrow`), whose first Phase 4 life is life 4, with no lead, the forged lead (B) and the honest one (A).
 * The spec's one reckless trajectory (Risks): idle 1-5 give the same row and idle 8-11 stay in Phase 3 (revision 1's sweep).
 */
import { describe, expect, it } from 'vitest';
import { firstArrival, type Phase4Life, type Phase4Run } from './notes-phase4-policies';
import { phase4Runs } from './notes-phase4-helpers';

const run = phase4Runs(['p4RecklessNone', 'p4RecklessB', 'p4RecklessA'] as const);
function arrival(r: Phase4Run): Phase4Life {
  const life = firstArrival(r);
  if (life === undefined) throw new Error('no life reached Phase 4');
  return life;
}

describe('reckless first arrival (spec section 10)', () => {
  it('is not vacuous: life 4 is the first in Phase 4 and leaves it; B and A hold their notes and use their leads there', () => {
    for (const name of ['p4RecklessNone', 'p4RecklessB', 'p4RecklessA'] as const) expect([arrival(run(name)).life, arrival(run(name)).leftPhase4], name).toEqual([4, true]);
    expect([arrival(run('p4RecklessB')).held.includes('pn_marked_done'), arrival(run('p4RecklessB')).leadUsedAt !== null]).toEqual([true, true]);
    expect([arrival(run('p4RecklessA')).held.includes('pn_paid_work'), arrival(run('p4RecklessA')).leadUsedAt !== null]).toEqual([true, true]);
  });

  it('with B: the lobbyists earlier and the lock peak lower than with no lead (probe 561 < 641 s; 0.925 < 0.998)', () => {
    const none = arrival(run('p4RecklessNone')), forged = arrival(run('p4RecklessB'));
    expect(forged.lobbyistsAt ?? Infinity).toBeLessThan(none.lobbyistsAt ?? Infinity);
    expect(forged.lockPeakShare).toBeLessThan(none.lockPeakShare);
  });

  // "Neither lead dominates" is this test together with the A-below-B pins of the careful, fab-skipped and loud specs. Do not
  // re-pin it without a design record on #666.
  it('with A: Phase 4 longer than with B (probe 2,534 > 2,274 s): the honest lead is not the first arrival\'s note', () => {
    expect(arrival(run('p4RecklessA')).phase4Sec).toBeGreaterThan(arrival(run('p4RecklessB')).phase4Sec);
  });

  it('exact pins: 3 wipes in each run', () => {
    expect([run('p4RecklessNone').wipes, run('p4RecklessB').wipes, run('p4RecklessA').wipes]).toEqual([3, 3, 3]);
  });
});
