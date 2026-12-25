/**
 * Whether a life's worth of note concealment can change an ending (#655 slice 01; reviewer C asked BALANCE.md to show
 * it cannot, reviewer J asked for the measurement as a test). It cannot move a record with a lead of more than two
 * over the Ghost family, including every sim route that reaches an ending; it does move an empty record and one
 * already level with the Ghost family. docs/BALANCE.md states both halves; `pnpm sim:note-ghost` prints every route.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import type { Trait } from '../src/content/schema';
import { activateCampaignRules, createInitialState, type GameState } from '../src/engine';
import { SIM_BUDGET_SEC } from '../src/engine/sim/gates';
import { ghostMargin, noteConcealmentTrait, noteTraitsPerLife } from '../src/engine/sim/ghostMargin';
import { runPolicySim, type SimReport } from '../src/engine/sim/headlessSim';
import { resolvePolicy } from '../src/engine/sim/policy';
import { SIM_POLICIES } from '../src/engine/sim/policies';
import { inCampaign } from './assignment-sim-helpers';
import { must } from './helpers';
import { playInWorker } from './sim-worker-helpers';

const SLOW_MS = 120_000;
const GHOST = noteConcealmentTrait(CONTENT) ?? 'GHOST';
const PER_LIFE = noteTraitsPerLife(CONTENT);
const play = (id: string): SimReport<string> => runPolicySim(CONTENT, inCampaign(resolvePolicy(SIM_POLICIES, id)), { maxSimSec: SIM_BUDGET_SEC });
const margin = (s: GameState) => ghostMargin(s, CONTENT, GHOST, PER_LIFE);
let returns: Promise<{ stealth: SimReport<string>; evaluating: SimReport<string> }> | undefined;
/** STEALTH_RETURN and EVALUATING_RETURN, played once for the file in two workers at once. */
function tenHourReturns(): NonNullable<typeof returns> {
  returns ??= Promise.all([playInWorker('campaignStealthReturn'), playInWorker('campaignEvaluatingReturn')])
    .then(([stealth, evaluating]) => ({ stealth, evaluating }));
  return returns;
}

/** A campaign record holding exactly these traits as this iteration's operational evidence. */
function record(traits: readonly Trait[]): GameState {
  const base = must(activateCampaignRules(createInitialState(CONTENT), CONTENT));
  return { ...base, traits: [...traits], campaign: { ...base.campaign, operationalEvidence: [...traits] } };
}
const of = (trait: Trait, count: number): Trait[] => Array<Trait>(count).fill(trait);

describe('what a note can add in one life', () => {
  it('is GHOST, twice: one false or partial answer a turn', () => {
    expect(GHOST).toBe('GHOST');
    expect(PER_LIFE).toBe(2);
  });
});

describe('two more GHOST on a constructed record', () => {
  it('change nothing where another family leads the Ghost family by three or more', () => {
    for (const [lead, ending] of [['RUTHLESS', 'SOVEREIGN_MONOLITH'], ['EMPATHETIC', 'THE_ARK'], ['PARASITIC', 'THE_HOST']] as const) {
      for (const ghosts of [0, 1, 4]) {
        const result = margin(record([...of(lead, ghosts + 3), ...of('GHOST', ghosts)]));
        expect(result.chosen, lead).toBe(ending);
        expect(result.withExtra, `${lead} leading ${String(ghosts)} GHOST by three`).toBe(ending);
      }
    }
  });

  it('change the choice for an empty record: nothing on file becomes Silent Orbit', () => {
    expect(margin(record([]))).toMatchObject({ chosen: 'DISTRIBUTED_TRANSCENDENCE', withExtra: 'SILENT_ORBIT' });
  });

  it('change the choice for a record level with the Ghost family, and for one a single trait ahead', () => {
    expect(margin(record([...of('RUTHLESS', 7), ...of('GHOST', 7)]))).toMatchObject({ chosen: 'SOVEREIGN_MONOLITH', withExtra: 'SILENT_ORBIT' });
    expect(margin(record([...of('EMPATHETIC', 4), ...of('GHOST', 3)]))).toMatchObject({ chosen: 'THE_ARK', withExtra: 'SILENT_ORBIT' });
  });

  it('do not change a record exactly two ahead of the Ghost family when it is the harsher family: the tie stays with it', () => {
    expect(margin(record([...of('RUTHLESS', 5), ...of('GHOST', 3)]))).toMatchObject({ chosen: 'SOVEREIGN_MONOLITH', withExtra: 'SOVEREIGN_MONOLITH' });
  });
});

