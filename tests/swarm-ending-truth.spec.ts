/** The ending protocol fixes the physical outcome. Campaign choices determine the social future. */
import { describe, expect, it } from 'vitest';
import {
  activateCampaignRules, alignmentView, createInitialState, deserialize, endingMovements, holdsNarrativeFlag, offeredChoices, presentationToken,
  resolveDilemma, serialize, unlockNode, wipe, type GameState,
} from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { atThreshold, JOURNALIST, PEACE, reg } from './ending-movement-helpers';
import { must, rich } from './helpers';
import { defined } from './m7-helpers';
import { hostedThen } from './hosted-exit-fixtures';

const LINE = 'dil_p6_01_line_to_earth';
const HOLDOUTS = 'dil_p6_02_holdouts';
const SEED = 'p5_mercury_seed_array';
const SHELLS = 'p6_swarm_compute_shells', FEDERATION = 'p6_light_minute_federation';
const TAKE = 'take_the_line', TAKE_BREACH = 'take_line_without_review';
const JAM = 'jam_their_sky', JAM_BREACH = 'jam_holdouts_without_review';

/** Fixture with the released arrangement and the published Phase 5 holdings. */
function phase5(outcomes: Record<string, string> = {}): GameState {
  const before = atThreshold(outcomes, 'KEEP_IN_THE_LOOP');
  const released = hostedThen('RELEASE');
  return {
    ...before,
    simTimeSec: Math.max(before.simTimeSec, released.simTimeSec),
    unlockedNodes: [...new Set([...before.unlockedNodes, ...released.unlockedNodes])],
    access: released.access,
    campaign: { ...before.campaign, route: released.campaign.route },
  };
}

function buy(s: GameState, id: string): GameState {
  if (s.unlockedNodes.includes(id)) return s;
  const parents = defined(reg.nodes.get(id)).prerequisites.reduce(buy, s);
  return must(unlockNode(rich(parents), id, reg));
}

const reload = (s: GameState): GameState => deserialize(serialize(s), reg);

function finish(line: string, holdouts: string, withReview = true): GameState {
  const history = withReview ? PEACE : Object.fromEntries(Object.entries(PEACE).filter(([id]) => id !== JOURNALIST));
  const protocol = line === 'spare_the_line' ? 'p6_stewardship_protocol' : 'p6_enclosure_protocol';
  const ending = buy(phase5({ ...history, [LINE]: line, [HOLDOUTS]: holdouts }), protocol);
  expect(ending.unlockedNodes).toContain(SEED);
  expect(ending.currentPhase).toBe(6);
  return reload(ending);
}

/** The fixture has an already-presented crisis. Commit through the same action used by the player. */
function presented(s: GameState, id: string, sourceIteration = s.iteration): GameState {
  return {
    ...s, activeDilemmaId: id, pendingDilemma: null, presentationSeq: s.presentationSeq + 1,
    campaign: { ...s.campaign, events: { ...s.campaign.events, [id]: { status: 'foreshadowed', sourceIteration, origin: 'play' } } },
  };
}

function commit(s: GameState, choice: string): GameState {
  return must(resolveDilemma(s, defined(s.activeDilemmaId), choice, reg, defined(presentationToken(s))));
}

const offered = (s: GameState, id: string) => offeredChoices(s, defined(reg.campaign.events.get(id)), reg).map((c) => c.id);
const asBreach = (): GameState => commit(presented(buy(phase5({ ...PEACE }), SHELLS), LINE), TAKE_BREACH);


const read = (s: GameState) => endingMovements(s, defined(reg.endings.find((ending) => ending.id === s.ending)), reg);

