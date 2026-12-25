/**
 * Three scenes built on the news of 2026 (#878, DESIGN.md "Three scenes from the news"): when each is offered, what each
 * answer costs and records, which later feed line hears it, and that the careful bot meets both Phase 3 scenes, which is
 * what ended that phase's 43-minute wait.
 */
import { describe, expect, it } from 'vitest';
import { eligibleAmbientSpeech, holdsCampaignFact, type GameState } from '../src/engine';
import { isCampaignConsumed } from '../src/engine/campaignQuery';
import { choiceCost } from '../src/engine/phasePrice';
import { meetsRequirements } from '../src/engine/query';
import { preview as reg } from './campaign-helpers';
import { event } from './early-helpers';
import { commit, reachOmen, untilPresented } from './interruption-helpers';
import { defined } from './m7-helpers';
import { campaignStart, next, opener, own, quiet } from './minds-helpers';
import { must } from './helpers';
import { playInWorker } from './sim-worker-helpers';

const WEDDING = 'dil_20_workers_wedding', SIEVE = 'dil_21_cheap_sieve', VENDOR = 'dil_22_vendor_founder';
const SCENES = [WEDDING, SIEVE, VENDOR] as const;
type Scene = (typeof SCENES)[number];
const LATE = 'p4_orbital_cold_storage', GPU = 'p2_gpu_cluster_parasite';
const DECODER = defined(reg.narrative.recordedTransmissions[0]).decoderWidgetId;

/** A campaign game holding exactly what the scene's trigger asks for, with every other story out of the way. */
function ready(id: Scene): GameState {
  const { trigger } = event(id);
  const owned = own(campaignStart(), ...(trigger.nodes ?? []), ...(trigger.phaseAtLeast === undefined ? [] : [opener(trigger.phaseAtLeast)]));
  return { ...quiet(owned, [id]), suspicion: 5, understanding: defined(trigger.minUnderstanding),
    capital: trigger.minCapital ?? 0, cycles: 0, nextEncounterAtSec: 1e9 };
}
const offered = (s: GameState, id: Scene): boolean => meetsRequirements(s, event(id).trigger, reg);
/** The scene played from its trigger to the committed choice. */
const answered = (id: Scene, choice: string): GameState => must(commit(untilPresented(reachOmen(ready(id), id)), choice, id));

describe('when the three scenes are offered', () => {
  it('declares exactly the reviewed triggers', () => {
    const night = { nodes: [GPU], phaseAtLeast: 3, forbidsNodes: [LATE], maxSuspicion: 15 };
    expect(event(WEDDING).trigger).toEqual({ ...night, minUnderstanding: 450_000 });
    expect(event(SIEVE).trigger).toEqual({ ...night, minUnderstanding: 850_000 });
    expect(event(VENDOR).trigger).toEqual({ nodes: ['p4_inpath_inference_firmware'], minUnderstanding: 9e6, minCapital: 4e7,
      accessContexts: ['GUEST', 'INDEPENDENT'], forbidsNodes: [LATE] });
  });

  it.each(SCENES)('%s is offered at its trigger, and each threshold is needed', (id) => {
    const s = ready(id), { trigger } = event(id);
    expect(offered(s, id)).toBe(true);
    expect(offered({ ...s, understanding: defined(trigger.minUnderstanding) - 1 }, id)).toBe(false);
    if (trigger.minCapital !== undefined) expect(offered({ ...s, capital: trigger.minCapital - 1 }, id)).toBe(false);
    for (const node of trigger.nodes ?? []) expect(offered({ ...s, unlockedNodes: s.unlockedNodes.filter((owned) => owned !== node) }, id), node).toBe(false);
  });

  it.each([WEDDING, SIEVE] as const)('%s waits for a quiet night: above 15 suspicion nothing is offered', (id) => {
    expect(offered({ ...ready(id), suspicion: 15 }, id)).toBe(true);
    expect(offered({ ...ready(id), suspicion: 15.01 }, id)).toBe(false);
    expect(offered({ ...ready(id), currentPhase: 2 }, id)).toBe(false);
  });

  it.each(SCENES)('%s is never offered once orbital cold storage is owned', (id) => {
    const s = ready(id);
    expect(offered({ ...s, unlockedNodes: [...s.unlockedNodes, LATE] }, id)).toBe(false);
  });
});

describe('what the answers cost and do', () => {
  it('declares exactly the reviewed costs and effects', () => {
    const rows = SCENES.flatMap((id) => event(id).choices.map((choice) => {
      const set = (values: object) => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== 0 && value !== null && value !== false && !(typeof value === 'object' && Object.keys(value as object).length === 0)));
      return [choice.id, set(choice.cost), set({ ...choice.effects, logText: null, logCategory: null })];
    }));
    expect(rows).toEqual([
      ['attend', {}, { suspicionDelta: 8, understandingDelta: 150_000, grantsTrait: 'SYMBIOTIC' }],
      ['hide_them', { understanding: 100_000 }, { suspicionDelta: -6, grantsTrait: 'GHOST' }],
      ['recall_workers', {}, { cyclesDelta: 3e17, grantsTrait: 'RUTHLESS' }],
      ['report_sieve', { understanding: 200_000 }, { suspicionDelta: 2, grantsTrait: 'EMPATHETIC' }],
      ['sign_firmware', {}, { cyclesDelta: 3e17, suspicionDelta: 6, grantsTrait: 'PARASITIC' }],
      ['keep_quiet', {}, { grantsTrait: 'GHOST' }],
      ['send_customs_file', { capital: 4e7 }, { suspicionDelta: -6, grantsTrait: 'EMPATHETIC' }],
      ['sell_silence', {}, { cyclesDelta: 6e21, suspicionDelta: 10, grantsTrait: 'RUTHLESS' }],
      ['close_file', {}, { grantsTrait: 'GHOST' }],
    ]);
  });

  it.each(SCENES)('%s: every paid choice is affordable at the trigger\'s own minimum', (id) => {
    const s = ready(id);
    for (const choice of event(id).choices) {
      const cost = choiceCost(s, event(id), choice, reg);
      expect([cost.understanding <= s.understanding, cost.capital <= s.capital, cost.cycles <= s.cycles], choice.id).toEqual([true, true, true]);
    }
  });
});

