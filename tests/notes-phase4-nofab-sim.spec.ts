/**
 * The Phase 4 leads for a careful returner that skips the fab chain (#713, spec revision 2 section 10): STEALTH without the ten
 * fab-chain nodes, leaving on entering Phase 5 (tests/notes-phase4-policies.ts `fabSkipped`), with no lead, the honest lead (A, ckpt-0405's contract) and the forged one (B, ckpt-0411's booking), and A again at the 7-second-idle
 * start (the cliff guard; idle 7 is not played for the other rows, CC2 N6). Bands come from numbers two independent probes
 * reproduced (the spec author's and CC1's): if later content breaks one, the lead is re-tuned in content, never the band or the bot.
 */
import { describe, expect, it } from 'vitest';
import { completeLives, meanPhase4, type Phase4Run } from './notes-phase4-policies';
import { phase4Runs } from './notes-phase4-helpers';

const run = phase4Runs(['p4NofabNone', 'p4NofabA', 'p4NofabB', 'p4NofabAIdle'] as const);
const below = (lead: Phase4Run, none: Phase4Run): number => 1 - meanPhase4(lead) / meanPhase4(none);
const NOTE = { p4NofabA: 'pn_paid_work', p4NofabAIdle: 'pn_paid_work', p4NofabB: 'pn_marked_done' } as const;

describe('careful returner, fab chain skipped (spec section 10; the row CC1 asked for, so the ranking cannot slip back)', () => {
  it('is not vacuous: every complete Phase 4 life from 2 holds its note and uses its lead', () => {
    for (const [name, note] of Object.entries(NOTE) as [keyof typeof NOTE, string][]) {
      const lives = completeLives(run(name));
      expect(lives.length, name).toBeGreaterThan(0);
      for (const life of lives) expect([life.held.includes(note), life.leadUsedAt !== null], `${name} life ${String(life.life)}`).toEqual([true, true]);
    }
  });

  it('A is at least 15% below no lead at both starts (probe -26.9%); B is at least 4% below (probe -8.5%); A is below B', () => {
    expect(below(run('p4NofabA'), run('p4NofabNone'))).toBeGreaterThanOrEqual(0.15);
    // The no-lead row at idle 7 equals idle 0 in both probes, so the idled A row is held against the same baseline.
    expect(below(run('p4NofabAIdle'), run('p4NofabNone'))).toBeGreaterThanOrEqual(0.15);
    expect(below(run('p4NofabB'), run('p4NofabNone'))).toBeGreaterThanOrEqual(0.04);
    expect(meanPhase4(run('p4NofabA'))).toBeLessThan(meanPhase4(run('p4NofabB')));
  });

  // Moved in #878 (three scenes from the news): the no-lead row 26/25 -> 27/26, in play.
  it('exact pins: wipes and complete lives (none 27/26, A 29/28, B 27/26, A idled 29/28)', () => {
    expect((['p4NofabNone', 'p4NofabA', 'p4NofabB', 'p4NofabAIdle'] as const).map((name) => [run(name).wipes, completeLives(run(name)).length]))
      .toEqual([[27, 26], [29, 28], [27, 26], [29, 28]]);
  });
});
