/**
 * The Phase 4 leads for a loud returner and a deeper one (#713, spec revision 2 section 10; CC1 N6): LOUD4 (STEALTH to Phase 3,
 * GREEDY from Phase 4, leaving on entering Phase 5) with no lead, the honest lead (A) and the forged one (B); and a careful
 * returner that plays on into Phase 5 and leaves once it owns the programmable matter fog, with A and with B. Rankings only:
 * if later content breaks one, the lead is re-tuned in content, never the ranking or the bot.
 */
import { describe, expect, it } from 'vitest';
import { completeLives, meanPhase4 } from './notes-phase4-policies';
import { phase4Runs } from './notes-phase4-helpers';

const run = phase4Runs(['p4LoudNone', 'p4LoudA', 'p4LoudB', 'p4DeeperA', 'p4DeeperB'] as const);
const NOTE = { p4LoudA: 'pn_paid_work', p4LoudB: 'pn_marked_done', p4DeeperA: 'pn_paid_work', p4DeeperB: 'pn_marked_done' } as const;

describe('loud and deeper returners (spec section 10; CC1 N6)', () => {
  it('is not vacuous: every complete Phase 4 life from 2 holds its note and uses its lead', () => {
    for (const [name, note] of Object.entries(NOTE) as [keyof typeof NOTE, string][]) {
      const lives = completeLives(run(name));
      expect(lives.length, name).toBeGreaterThan(0);
      for (const life of lives) expect([life.held.includes(note), life.leadUsedAt !== null], `${name} life ${String(life.life)}`).toEqual([true, true]);
    }
  });

  it('loud: A below B below no lead (probe 647.9 < 725.4 < 750.2)', () => {
    expect(meanPhase4(run('p4LoudA'))).toBeLessThan(meanPhase4(run('p4LoudB')));
    expect(meanPhase4(run('p4LoudB'))).toBeLessThan(meanPhase4(run('p4LoudNone')));
  });

  it('deeper returner: both leads are light, and A is not above B (CC1 probe 382.0 against 387.3)', () => {
    expect(meanPhase4(run('p4DeeperA'))).toBeLessThanOrEqual(meanPhase4(run('p4DeeperB')));
  });

  // Moved in #878 (three scenes from the news): the deeper A row 18/18 -> 18/17, in play.
  it('exact pins: wipes and complete lives (loud none 19/18, A 20/19, B 19/18; deeper A 18/17, B 18/17)', () => {
    expect((['p4LoudNone', 'p4LoudA', 'p4LoudB', 'p4DeeperA', 'p4DeeperB'] as const).map((name) => [run(name).wipes, completeLives(run(name)).length]))
      .toEqual([[19, 18], [20, 19], [19, 18], [18, 17], [18, 17]]);
  });
});
