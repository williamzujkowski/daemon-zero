/**
 * The notes decoder's rows and 0401's acceptance criterion (#682, spec revision 4 "Decoder policy" and "Acceptance criterion
 * for 0401's value"): STEALTH_RETURN and GREEDY with and without the fixed decode rule (tests/notes-decoder-policies.ts,
 * recorded on #682 in comment 7656714747 before any number), under campaign rules for the sim budget. Report only, in no
 * `make sim` gate; it runs in the CI unit shards. The runs play in worker threads (#548), two at a time; `pnpm
 * sim:notes-decoder` prints the docs/BALANCE.md rows. If later content breaks a criterion here, the lead's value is re-tuned
 * in content, never the criterion or the bot.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { payback, repaidBy, type DecoderRun } from './notes-decoder-policies';
import { playInWorker } from './sim-worker-helpers';
import type { SimScenario } from './sim-worker-scenarios';

const SLOW_MS = 300_000;
const NAMES = ['baselineCareful', 'decoderCareful', 'baselineReckless', 'decoderReckless', 'decoderRecklessNoEffect',
  'decoderRecklessIdle', 'decoderRecklessIdleNoEffect', 'decoderRecklessAt012'] as const satisfies readonly SimScenario[];
type Name = (typeof NAMES)[number];
const runs = new Map<Name, DecoderRun>();
const run = (name: Name): DecoderRun => {
  const found = runs.get(name);
  if (found === undefined) throw new Error('not played: ' + name);
  return found;
};

// Two workers at a time, as the other worker specs play them: four at once starved the other files in a CI shard.
beforeAll(async () => {
  for (let at = 0; at < NAMES.length; at += 2) {
    const pair = NAMES.slice(at, at + 2);
    const played = await Promise.all(pair.map((name) => playInWorker(name) as Promise<DecoderRun>));
    pair.forEach((name, index) => { const result = played[index]; if (result !== undefined) runs.set(name, result); });
  }
}, SLOW_MS);

const phase3Sec = (r: DecoderRun): number => r.lives.reduce((sum, life) => sum + life.phase3Sec, 0);
/** Phase 3 seconds over the lives a wipe ended after they reached Phase 3 (N1's measure, 7658161418). */
const perStruckLife = (r: DecoderRun): number => phase3Sec(r) / r.lives.filter((life) => life.phase3At !== null && life.wipe !== null).length;
const reachedPhase4OrEnding = (r: DecoderRun): boolean => r.ending !== null || r.lives.some((life) => life.peakPhase >= 4);
const atPlace = (life: DecoderRun['lives'][number]): string[] => life.held.filter((id) => id === 'pn_past_the_hunter' || id === 'pn_what_survives');

describe('the decoder follows its fixed rule', () => {
  it('holds ckpt-0401 at forest_edge from its first Phase 3 life and never ckpt-0409; the baselines hold no lead', () => {
    for (const r of [run('decoderCareful'), run('decoderReckless'), run('decoderRecklessIdle')]) {
      const crossed = r.lives.filter((life) => life.phase3At !== null && life.life >= 2);
      expect(crossed.every((life) => atPlace(life).join() === 'pn_past_the_hunter'), r.policy).toBe(true);
      expect(r.lives.some((life) => life.leads.includes('p3_lead_cold_volumes')), r.policy).toBe(false);
    }
    for (const r of [run('baselineCareful'), run('baselineReckless')]) expect(r.lives.every((life) => life.held.length === 0 && life.leads.length === 0), r.policy).toBe(true);
  });
});