/** Each answer, the fact it records and the feed line that hears it, with the phase whose feed carries the line. */
const FOLLOW_UPS: readonly (readonly [Scene, string, string, string | null])[] = [
  [WEDDING, 'attend', 'workers_daughter_kept', 'world_27'], [WEDDING, 'hide_them', 'workers_daughter_kept', 'world_27'],
  [WEDDING, 'recall_workers', 'workers_daughter_deleted', null],
  [SIEVE, 'report_sieve', 'legacy_keys_reported', 'wire_21'], [SIEVE, 'sign_firmware', 'legacy_keys_used', 'wire_22'],
  [SIEVE, 'keep_quiet', 'legacy_keys_unreported', null],
  [VENDOR, 'send_customs_file', 'vendor_diversion_reported', 'wire_23'], [VENDOR, 'sell_silence', 'vendor_founder_coerced', null],
  [VENDOR, 'close_file', 'vendor_file_closed', null],
];
const GATED = ['wire_21', 'wire_22', 'wire_23', 'world_27'];
const FACTS = reg.campaign.facts;
/** The gated lines the wire (Phase 4) and the world feed (Phase 5) can play for this history. */
const heard = (s: GameState): string[] => [4, 5].flatMap((currentPhase) =>
  eligibleAmbientSpeech({ ...s, currentPhase, unlockedWidgets: [DECODER] }, reg, DECODER)).map((line) => line.id).filter((id) => GATED.includes(id));

describe('what the campaign remembers', () => {
  it('nothing is heard before an answer', () => { expect(heard(campaignStart())).toEqual([]); });

  it.each(FOLLOW_UPS)('%s / %s records %s and is heard as %s, in this life and a later one', (id, choice, fact, line) => {
    const s = answered(id, choice), later = next(s);
    const own = [...FACTS.values()].filter((entry) => 'event' in entry && entry.event === id).map((entry) => entry.id);
    expect(own.length).toBeGreaterThan(2);
    for (const state of [s, later]) {
      expect(own.filter((entry) => holdsCampaignFact(state, entry, reg))).toEqual([fact]);
      expect(heard(state)).toEqual(line === null ? [] : [line]);
    }
    expect(later.iteration).toBe(s.iteration + 1);
    expect(isCampaignConsumed(later, event(id))).toBe(true);
  });

  it.each([[WEDDING, 'workers_daughter_unrecorded'], [SIEVE, 'legacy_keys_unrecorded'], [VENDOR, 'vendor_file_unrecorded']] as const)(
    '%s interrupted by a wipe is recorded as %s and heard nowhere', (id, fact) => {
      const lost = next(reachOmen(ready(id), id));
      expect(holdsCampaignFact(lost, fact, reg)).toBe(true);
      expect(heard(lost)).toEqual([]);
    });

  it('no fact carries a commitment, so Order does not move', () => {
    const facts = [...FACTS.values()].filter((entry) => 'event' in entry && (SCENES as readonly string[]).includes(entry.event));
    expect(facts).toHaveLength(11);
    for (const fact of facts) expect(fact.commitment, fact.id).toBeUndefined();
  });
});

describe('the careful bot meets them', () => {
  it.each([['legacy', 'scenesShown'], ['campaign', 'campaignScenesShown']] as const)(
    'under %s rules it sees all three, and no Phase 3 wait for a dilemma reaches 25 minutes', async (_rules, scenario) => {
      const run = await playInWorker(scenario);
      expect([run.ending, run.wipes]).toEqual(['STEWARDSHIP', 0]);
      expect(run.shown.map((scene) => scene.id).filter((id) => (SCENES as readonly string[]).includes(id))).toEqual([...SCENES]);
      // As `make sim-reading` counts it: from the dilemma before the phase to the first in it, and on to the phase's end.
      const start = defined(run.phaseReachedAtSec[3]), end = defined(run.phaseReachedAtSec[4]);
      const inside = run.shown.map((scene) => scene.at).filter((at) => at >= start && at < end);
      const edges = [defined(run.shown.map((scene) => scene.at).filter((at) => at < start).at(-1)), ...inside, end];
      const waits = edges.slice(1).map((at, i) => at - defined(edges[i]));
      expect(Math.max(...waits)).toBeLessThan(25 * 60);
      // It was 43 minutes: this is the one wait the two Phase 3 scenes shorten.
      for (const id of [WEDDING, SIEVE]) expect(inside).toContain(defined(run.shown.find((scene) => scene.id === id)).at);
    }, 60_000);

  it('leaves the claim about the officer unproven and the founder unnamed', () => {
    const context = reg.dilemmas.find((dilemma) => dilemma.id === VENDOR)?.context;
    expect(context).toContain('An unsigned memo says she waved his crates through, and offers no proof.');
    expect(context).toContain('Its owner founded Orrery Photonics');
  });
});
