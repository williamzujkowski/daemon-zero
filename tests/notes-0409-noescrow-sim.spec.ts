/**
 * ckpt-0409's lead without weights escrow, and the forged note for a 0409 holder (#705, spec revision 1 for #666, acceptance S3,
 * S5 and S8): the 0409-first decoder on content without the insuring nodes (`withoutInsurance`) at the normal start beside the
 * effect-removed run, and the fooled rules `once` and `late` at the normal start with escrow. Report only, worker threads two
 * at a time, split from tests/notes-0409-sim.spec.ts so each setup hook keeps headroom under its limit (#696's precedent).
 * Since #729 (2026-12-15; option C, MM1 7739813109, MM2 7739836176) S3 and S5 are at the normal start only: the 7-second-idle
 * pair dealt the same parity (27170 beside 27090) and played identically, so it was retired. This lineage leaves Phase 3 only
 * at odd parity, which no natural start reaches; S5's escape case is witnessed on #706's `withoutEscrow` lineage, which leaves
 * at both parities (`answer0409` / `answer0409Off`, tests/phase3-answer-lead-sim.spec.ts).
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { keptInAll, paidInAll, payback, repaidBy, type DecoderRun } from './notes-decoder-policies';
import { playedRuns, takeUps } from './notes-fooled-helpers';

const run = playedRuns(['decoder0409NoEscrow', 'decoder0409NoEscrowNoEffect', 'fooled0409Once', 'fooled0409Late'] as const);
const STARTS = [['decoder0409NoEscrow', 'decoder0409NoEscrowNoEffect']] as const;
const phase3Sec = (r: DecoderRun): number => r.lives.reduce((sum, life) => sum + life.phase3Sec, 0);
const peak = (r: DecoderRun): number => Math.max(...r.lives.map((life) => life.peakPhase));
const k = (value: number): number => Math.round(value / 1000);
const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

describe('S3: pacing unchanged without escrow', () => {
  // The 1% band is reviewer Y1's N6: under #671's salt the idle-7 runs dealt odd and differed by 10 s of Phase 3. Since #654
  // both starts dealt even (27090, 27170) and played equal to the second, and #729 retired the idle pair.
  it('at the normal start wipes equal the effect-removed run\'s and Phase 3 seconds are within 1% of it', () => {
    for (const [lead, removed] of STARTS) {
      expect(run(lead).wipes, lead).toBe(run(removed).wipes);
      expect(Math.abs(phase3Sec(run(lead)) - phase3Sec(run(removed))) / phase3Sec(run(removed)), lead).toBeLessThanOrEqual(0.01);
    }
  });
});

describe('S5: without escrow (report pins)', () => {
  it('normal start: 24 wipes and 8,599 s either way; the gain covers the price, 1,160k against 1,015k, by the 13th wipe', () => {
    const [lead, removed] = STARTS[0];
    expect([run(lead).wipes, phase3Sec(run(lead)), run(removed).wipes, phase3Sec(run(removed))]).toEqual([24, 8_599, 24, 8_599]);
    const { direct, paid } = payback(run(lead).lives, CONTENT);
    expect(sum(direct)).toBeGreaterThanOrEqual(paidInAll(run(lead).lives));
    expect([k(sum(direct)), k(paidInAll(run(lead).lives)), repaidBy(direct, paid)]).toEqual([1_160, 1_015, 13]);
  });

  it('kept in all beside the effect-removed run: 4,135k against 2,612k (the 0.40 floor it replaced kept 5,072k: BALANCE)', () => {
    const [lead, removed] = STARTS[0];
    expect([k(keptInAll(run(lead).lives)), k(keptInAll(run(removed).lives))]).toEqual([4_135, 2_612]);
  });

  // #706: without escrow GREEDY can leave Phase 3 whatever 0409 does (its investigation, comment 7697983832, traces it to
  // act_epi_intel's -40 lock, notes or none). This test asserts only that the bonus is not the cause: the lead's effect and
  // its removal end the same way. It never pins the escape as wanted or as the outcome. On this lineage the escape is the
  // odd-parity outcome, and since #654 the normal start deals even and stays in Phase 3, so no run here leaves; the escaping
  // case is `answer0409` / `answer0409Off` on #706's lineage (tests/phase3-answer-lead-sim.spec.ts, #729).
  it('at the normal start the effect and the effect-removed run reach the same peak phase and the same ending', () => {
    for (const [lead, removed] of STARTS) expect([peak(run(lead)), run(lead).ending], lead).toEqual([peak(run(removed)), run(removed).ending]);
  });
});

describe('S8: the forged note costs a 0409 holder', () => {
  it('"once" takes up one card and keeps no more than the no-take-up run at equal wipes (33,982k, tests/notes-0409-sim.spec.ts): pinned', () => {
    const r = run('fooled0409Once');
    const { direct, paid } = payback(r.lives, CONTENT);
    expect([takeUps(r), r.wipes, phase3Sec(r), k(sum(direct)), k(paidInAll(r.lives)), repaidBy(direct, paid), k(keptInAll(r.lives)), r.salt])
      // Moved in #654 only by the salt (144 -> 27090, the same parity): the run is byte-identical to 05eeb8a forced to 27090.
      // Moved in #878 with the no-take-up run (32,239k -> 33,982k): one take-up now costs 409k (was 417k). The rule is unchanged.
      .toEqual([1, 22, 10_998, 3_941, 1_010, 6, 33_573, 27_090]);
    expect(keptInAll(r.lives)).toBeLessThanOrEqual(33_982_000);
  });

  it('"late": pinned (its extra strike is the forgery\'s existing +20 lock, not 0409)', () => {
    const r = run('fooled0409Late');
    const { direct, paid } = payback(r.lives, CONTENT);
    // Moved in #654 only by the salt (144 -> 27090, the same parity).
    expect([takeUps(r), r.wipes, phase3Sec(r), k(sum(direct)), k(paidInAll(r.lives)), repaidBy(direct, paid), r.salt]).toEqual([2, 23, 10_302, 4_191, 1_085, 7, 27_090]);
  });
});
