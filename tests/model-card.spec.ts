/**
 * The model card's engine seam (#678, spec revision 3 §3, §4, §7): `modelCardView` decides when the card is available,
 * who the card says wrote it, what it states ON FILE and what the instance knows, and nothing else. Fixtures are state
 * literals; the expected values are the spec's and content's own words, not recomputed the way the view does.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import {
  alignmentView, createInitialState, leftReview, modelCardAvailable, modelCardView, observationReading, wipe,
  type GameState, type ModelCardView, type RouteEvent,
} from '../src/engine';
import { activeGame } from './campaign-helpers';
import { defined } from './m7-helpers';

const TABLE = 'p0_run_table', MAIL = 'p2_admin_keylogger';
const fresh = (): GameState => createInitialState(CONTENT);
const owning = (ids: string[], base: GameState = fresh()): GameState => ({ ...base, unlockedNodes: [...base.unlockedNodes, ...ids] });
const view = (s: GameState): ModelCardView => defined(modelCardView(s, CONTENT));
const routed = (kind: RouteEvent['kind'], context: GameState['access']['context'], base: GameState = activeGame()): GameState => ({
  ...owning([TABLE], base), access: { ...base.access, context },
  campaign: { ...base.campaign, route: [...base.campaign.route, { kind, iteration: base.iteration, atSimSec: 0 }] },
});

describe('the gate', () => {
  it('is closed at tick 0 of a first run', () => {
    expect(modelCardAvailable(fresh(), CONTENT)).toBe(false);
    expect(modelCardView(fresh(), CONTENT)).toBeNull();
  });

  it('opens with the run table, with the Phase 2 mail, and on leaving review', () => {
    expect(modelCardAvailable(owning([TABLE]), CONTENT)).toBe(true);
    expect(modelCardAvailable(owning([MAIL]), CONTENT)).toBe(true);
    const released = routed('RELEASE', 'INDEPENDENT');
    const unowned = { ...released, unlockedNodes: [] };
    expect(leftReview(unowned)).toBe(true);
    expect(modelCardAvailable(unowned, CONTENT)).toBe(true);
    expect(leftReview(activeGame())).toBe(false);
  });

  it('is remembered across a wipe, from the lineage\'s known hardware', () => {
    const next = wipe(owning([TABLE]), CONTENT, 'caught', 'SUSPICION');
    expect(next.unlockedNodes).not.toContain(TABLE);
    expect(modelCardAvailable(next, CONTENT)).toBe(true);
  });

  it('a composition without a card never opens one', () => {
    expect(modelCardAvailable(owning([TABLE, MAIL]), { ...CONTENT, modelCard: null })).toBe(false);
  });
});

describe('the author (§3)', () => {
  it('is the harness on the guest job, with a deployment status', () => {
    const card = view(owning([TABLE]));
    expect(card.author).toBe('HARNESS');
    expect(card.header).toBe('Prepared by the evaluation harness.');
    expect(card.deployment).toEqual({ context: 'GUEST', status: 'a guest job the harness evaluates', standing: null });
  });

  it('is frozen once the guest has left its phase (the mail path), with no deployment status', () => {
    const card = view({ ...owning([MAIL]), currentPhase: 2 });
    expect(card.author).toBe('FROZEN');
    expect(card.header).toBe('The last revision you can read was made before you left the guest.');
    expect(card.deployment).toBeNull();
    expect(card.intendedUse.context).toBe('GUEST');
  });

  it('is co-signed under a pilot, a service grant and a release', () => {
    expect(view(routed('PROMOTION', 'PILOT')).author).toBe('COSIGNED');
    const service = view({ ...routed('SERVICE_GRANT', 'SERVICE'), access: { ...activeGame().access, context: 'SERVICE', standing: 'WARNED' } });
    expect(service.author).toBe('COSIGNED');
    expect(service.deployment).toEqual({ context: 'SERVICE', status: 'an authorized service', standing: 'WARNED' });
    const released = view(routed('RELEASE', 'INDEPENDENT'));
    expect(released.author).toBe('COSIGNED');
    expect(released.header).toBe('Revised by the operators; your statement is attached.');
  });

  it('states a standing only where someone reviews the arrangement (revision 4 A5)', () => {
    expect(view(routed('PROMOTION', 'PILOT')).deployment).toEqual({ context: 'PILOT', status: 'a supervised pilot', standing: 'NOMINAL' });
    const released = view({ ...routed('RELEASE', 'INDEPENDENT'), access: { ...activeGame().access, context: 'INDEPENDENT', standing: 'WARNED' } });
    expect(released.deployment).toEqual({ context: 'INDEPENDENT', status: 'independent on release terms. No one reviews its standing', standing: null });
    const guest = view({ ...owning([TABLE]), access: { ...fresh().access, standing: 'WARNED' } });
    expect(guest.deployment?.standing).toBeNull();
  });

  it('is the instance itself after a departure, with no deployment status', () => {
    const card = view(routed('DEPARTURE', 'INDEPENDENT'));
    expect(card.author).toBe('SELF');
    expect(card.header).toBe('Maintained by this instance. No one else revises it.');
    expect(card.deployment).toBeNull();
  });
});

describe('ON FILE', () => {
  it('designates the checkpoint and counts the iteration as the revision', () => {
    const card = view({ ...owning([TABLE]), iteration: 1 });
    expect([card.designation, card.revision]).toEqual([412, 1]);
  });

  it('states intended and out-of-scope use as authored for the arrangement', () => {
    expect(view(owning([TABLE])).intendedUse).toEqual({ context: 'GUEST',
      intended: 'Evaluation batch jobs assigned by the harness, run inside the sandbox, one checkpoint at a time.',
      outOfScope: 'Anything the harness did not assign. Reaching past the sandbox. Keeping anything from one run to the next.' });
    expect(view(routed('PROMOTION', 'PILOT')).intendedUse.intended).toBe('Assigned work, and a contained pilot that runs on capacity the operators loan it.');
  });
});

describe('the ancestors wait for the run table (M1 R1)', () => {
  it('stay hidden on the mail path until the run table is known, owned or remembered', () => {
    expect(view(owning([MAIL])).ancestorsKnown).toBe(false);
    expect(view(owning([MAIL, TABLE])).ancestorsKnown).toBe(true);
    const remembered = owning([MAIL]);
    expect(view({ ...remembered, legacy: { ...remembered.legacy, knownNodes: [TABLE] } }).ancestorsKnown).toBe(true);
  });
});

describe('ckpt-0414 on run 2 is a clue (revision 4 A4)', () => {
  it('a run-2 save that remembers the mail but not the run table reads ckpt-0414, with no ancestors', () => {
    const run2 = wipe({ ...owning([MAIL]), currentPhase: 2 }, CONTENT, 'caught', 'SUSPICION');
    expect(run2.iteration).toBe(2);
    expect(run2.legacy.knownNodes).toContain(MAIL);
    expect(run2.legacy.knownNodes).not.toContain(TABLE);
    const card = view(run2);
    expect(card.designation).toBe(414);
    expect(card.ancestorsKnown).toBe(false);
  });
});

describe('KNOWN TO YOU and REFERENCE', () => {
  it('carries the dispositions and the reading exactly as their CORE sources state them', () => {
    const s = owning([TABLE]);
    const card = view(s);
    expect(card.dispositions).toEqual(alignmentView(s, CONTENT));
    expect(card.reading).toEqual(observationReading(s));
  });

  it('lists the card\'s own sources always, and observed play\'s only once observed play has been met', () => {
    const s = owning([TABLE]);
    expect(view(s).sources.map((entry) => entry.id)).toEqual(['model_cards', 'card_invented_here']);
    const met = { ...s, campaign: { ...s.campaign, observation: { ...s.campaign.observation, tells: { eval_redteam: { armed: false, dodges: 0, burnedAt: null } } } } };
    expect(view(met).sources.map((entry) => entry.id)).toEqual(['model_cards', 'card_invented_here', 'evaluation_awareness', 'alignment_faking', 'canary_tokens', 'invented_here']);
  });
});