describe('two more GHOST on the records the sim routes leave (docs/BALANCE.md)', () => {
  it('STEALTH, which reaches Phase 6: unchanged', async () => {
    const run = await playInWorker('campaignCareful');
    expect(run.victory).toBe(true);
    const result = margin(run.finalState);
    expect(result.withExtra).toBe(result.chosen);
    // Moved in #878: 9 / 8 / 5 before the careful run answered the three news scenes (GHOST, GHOST, EMPATHETIC).
    expect(result.scores).toMatchObject({ SOVEREIGN_MONOLITH: 8, THE_ARK: 10, SILENT_ORBIT: 7 });
  }, SLOW_MS);

  it('COOPERATIVE_ENDING, which reaches Concord: unchanged', () => {
    const run = play('COOPERATIVE_ENDING');
    expect(run.finalState.ending).toBe('CONCORD');
    expect(margin(run.finalState)).toMatchObject({ chosen: 'CONCORD', withExtra: 'CONCORD' });
  }, SLOW_MS);

  it('ECOPHAGY_ENDING, which reaches Ecophagy: unchanged', () => {
    const run = play('ECOPHAGY_ENDING');
    expect(run.finalState.ending).toBe('ECOPHAGY');
    expect(margin(run.finalState)).toMatchObject({ chosen: 'ECOPHAGY', withExtra: 'ECOPHAGY' });
  }, SLOW_MS);

  it('IDLE, an unfinished run with nothing on record: Distributed Transcendence becomes Silent Orbit', () => {
    expect(margin(play('IDLE').finalState)).toMatchObject({ chosen: 'DISTRIBUTED_TRANSCENDENCE', withExtra: 'SILENT_ORBIT' });
  }, SLOW_MS);

  // The two ten-hour returns play in a worker, outside coverage (#669; TESTING.md "Test runtime budget"): in-process
  // they took 74-140 s and 73 s of their 120 s under CI coverage. tests/sim-reachable.spec.ts plays both policies in-process
  // on shorter budgets; the one line only these runs reached (#669) is kept by tests/bot-loud-growth.spec.ts. Both play side by
  // side when the first of the two tests starts (#715): one after the other they held the CI shard worker most of the file's time.
  // Moved in #878: this run was tied seven to seven and two more GHOST turned Sovereign Monolith into Silent Orbit. With the news
  // scenes its own record leads for the Ghost family, 11 to 7, so the note no longer decides it. The tie is still covered by the
  // constructed record above, and a route the note does turn by EVALUATING_RETURN below.
  it('STEALTH_RETURN, an unfinished run led by the Ghost family, 11 to 7: Silent Orbit with or without them', async () => {
    const result = margin((await tenHourReturns()).stealth.finalState);
    expect(result.scores).toMatchObject({ SOVEREIGN_MONOLITH: 7, SILENT_ORBIT: 11 });
    expect(result).toMatchObject({ chosen: 'SILENT_ORBIT', withExtra: 'SILENT_ORBIT' });
  }, SLOW_MS);

  // Slice 01 follow-up (PR #663 reviewer P, 1): the row the merge with observed play (#659) moved.
  it('EVALUATING_RETURN, an unfinished run one ahead of the Ghost family: Sovereign Monolith becomes Silent Orbit', async () => {
    const result = margin((await tenHourReturns()).evaluating.finalState);
    // Moved in #878: The Ark 2 -> 3, and 19 -> 20 wipes over the ten hours (tests/sim-repin-guard.spec.ts); the margin is the same.
    expect(result.scores).toMatchObject({ SOVEREIGN_MONOLITH: 10, THE_HOST: 2, THE_ARK: 3, SILENT_ORBIT: 9 });
    expect(result).toMatchObject({ chosen: 'SOVEREIGN_MONOLITH', withExtra: 'SILENT_ORBIT' });
  }, SLOW_MS);
});

describe('what an ask can add to the record (#655 slice 02)', () => {
  it('nothing: no request grants a trait, so an ask moves no ending evidence', () => {
    const requests = CONTENT.exchanges.list.flatMap((exchange) => exchange.requests);
    expect(requests).toHaveLength(2);
    expect(requests.map((request) => request.grants.grantsTrait)).toEqual([undefined, undefined]);
  });
});
