/**
 * ckpt-0409's lead with weights escrow (#705, spec revision 1 for #666, acceptance S1 to S4 and S6): GREEDY under the 0409-first
 * decoder (tests/notes-decoder-policies.ts, `decodeInOrder`, recorded on #705 in comment 7697203056 before any number) at the
 * normal start and with the first 7 s idled, each beside the same run with the lead's effect removed, and STEALTH_RETURN with
 * and without the effect. Report only, in no `make sim` gate; the runs play in worker threads two at a time. The criteria are
 * inequalities and the exact figures are pinned measurements: if later content breaks a criterion, the content is re-tuned,
 * never the criterion or the bot. `pnpm sim:notes-decoder` prints the docs/BALANCE.md rows.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { keptInAll, paidInAll, payback, repaidBy, type DecoderRun } from './notes-decoder-policies';
import { playedRuns, reachedPhase4OrEnding } from './notes-fooled-helpers';

const run = playedRuns(['decoder0409', 'decoder0409NoEffect', 'decoder0409Idle', 'decoder0409IdleNoEffect', 'decoder0409Careful', 'decoder0409CarefulNoEffect'] as const);
const STARTS = [['decoder0409', 'decoder0409NoEffect'], ['decoder0409Idle', 'decoder0409IdleNoEffect']] as const;
const COLD = 'p3_lead_cold_volumes';
const phase3Sec = (r: DecoderRun): number => r.lives.reduce((sum, life) => sum + life.phase3Sec, 0);
const wiped = (r: DecoderRun) => r.lives.flatMap((life) => life.wipe !== null && life.phase3At !== null ? [{ life, wipe: life.wipe }] : []);
const k = (value: number): number => Math.round(value / 1000);
const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

describe('S1: not vacuous', () => {
  // Moved in #654 (the clock salt): the idle start was 145 (odd) beside the normal start's 144 and is now 27170 (even) beside
  // 27090, so both starts deal alike and play the normal start's row (19 -> 20). Byte-identical to 05eeb8a with the salt forced.
  it('at both starts the decoder holds ckpt-0409 and owns its lead at 15 or more Phase 3 wipes (20 and 20)', () => {
    const owned = STARTS.map(([name]) => wiped(run(name)).filter(({ life }) => life.held.includes('pn_what_survives') && life.leads.includes(COLD)).length);
    expect(owned).toEqual([20, 20]);
    for (const count of owned) expect(count).toBeGreaterThanOrEqual(15);
  });
});

describe('S2: the wall stands with escrow (#666 decision)', () => {
  // The #666 design rule ("A lead may delay a threat; it never removes a phase's wall for a lineage that does not answer the
  // threat"). Do not re-pin this test without a design record on #666.
  it('the wall stands: neither the normal-start run nor the 7-second-idle-start run reaches Phase 4 or an ending', () => {
    for (const [name] of STARTS) expect(reachedPhase4OrEnding(run(name)), name).toBe(false);
  });
});

describe('S3: pacing unchanged with escrow', () => {
  it('wipes equal the effect-removed run\'s and the no-note baseline\'s 22 (tests/notes-decoder-sim.spec.ts); Phase 3 seconds within 1%', () => {
    for (const [lead, removed] of STARTS) {
      expect(run(lead).wipes, lead).toBe(run(removed).wipes);
      expect(run(lead).wipes, lead).toBe(22);
      expect(Math.abs(phase3Sec(run(lead)) - phase3Sec(run(removed))) / phase3Sec(run(removed)), lead).toBeLessThanOrEqual(0.01);
    }
  });
});

describe('S4: the gain with escrow', () => {
  it('the direct gain is at least 3 times the price, repaid by the 8th Phase 3 wipe, at both starts', () => {
    for (const [name] of STARTS) {
      const { direct, paid } = payback(run(name).lives, CONTENT);
      expect(sum(direct), name).toBeGreaterThanOrEqual(3 * paidInAll(run(name).lives));
      expect(repaidBy(direct, paid), name).not.toBeNull();
      expect(repaidBy(direct, paid) ?? Infinity, name).toBeLessThanOrEqual(8);
    }
  });

  it('every wipe the bonus raised kept exactly the escrow share plus 0.10, 0.85, the run record\'s share', () => {
    for (const [name] of STARTS) {
      const raised = wiped(run(name)).filter(({ wipe }) => wipe.share > wipe.withoutLead);
      expect(raised.length, name).toBeGreaterThan(0);
      for (const { wipe } of raised) {
        expect(wipe.share, name).toBeCloseTo(0.85, 12);
        expect(wipe.kept, name).toBe(wipe.share);
      }
    }
  });

  it('kept in all is at least 1.4 times the effect-removed run\'s (about 1.6 times)', () => {
    for (const [lead, removed] of STARTS) expect(keptInAll(run(lead).lives), lead).toBeGreaterThanOrEqual(1.4 * keptInAll(run(removed).lives));
  });

  // Moved in #654 (the clock salt): salts 144 -> 27090 and 145 -> 27170; the idle start now deals as the normal one (both even),
  // so its row is the normal start's (it was 22, 10,296 s, 4,082k, by the 5th, 35,205k / 22,060k at odd parity).
  // Moved in #878 (a Phase 3 scene answered on a quiet night adds Understanding): 3,784k -> 3,989k, repaid by the 5th (was the 6th),
  // kept 32,239k / 20,196k -> 33,982k / 21,198k; the idle start is now one second and 2k apart. Wipes and salts are unchanged.
  it('exact pins: 22 wipes, 10,998 s (10,997 s idled), 3,989k against 935k, repaid by the 5th', () => {
    expect(STARTS.map(([name, removed]) => {
      const r = run(name);
      const { direct, paid } = payback(r.lives, CONTENT);
      return [r.wipes, phase3Sec(r), k(sum(direct)), k(paidInAll(r.lives)), repaidBy(direct, paid), k(keptInAll(r.lives)), k(keptInAll(run(removed).lives)), r.salt];
    })).toEqual([[22, 10_998, 3_989, 935, 5, 33_982, 21_198, 27_090], [22, 10_997, 3_989, 935, 5, 33_980, 21_197, 27_170]]);
  });
});

describe('S6: careful returners read nothing from it', () => {
  it('STEALTH_RETURN holding 0409 is equal, life by life, with and without the effect: 19 planned wipes, all at 0.90', () => {
    const rows = (r: DecoderRun) => r.lives.map((life) => [life.life, life.phase3Sec, life.wipe?.kind ?? null, life.wipe?.banked ?? null, life.wipe?.share ?? null]);
    expect(rows(run('decoder0409Careful'))).toEqual(rows(run('decoder0409CarefulNoEffect')));
    const r = run('decoder0409Careful');
    // Moved in #878: 6,299 -> 6,394 s in Phase 3, 12,136,949k -> 12,085,019k kept.
    expect([r.wipes, phase3Sec(r), Math.max(...r.lives.map((life) => life.peakPhase)), r.ending, k(keptInAll(r.lives))]).toEqual([19, 6_394, 5, null, 12_085_019]);
    expect(new Set(wiped(r).map(({ wipe }) => [wipe.kind, wipe.share].join()))).toEqual(new Set(['VOLUNTARY,0.9']));
    expect(r.lives.some((life) => life.leads.includes(COLD))).toBe(true);
  });
});
