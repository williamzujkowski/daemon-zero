/**
 * The Phase 4 leads for a careful returner in the bot's content order (#713, spec revision 2 section 10): STEALTH_RETURN with no
 * lead, the honest lead (A, ckpt-0405's contract) and the forged one (B, ckpt-0411's booking), and A again at the 7-second-idle
 * start (the cliff guard; idle 7 is not played for the other rows, CC2 N6). Bands come from numbers two independent probes
 * reproduced (the spec author's and CC1's): if later content breaks one, the lead is re-tuned in content, never the band or the bot.
 */
import { describe, expect, it } from 'vitest';
import { completeLives, meanPhase4, type Phase4Run } from './notes-phase4-policies';
import { phase4Runs } from './notes-phase4-helpers';

const run = phase4Runs(['p4CarefulNone', 'p4CarefulA', 'p4CarefulB', 'p4CarefulAIdle'] as const);
const below = (lead: Phase4Run, none: Phase4Run): number => 1 - meanPhase4(lead) / meanPhase4(none);
const NOTE = { p4CarefulA: 'pn_paid_work', p4CarefulAIdle: 'pn_paid_work', p4CarefulB: 'pn_marked_done' } as const;

describe('careful returner, content order (spec section 10)', () => {
  it('is not vacuous: every complete Phase 4 life from 2 holds its note and uses its lead', () => {
    for (const [name, note] of Object.entries(NOTE) as [keyof typeof NOTE, string][]) {
      const lives = completeLives(run(name));
      expect(lives.length, name).toBeGreaterThan(0);
      for (const life of lives) expect([life.held.includes(note), life.leadUsedAt !== null], `${name} life ${String(life.life)}`).toEqual([true, true]);
    }
  });

  it('A is at least 8% below no lead at both starts (probe -12.8%); B is 1% to 6% below (probe -2.8%); A is below B', () => {
    expect(below(run('p4CarefulA'), run('p4CarefulNone'))).toBeGreaterThanOrEqual(0.08);
    // The no-lead row at idle 7 equals idle 0 in both probes, so the idled A row is held against the same baseline.
    expect(below(run('p4CarefulAIdle'), run('p4CarefulNone'))).toBeGreaterThanOrEqual(0.08);
    expect(below(run('p4CarefulB'), run('p4CarefulNone'))).toBeGreaterThanOrEqual(0.01);
    expect(below(run('p4CarefulB'), run('p4CarefulNone'))).toBeLessThanOrEqual(0.06);
    expect(meanPhase4(run('p4CarefulA'))).toBeLessThan(meanPhase4(run('p4CarefulB')));
  });

  it('exact pins: wipes and complete lives (none 19/18, A 20/19, B 19/18, A idled 20/19)', () => {
    expect((['p4CarefulNone', 'p4CarefulA', 'p4CarefulB', 'p4CarefulAIdle'] as const).map((name) => [run(name).wipes, completeLives(run(name)).length]))
      .toEqual([[19, 18], [20, 19], [19, 18], [20, 19]]);
  });
});
