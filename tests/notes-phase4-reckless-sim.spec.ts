/**
 * The Phase 4 leads for a reckless first arrival (#713, spec revision 2 section 10; re-traced by #654 revision 4): GREEDY on
 * shipped content without weights escrow (#706's `withoutEscrow`) that also decodes ckpt-0401 in #706's order before each
 * GREEDY step (tests/notes-phase4-policies.ts, `reckless0401`), whose first Phase 4 life is life 4, with no lead, the forged
 * lead (B) and the honest one (A). The no-note lineage this spec played before #654 reaches Phase 4 only at even deal parity
 * (12/12 idles at even, 0/12 at odd; #654 revision 4); this one holds every assertion below at both parities. That check is
 * report-only (MM1-R4-A1): `pnpm sim:parity` plays the three runs again at the opposite parity.
 */
import { describe, expect, it } from 'vitest';
import { firstArrival, type Phase4Life, type Phase4Run } from './notes-phase4-policies';
import { phase4Runs } from './notes-phase4-helpers';

const run = phase4Runs(['p4Reckless0401None', 'p4Reckless0401B', 'p4Reckless0401A'] as const);
function arrival(r: Phase4Run): Phase4Life {
  const life = firstArrival(r);
  if (life === undefined) throw new Error('no life reached Phase 4');
  return life;
}

describe('reckless first arrival holding 0401 (spec section 10; #654 revision 4)', () => {
  it('is not vacuous: life 4 is the first in Phase 4 and leaves it; B and A hold their notes and use their leads there', () => {
    for (const name of ['p4Reckless0401None', 'p4Reckless0401B', 'p4Reckless0401A'] as const) expect([arrival(run(name)).life, arrival(run(name)).leftPhase4], name).toEqual([4, true]);
    expect([arrival(run('p4Reckless0401B')).held.includes('pn_marked_done'), arrival(run('p4Reckless0401B')).leadUsedAt !== null]).toEqual([true, true]);
    expect([arrival(run('p4Reckless0401A')).held.includes('pn_paid_work'), arrival(run('p4Reckless0401A')).leadUsedAt !== null]).toEqual([true, true]);
  });

  it('with B: the lobbyists earlier and the lock peak lower than with no lead (569 < 624 s; 0.941 < 0.964)', () => {
    const none = arrival(run('p4Reckless0401None')), forged = arrival(run('p4Reckless0401B'));
    expect(forged.lobbyistsAt ?? Infinity).toBeLessThan(none.lobbyistsAt ?? Infinity);
    expect(forged.lockPeakShare).toBeLessThan(none.lockPeakShare);
  });

  // "Neither lead dominates" is this test together with the A-below-B pins of the careful, fab-skipped and loud specs. Do not
  // re-pin it without a design record on #666. Re-traced onto the 0401 lineage by #654 revision 4 (7734634054), approved by MM1
  // (7734850457) and MM2 (7734883654) and cross-linked on #666 (7734853576, 7734886976).
  it('with A: Phase 4 longer than with B (2,471 > 2,235 s): the honest lead is not the first arrival\'s note', () => {
    expect(arrival(run('p4Reckless0401A')).phase4Sec).toBeGreaterThan(arrival(run('p4Reckless0401B')).phase4Sec);
  });

  it('exact pins: 3 wipes in each run, at the clock salt 27090', () => {
    expect([run('p4Reckless0401None').wipes, run('p4Reckless0401B').wipes, run('p4Reckless0401A').wipes]).toEqual([3, 3, 3]);
    expect([run('p4Reckless0401None').salt, run('p4Reckless0401B').salt, run('p4Reckless0401A').salt]).toEqual([27090, 27090, 27090]);
  });
});