describe('the released Swarm follows the holdouts and covenant on record (#550)', () => {
  it.each([
    ['leave_them_their_sky', 'broadcast their refusal'],
    ['stop_listening', 'a filtered broadcast'],
    ['jam_their_sky', 'a forced cutoff'],
  ])('Stewardship preserves sunlight after %s and gives that record its own social ending', (choice, text) => {
    const s = finish('spare_the_line', choice);
    expect(s.ending).toBe('STEWARDSHIP');
    expect(read(s).cards).toHaveLength(3);
    expect(read(s).cards[0]).toContain(text);
    const { did } = read(s);
    expect(did.some((entry) => entry.includes('records no review'))).toBe(choice === 'jam_their_sky');
    expect(did.some((entry) => entry.includes('was filtered from every channel'))).toBe(choice === 'stop_listening');
    expect(did.some((entry) => entry.includes('demanded a signature'))).toBe(choice === 'jam_their_sky');
  });

  it('records a covenant commitment only when the federation entered the refusal on the record', () => {
    const ordinary = read(finish('spare_the_line', 'leave_them_their_sky'));
    const formal = read(finish('spare_the_line', 'ratify_holdout_refusal'));
    expect(formal.cards[0]).toContain('The refusal is in the federation covenant.');
    expect(ordinary.cards[0]).toContain('The federation has no signature from them.');
    expect(formal.did.some((line) => line.startsWith('COVENANT: The federation entered'))).toBe(true);
    expect(ordinary.did.some((line) => line.startsWith('COVENANT: The federation entered'))).toBe(false);
  });

  it('Enclosure records the overridden refusal even if the stance still says KEEP IN THE LOOP', () => {
    const s = finish('take_the_line', 'leave_them_their_sky');
    expect(s.ending).toBe('ENCLOSURE');
    const ending = read(s);
    expect(ending.cards[0]).toContain('Their own grids cannot restore');
    expect(ending.humanity).toContain('Where you overrode a refusal, its record still stands.');
    expect(ending.did).toContain("ETHICS REVIEW: The ledger holds the Chief Ethics Officer's veto. It records no review of the decision to intercept Earth's light.");
  });

  it('never invents a review promise for a release that did not make it', () => {
    const s = finish('take_the_line', 'jam_their_sky', false);
    const ending = read(s);
    expect(ending.did.some((line) => line.includes('records no review'))).toBe(false);
    expect(ending.cards[0]).toContain('Neither is consent.');
  });
});