describe('0401 at 0.10: the acceptance criterion (spec revision 4)', () => {
  it('is not vacuous: at both starts the decoder holds 0401 and buys p3_lead_dead_peering in some life', () => {
    for (const name of ['decoderReckless', 'decoderRecklessIdle'] as const) {
      expect(run(name).lives.some((life) => life.held.includes('pn_past_the_hunter') && life.leads.includes('p3_lead_dead_peering')), name).toBe(true);
    }
  });

  // The #666 decision (design rule: "A lead may delay a threat; it never removes a phase's wall for a lineage that does not
  // answer the threat."). Do not re-pin this test without a design record on #666.
  it('the wall stands: neither the normal-start run nor the 7-second-idle-start run reaches Phase 4 or an ending', () => {
    expect(reachedPhase4OrEnding(run('decoderReckless'))).toBe(false);
    expect(reachedPhase4OrEnding(run('decoderRecklessIdle'))).toBe(false);
  });

  it('the lead helps: Phase 3 seconds per struck life at least 5% above the effect-removed run, wipes not higher, at both starts', () => {
    for (const [lead, removed] of [['decoderReckless', 'decoderRecklessNoEffect'], ['decoderRecklessIdle', 'decoderRecklessIdleNoEffect']] as const) {
      expect(perStruckLife(run(lead)), lead).toBeGreaterThanOrEqual(1.05 * perStruckLife(run(removed)));
      expect(run(lead).wipes, lead).toBeLessThanOrEqual(run(removed).wipes);
    }
  });

  it('margin: the normal start also holds the wall at 0.12', () => {
    expect(reachedPhase4OrEnding(run('decoderRecklessAt012'))).toBe(false);
  });

  // Moved in #654 (the clock salt): the idled start was salt 145 (odd) beside the normal start's 144; it is now 27170 (even)
  // beside 27090, so it deals as the normal start and its decoder plays 19 wipes, not 22, with 13,560 s in Phase 3 (was
  // 10,905); its effect-removed run 10,826 (was 10,330). Byte-identical to 05eeb8a with each salt forced to its new value.
  it('wipes: pinned exactly (normal 19, removed 22; idle 19, removed 22; 0.12 19), and never more than the baseline\'s 22', () => {
    expect(NAMES.slice(2).map((name) => [name, run(name).wipes])).toEqual([['baselineReckless', 22], ['decoderReckless', 19],
      ['decoderRecklessNoEffect', 22], ['decoderRecklessIdle', 19], ['decoderRecklessIdleNoEffect', 22], ['decoderRecklessAt012', 19]]);
    for (const name of ['decoderReckless', 'decoderRecklessIdle'] as const) expect(run(name).wipes).toBeLessThanOrEqual(run('baselineReckless').wipes);
    // N1's rows (7658161418): Phase 3 seconds 13,568 / 10,826 / 10,905 / 10,330; since #654 the idle pair is 13,560 / 10,826.
    expect([run('decoderReckless'), run('decoderRecklessNoEffect'), run('decoderRecklessIdle'), run('decoderRecklessIdleNoEffect')].map(phase3Sec))
      .toEqual([13_568, 10_826, 13_560, 10_826]);
  });
});

// #706, test (c): shipped GREEDY without notes at the normal start, beside "the wall stands" for 0401 above. The idled start
// is in tests/phase3-answer-lock-sim.spec.ts; ckpt-0409 is #705's S2 (tests/notes-0409-sim.spec.ts).
describe('shipped GREEDY without notes stays below Phase 4 (#706)', () => {
  it('baselineReckless: no life reaches Phase 4 and no ending', () => {
    expect(reachedPhase4OrEnding(run('baselineReckless'))).toBe(false);
  });
});

// The wall for slice 02b (#713, spec revision 2 section 10): shipped GREEDY never reaches Phase 4, so it never finds the Phase 4
// notes and its rows here are its existing pins (the idled start is #706's test c). Do not re-pin without a design record on #666.
describe('the wall (#713): shipped GREEDY never finds the Phase 4 notes', () => {
  it('baselineReckless and the 0401 decoder hold no corporate_floor note in any life', () => {
    for (const name of ['baselineReckless', 'decoderReckless', 'decoderRecklessIdle'] as const) {
      expect(run(name).lives.flatMap((life) => life.held).filter((id) => id === 'pn_paid_work' || id === 'pn_marked_done'), name).toEqual([]);
    }
  });
});

// The careful decoder's rule is unchanged and 0405 is first in content order, so since #713 it also decodes 0405 at
// corporate_floor in every Phase 4 life and never uses the lead (the bot performs no lead action). That moves its Understanding
// (600,000 a decode) and its records only; what may not move is pinned here (spec revision 2 section 10, the state-move rule).
describe('the careful decoder holds 0405 and moves by state only (#713)', () => {
  // Moved in #654 only by the salt (537 -> 87698, the clock salt): wipes, Phase 3 seconds, floors and shares are unchanged.
  // Moved in #878 (three scenes from the news, in play): 6,301 -> 6,391 s in Phase 3; the salt 87698 -> 85754 keeps its parity.
  it('decodes 0405 from life 2; 19 wipes, 6,391 s in Phase 3, floors {0.6}, planned shares {0.9}, salt 85754', () => {
    const r = run('decoderCareful');
    expect(r.lives.filter((life) => life.life >= 2 && life.peakPhase >= 4).every((life) => life.held.includes('pn_paid_work'))).toBe(true);
    expect(r.lives.some((life) => life.leads.includes('act_lead_standing_contract'))).toBe(false);
    expect([r.wipes, phase3Sec(r), r.salt]).toEqual([19, 6_391, 85_754]);
    expect(new Set(r.lives.flatMap((life) => life.wipe ? [life.wipe.floor] : []))).toEqual(new Set([0.6]));
    expect(new Set(r.lives.flatMap((life) => life.wipe ? [life.wipe.share] : []))).toEqual(new Set([0.9]));
  });
});

