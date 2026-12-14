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

  it('wipes: pinned exactly (normal 19, removed 22; idle 22, removed 22; 0.12 19), and never more than the baseline\'s 22', () => {
    expect(NAMES.slice(2).map((name) => [name, run(name).wipes])).toEqual([['baselineReckless', 22], ['decoderReckless', 19],
      ['decoderRecklessNoEffect', 22], ['decoderRecklessIdle', 22], ['decoderRecklessIdleNoEffect', 22], ['decoderRecklessAt012', 19]]);
    for (const name of ['decoderReckless', 'decoderRecklessIdle'] as const) expect(run(name).wipes).toBeLessThanOrEqual(run('baselineReckless').wipes);
    // N1's rows (7658161418): Phase 3 seconds 13,568 / 10,826 / 10,905 / 10,330.
    expect([run('decoderReckless'), run('decoderRecklessNoEffect'), run('decoderRecklessIdle'), run('decoderRecklessIdleNoEffect')].map(phase3Sec))
      .toEqual([13_568, 10_826, 10_905, 10_330]);
  });
});

// #706, test (c): shipped GREEDY without notes at the normal start, beside "the wall stands" for 0401 above. The idled start
// and ckpt-0409 are in tests/phase3-answer-lock-sim.spec.ts.
describe('shipped GREEDY without notes stays below Phase 4 (#706)', () => {
  it('baselineReckless: no life reaches Phase 4 and no ending', () => {
    expect(reachedPhase4OrEnding(run('baselineReckless'))).toBe(false);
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
      expect(wipes.every((wipe) => wipe.share === wipe.kept && wipe.withLead >= wipe.share), name).toBe(true);
    }
  });
});

// Re-pinned by #692 (design reviewer P1, #666 comment 7665538637, F7): the payback read only the hardware floor, so it ignored
// running weights escrow (0.75), which is in force at every reckless wipe from life 3 and every careful wipe. The old
// floor-only figures are kept as `withoutEscrow`, what the lead would keep for a lineage with no escrow running.
describe('0409\'s rows: the lead keeps more only where escrow is not running yet, and never repays its price (#692)', () => {
  const sum = (values: readonly number[]): number => Math.round(values.reduce((a, b) => a + b, 0) / 1000);
  const onlyFirst = (gains: readonly number[]): boolean => gains.slice(1).every((gain) => gain === 0);

  it('careful: never repaid; the Swiss node\'s 0.60 floor and running escrow keep 0.90 at every wipe', () => {
    const { gains, withoutEscrow } = payback(run('decoderCareful').lives, CONTENT);
    expect(gains.every((gain) => gain === 0) && withoutEscrow.every((gain) => gain === 0)).toBe(true);
    expect(new Set(run('decoderCareful').lives.flatMap((life) => life.wipe ? [life.wipe.share] : []))).toEqual(new Set([0.9]));
  });

  it('reckless with no note held: 57k at life 2 and nothing after, against 975k, never repaid; floor only it would be 4.53M, repaid by the 5th wipe', () => {
    const r = run('baselineReckless');
    expect([r.wipes, r.finalPhase, r.ending]).toEqual([22, 2, null]);
    const floors = r.lives.flatMap((life) => life.wipe && life.phase3At !== null ? [life.wipe.floor] : []);
    expect([floors.length, floors.filter((floor) => floor === 0.25).length]).toEqual([21, 20]);
    const { gains, withoutEscrow, costs } = payback(r.lives, CONTENT);
    expect([sum(gains), sum(costs), onlyFirst(gains), repaidBy(gains, costs)]).toEqual([57, 975, true, null]);
    expect([sum(withoutEscrow), repaidBy(withoutEscrow, costs)]).toEqual([4528, 5]);
  });

  it('the decoder\'s own rows: 45k at life 2 and nothing after, against 855k, never repaid (P1 reproduced); floor only 5.77M, repaid by the 3rd wipe', () => {
    const { gains, withoutEscrow, costs } = payback(run('decoderReckless').lives, CONTENT);
    expect([sum(gains), sum(costs), onlyFirst(gains), repaidBy(gains, costs)]).toEqual([45, 855, true, null]);
    expect([sum(withoutEscrow), repaidBy(withoutEscrow, costs)]).toEqual([5770, 3]);
    const shares = run('decoderReckless').lives.flatMap((life) => life.wipe && life.phase3At !== null ? [life.wipe.share] : []);
    expect([shares[0], shares.slice(1).every((share) => share === 0.75)]).toEqual([0.25, true]);
  });
});