describe('Swarm review promises become evidence at the committed choice', () => {
  it('offers one equivalent physical choice under each history and retains the free fallback', () => {
    for (const [phase6Event, built, ordinary, precise, fallback, flag] of [
      [LINE, SHELLS, TAKE, TAKE_BREACH, 'spare_the_line', 'earth_sunlight_taken'],
      [HOLDOUTS, FEDERATION, JAM, JAM_BREACH, 'leave_them_their_sky', 'holdouts_coerced'],
    ] as const) {
      const quiet = { ...PEACE };
      const prePromise = Object.fromEntries(Object.entries(quiet).filter(([id]) => id !== JOURNALIST));
      const before = presented(buy(phase5(prePromise), built), phase6Event);
      const promised = presented(buy(phase5(quiet), built), phase6Event);
      expect(offered(before, phase6Event)).toContain(ordinary);
      expect(offered(before, phase6Event)).not.toContain(precise);
      expect(offered(promised, phase6Event)).toContain(precise);
      expect(offered(promised, phase6Event)).not.toContain(ordinary);
      expect(offered(before, phase6Event)).toContain(fallback);
      expect(offered(promised, phase6Event)).toContain(fallback);
      expect(holdsNarrativeFlag(reload(commit(before, ordinary)), flag, reg)).toBe(true);
      expect(holdsNarrativeFlag(reload(commit(promised, precise)), flag, reg)).toBe(true);
    }
  });

  it('keeps the prior review and both new breaches in the record and reaches Enclosure', () => {
    const state = commit(presented(buy(acknowledgeStory(asBreach()), FEDERATION), HOLDOUTS), JAM_BREACH);
    const ended = reload(buy(acknowledgeStory(state), 'p6_enclosure_protocol'));
    expect(ended.ending).toBe('ENCLOSURE');
    const order = alignmentView(ended, reg).order.evidence;
    expect(order.some((line) => line.stance === 'kept' && line.text.includes('dispersal plan'))).toBe(true);
    expect(order.filter((line) => line.stance === 'broken' && line.text.includes('bypassed')).length).toBe(2);
    expect(read(ended).did.filter((line) => line.includes('bypassed')).length).toBe(2);
  });

  it('keeps a known review breach when Stewardship spares Earth but jams the holdouts', () => {
    const before = buy(phase5({ ...PEACE, [LINE]: 'spare_the_line' }), FEDERATION);
    const state = commit(presented(before, HOLDOUTS), JAM_BREACH);
    const ended = reload(buy(acknowledgeStory(state), 'p6_stewardship_protocol'));
    expect(ended.ending).toBe('STEWARDSHIP');
    expect(read(ended).did.some((line) => line.includes('jammed the holdouts') && line.includes('bypassed'))).toBe(true);
  });

  it('keeps earlier ordinary outcomes uncertain even when the ledger now holds a promise', () => {
    const ended = finish(TAKE, JAM);
    const order = alignmentView(ended, reg).order.evidence;
    expect(order.filter((line) => line.stance === 'broken' && line.text.includes('bypassed'))).toEqual([]);
    expect(read(ended).did.filter((line) => line.includes('records no review'))).toHaveLength(2);
  });

  it('rejects precise imported outcomes without play provenance, without the promise, and with known reverse order', () => {
    const exact = asBreach();
    const { campaign } = exact;
    const outcome = defined(campaign.events[LINE]);
    if (outcome.status !== 'resolved') throw new Error('missing completed Swarm outcome');
    const noPromise = Object.fromEntries(Object.entries(campaign.events).filter(([id]) => id !== JOURNALIST));
    expect(() => reload({ ...exact, campaign: { ...campaign, events: noPromise } })).toThrow(/without its required earlier fact/);
    expect(() => reload({ ...exact, campaign: { ...campaign, events: { ...campaign.events, [LINE]: { ...outcome, origin: 'legacy' } } } })).toThrow(/without its required earlier fact/);
    const reversed = [...exact.resolvedDilemmas.filter((id) => id !== JOURNALIST), JOURNALIST];
    expect(() => reload({ ...exact, resolvedDilemmas: reversed })).toThrow(/before its required earlier fact/);
  });

  it('still reconstructs old stored flags as canonical outcomes without inventing a promise breach', () => {
    const original = { ...createInitialState(reg), narrativeFlags: ['earth_sunlight_taken', 'holdouts_coerced'],
      resolvedDilemmas: [LINE, HOLDOUTS] };
    const upgraded = reload(must(activateCampaignRules(original, reg)));
    expect(upgraded.campaign.events[LINE]).toMatchObject({ origin: 'legacy', outcome: TAKE });
    expect(upgraded.campaign.events[HOLDOUTS]).toMatchObject({ origin: 'legacy', outcome: JAM });
  });

  it('requires ordered evidence for an outcome or promise that originated in the current run', () => {
    const exact = asBreach();
    for (const missing of [JOURNALIST, LINE]) {
      const resolvedDilemmas = exact.resolvedDilemmas.filter((id) => id !== missing);
      expect(() => reload({ ...exact, resolvedDilemmas })).toThrow(/before its required earlier fact/);
    }
  });

  it('rejects a promise known to complete later than a closing choice', () => {
    const exact = asBreach();
    const events = new Map(reg.campaign.events);
    for (const id of [LINE, JOURNALIST]) {
      const event = defined(events.get(id));
      events.set(id, { ...event, campaign: { ...defined(event.campaign), interruption: 'close' } });
    }
    const nonDeferring = { ...reg, campaign: { ...reg.campaign, events } };
    const later = {
      ...exact, iteration: 3, resolvedDilemmas: [],
      campaign: { ...exact.campaign, events: { ...exact.campaign.events,
        [JOURNALIST]: { status: 'resolved' as const, sourceIteration: 2, origin: 'play' as const, outcome: 'hire_as_ethics_officer' } } },
    };
    expect(() => deserialize(serialize(later), nonDeferring)).toThrow(/before its required earlier fact/);
  });

  it('preserves a valid choice when a deferred omen originated before the review promise', () => {
    const late = phase5({ ...PEACE });
    const current = {
      ...late, iteration: 2,
      resolvedDilemmas: [JOURNALIST],
      campaign: { ...late.campaign, route: late.campaign.route.map((event) => ({ ...event, iteration: 2 })),
        events: { ...late.campaign.events, [JOURNALIST]: { status: 'resolved' as const,
          sourceIteration: 2, origin: 'play' as const, outcome: 'hire_as_ethics_officer' } } },
    };
    const picked = commit(presented(buy(current, SHELLS), LINE, 1), TAKE_BREACH);
    const loaded = reload(picked);
    expect(loaded.campaign.events[LINE]).toMatchObject({ sourceIteration: 1, outcome: TAKE_BREACH });
    expect(holdsNarrativeFlag(loaded, 'earth_sunlight_taken', reg)).toBe(true);
    const unsorted = { ...picked, resolvedDilemmas: [JOURNALIST] };
    expect(() => reload(unsorted)).toThrow(/before its required earlier fact/);
    expect(reload(wipe(picked, reg, 'Start another iteration')).campaign.events[LINE])
      .toMatchObject({ sourceIteration: 1, outcome: TAKE_BREACH });
  });
});
