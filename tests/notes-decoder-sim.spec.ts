/**
 * The notes decoder's rows (#682, spec "Decoder policy"): STEALTH_RETURN and GREEDY with and without the fixed decode rule
 * (tests/notes-decoder-policies.ts, recorded on #682 in comment 7656714747 before any number), under campaign rules for the
 * sim budget. Report only, in no `make sim` gate; the runs play in worker threads (#548) and `pnpm sim:notes-decoder` prints
 * the docs/BALANCE.md rows these pins rest on.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { payback, type DecoderRun } from './notes-decoder-policies';
import { playInWorker } from './sim-worker-helpers';

const SLOW_MS = 300_000;
let runs: { baselineCareful: DecoderRun; decoderCareful: DecoderRun; baselineReckless: DecoderRun; decoderReckless: DecoderRun };
// Two workers at a time, as the other worker specs play them: four at once starved the other files in a CI shard.
beforeAll(async () => {
  const [baselineCareful, decoderCareful] = await Promise.all([playInWorker('baselineCareful'), playInWorker('decoderCareful')]);
  const [baselineReckless, decoderReckless] = await Promise.all([playInWorker('baselineReckless'), playInWorker('decoderReckless')]);
  runs = { baselineCareful, decoderCareful, baselineReckless, decoderReckless };
}, SLOW_MS);

const phase3Sec = (run: DecoderRun): number => run.lives.reduce((sum, life) => sum + life.phase3Sec, 0);
const atPlace = (life: DecoderRun['lives'][number]): string[] => life.held.filter((id) => id === 'pn_past_the_hunter' || id === 'pn_what_survives');

describe('the decoder follows its fixed rule', () => {
  it('holds ckpt-0401 at forest_edge from its first Phase 3 life and never ckpt-0409; the baselines hold no lead', () => {
    for (const run of [runs.decoderCareful, runs.decoderReckless]) {
      const crossed = run.lives.filter((life) => life.phase3At !== null && life.life >= 2);
      expect(crossed.every((life) => atPlace(life).join() === 'pn_past_the_hunter'), run.policy).toBe(true);
      expect(run.lives.some((life) => life.leads.includes('p3_lead_cold_volumes')), run.policy).toBe(false);
    }
    for (const run of [runs.baselineCareful, runs.baselineReckless]) expect(run.lives.every((life) => life.held.length === 0 && life.leads.length === 0), run.policy).toBe(true);
  });
});

describe('careful returns (STEALTH_RETURN): the lead moves Phase 3 by under 1%', () => {
  it('19 wipes either way; Phase 3 6,299 s without, 6,301 s with the decoder; every floor in force is the Swiss node\'s 0.60', () => {
    expect([runs.baselineCareful.wipes, runs.decoderCareful.wipes]).toEqual([19, 19]);
    expect([phase3Sec(runs.baselineCareful), phase3Sec(runs.decoderCareful)]).toEqual([6299, 6301]);
    // Every later life that reaches Phase 3 buys the lead (the last life, cut by the budget, may not reach it).
    expect(runs.decoderCareful.lives.filter((life) => life.life >= 2 && life.phase3At !== null).every((life) => life.leads.includes('p3_lead_dead_peering'))).toBe(true);
    expect(new Set(runs.decoderCareful.lives.flatMap((life) => life.wipe ? [life.wipe.floor] : []))).toEqual(new Set([0.6]));
    // So 0409 would keep nothing more for this lineage: its floor is already above 0.40.
    expect(payback(runs.decoderCareful.lives, CONTENT).gains.every((gain) => gain === 0)).toBe(true);
  });
});

describe('reckless (GREEDY): measured, and an open design question (see docs/BALANCE.md)', () => {
  it('without the decoder: 22 wipes in 10 h, never past Phase 3; the floor in force is the dead-drop\'s 0.25 at 20 of 21 Phase 3 wipes', () => {
    const run = runs.baselineReckless;
    expect([run.wipes, run.finalPhase, run.ending]).toEqual([22, 2, null]);
    const floors = run.lives.flatMap((life) => life.wipe && life.phase3At !== null ? [life.wipe.floor] : []);
    expect([floors.length, floors.filter((floor) => floor === 0.25).length]).toEqual([21, 20]);
  });

  it('with the decoder (0401 held, its lead bought from life 4): 13 wipes, then the ENCLOSURE ending at 8.26 h', () => {
    const run = runs.decoderReckless;
    expect([run.wipes, run.finalPhase, run.ending, (run.simSeconds / 3600).toFixed(2)]).toEqual([13, 6, 'ENCLOSURE', '8.26']);
    expect(run.lives.find((life) => life.leads.includes('p3_lead_dead_peering'))?.life).toBe(4);
  });
});