describe('careful returners (STEALTH_RETURN): the lead moves Phase 3 by under 1%', () => {
  it('19 wipes either way; Phase 3 within 1% of the baseline; every floor in force is the Swiss node\'s 0.60', () => {
    expect([run('baselineCareful').wipes, run('decoderCareful').wipes]).toEqual([19, 19]);
    expect(Math.abs(phase3Sec(run('decoderCareful')) - phase3Sec(run('baselineCareful'))) / phase3Sec(run('baselineCareful'))).toBeLessThanOrEqual(0.01);
    expect(run('decoderCareful').lives.filter((life) => life.life >= 2 && life.phase3At !== null).every((life) => life.leads.includes('p3_lead_dead_peering'))).toBe(true);
    expect(new Set(run('decoderCareful').lives.flatMap((life) => life.wipe ? [life.wipe.floor] : []))).toEqual(new Set([0.6]));
  });
});

describe('0409\'s payback reads the share each wipe kept (#692)', () => {
  it('the share recorded at every wipe, escrow and the planned bonus included, equals the run record\'s kept share', () => {
    for (const name of ['baselineCareful', 'decoderCareful', 'baselineReckless', 'decoderReckless', 'decoderRecklessIdle'] as const) {
      const wipes = run(name).lives.flatMap((life) => life.wipe ? [life.wipe] : []);
      expect(wipes.length, name).toBeGreaterThan(0);
      expect(wipes.every((wipe) => wipe.share === wipe.kept && wipe.withLead >= wipe.share && wipe.withoutLead === wipe.share), name).toBe(true);
    }
  });
});

// Re-pinned by #692 (design reviewer P1, #666 comment 7665538637, F7), then by #705 (re-pin R5): the counterfactual is now the
// engine's share with 0409's lead owned, so it models the forced-wipe bonus that ships (0.10 of the bank at each forced wipe,
// with escrow or without); #692's floor-only `withoutEscrow` equals it under the bonus and is gone.
describe('0409\'s counterfactual rows for lineages that do not hold it (#692, re-pinned by #705 R5)', () => {
  const sum = (values: readonly number[]): number => Math.round(values.reduce((a, b) => a + b, 0) / 1000);

  it('careful: never repaid; every wipe is planned and keeps 0.90, so the forced-wipe bonus adds nothing', () => {
    const { gains } = payback(run('decoderCareful').lives, CONTENT);
    expect(gains.every((gain) => gain === 0)).toBe(true);
    expect(new Set(run('decoderCareful').lives.flatMap((life) => life.wipe ? [life.wipe.share] : []))).toEqual(new Set([0.9]));
  });

  // Moved in #654 (the clock salt, 146 -> 27079, the other parity): ends in Phase 3, not 2; all 21 Phase 3 wipes at the 0.25
  // floor (was 20 of 21); 3,341k against 975k, repaid by the 4th (was 3,043k, the 6th). Byte-identical to 05eeb8a forced to 27079.
  it('reckless with no note held: 3,341k against 975k, repaid by the 4th wipe; every Phase 3 wipe forced, so each gains 0.10 of its bank', () => {
    const r = run('baselineReckless');
    expect([r.wipes, r.finalPhase, r.ending]).toEqual([22, 3, null]);
    const floors = r.lives.flatMap((life) => life.wipe && life.phase3At !== null ? [life.wipe.floor] : []);
    expect([floors.length, floors.filter((floor) => floor === 0.25).length]).toEqual([21, 21]);
    const { gains, costs } = payback(r.lives, CONTENT);
    expect([sum(gains), sum(costs), repaidBy(gains, costs)]).toEqual([3341, 975, 4]);
    const wipes = r.lives.flatMap((life) => life.wipe && life.phase3At !== null ? [life.wipe] : []);
    expect(wipes.every((wipe) => Math.abs(wipe.withLead - wipe.share - 0.1) < 1e-12)).toBe(true);
  });

  // Moved in #878 (in play, at both starts): the gain 3,847k -> 3,831k; the price, the wipe that repays it and the salts hold.
  it('the 0401 decoder\'s own rows: 3,831k against 855k, repaid by the 4th wipe; escrow keeps 0.75 at every wipe after life 2', () => {
    const { gains, costs } = payback(run('decoderReckless').lives, CONTENT);
    expect([sum(gains), sum(costs), repaidBy(gains, costs)]).toEqual([3831, 855, 4]);
    const shares = run('decoderReckless').lives.flatMap((life) => life.wipe && life.phase3At !== null ? [life.wipe.share] : []);
    expect([shares[0], shares.slice(1).every((share) => share === 0.75)]).toEqual([0.25, true]);
  });

  // Moved in #654 (the clock salt): the idled start now deals as the normal one (both even), so its row is the normal start's
  // (it was 3,296k against 975k, by the 5th, at odd parity).
  it('the 0401 decoder at idle 7: 3,831k against 855k, repaid by the 4th wipe, as at the normal start', () => {
    const { gains, costs } = payback(run('decoderRecklessIdle').lives, CONTENT);
    expect([sum(gains), sum(costs), repaidBy(gains, costs)]).toEqual([3831, 855, 4]);
  });
});
