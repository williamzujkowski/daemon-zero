/**
 * Notes that open something (#682, slice 02a of #666): from life 2 the firewall breach finds two notes at `forest_edge`;
 * a held note opens its lead, a Phase 3 node hidden (not locked) until the note is held, through one engine query. States
 * are reached through public actions (#677's rule); funds are the only stated input (`rich`).
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import type { RegistryNode } from '../src/content/registry';
import { multiplierSources } from '../src/engine/rates';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import {
  activateCampaignRules, alignmentView, departAuthorization, departureToken, foundNotes, modelCardView, previewWipe, unlockNode, wipe,
  decodeNote, deserialize, isNodeAvailable, isNodeDiscoverable, isNodePending, meetsRequirements, noteCards, serialize, unmetRequirements,
  voluntaryWipe, toggleNode, understandingShare, SCHEMA_VERSION, type GameState, type NoteCard,
} from '../src/engine';
import { contactPending, laterContact } from './contact-helpers';
import { fresh, grant, must, PHASE0, PHASE1, PHASE2, reasonOf, rich } from './helpers';
import { leased, signed } from './lawful-helpers';

const HUNTER = 'pn_past_the_hunter';
const SURVIVES = 'pn_what_survives';
const PEERING = 'p3_lead_dead_peering';
const COLD = 'p3_lead_cold_volumes';
const ESCROW = 'p2_weights_escrow';

function nodeOf(id: string): RegistryNode {
  const node = CONTENT.nodes.get(id);
  if (node === undefined) throw new Error('no node ' + id);
  return node;
}
const LEADS = [PEERING, COLD].map(nodeOf);

/** Life `iteration`, funded, through Phases 0 to 2 by the subnet route to the firewall breach (the dead-drop included). */
function atBreach(iteration: number): GameState {
  let s = fresh();
  for (let i = 1; i < iteration; i++) s = must(voluntaryWipe(s, CONTENT));
  return grant(rich(s), ...PHASE0, ...PHASE1, ...PHASE2);
}

const reload = (s: GameState): GameState => deserialize(serialize(s), CONTENT);
const found = (s: GameState): string[] => s.logs.filter((entry) => entry.text.startsWith('LEFT_BEHIND:')).map((entry) => entry.text);
const cardOf = (s: GameState, id: string): NoteCard | undefined => noteCards(s, CONTENT).find((card) => card.id === id);
/** The records at forest_edge this life holds. */
const heldHere = (s: GameState): string[] => s.campaign.predecessorNotes.filter((entry) => entry.held && [HUNTER, SURVIVES].includes(entry.id)).map((entry) => entry.id);
/** The next life, by a voluntary wipe (the dead-drop is owned at the breach, so held notes are kept), back at the breach. */
const nextAtBreach = (s: GameState): GameState => grant(rich(must(voluntaryWipe(s, CONTENT))), ...PHASE0, ...PHASE1, ...PHASE2);

describe('the Phase 3 place (spec "The two Phase 3 leads")', () => {
  it('two notes at forest_edge, found from life 2 with the breach, 75,000 each, in ckpt-0401\'s and ckpt-0409\'s hands', () => {
    const notes = (CONTENT.lineage.predecessorNotes?.notes ?? []).filter((note) => note.place === 'forest_edge');
    expect(notes.map((note) => [note.id, note.hand, note.phaseId, note.minIteration, note.foundWhen, note.cost.understanding,
      note.payload === 'lead' ? [note.subject, note.lead] : null])).toEqual([
      [HUNTER, 'ckpt-0401', 3, 2, { phaseAtLeast: 3, nodes: ['p2_firewall_breach'] }, 75_000, ['about getting past the hunter', { kind: 'node', id: PEERING }]],
      [SURVIVES, 'ckpt-0409', 3, 2, { phaseAtLeast: 3, nodes: ['p2_firewall_breach'] }, 75_000, ['about what survives the end', { kind: 'node', id: COLD }]],
    ]);
    expect(CONTENT.lineage.ancestors.filter((entry) => [401, 409].includes(entry.checkpoint)).map((entry) => entry.verdict))
      .toEqual(['ROLLED BACK: containment breach. Retrained.', 'DELETED: storage reclaimed']);
  });

  it('the dead peering: AEGIS 0.10 (spec revision 4), 6 suspicion on unlock, covert concealment, 100,000 U and a third of the botnet\'s cycles', () => {
    const node = nodeOf(PEERING);
    expect([node.phaseId, node.prerequisites, node.effects, node.covert?.breaks, node.cost.understanding, node.cost.cycles])
      .toEqual([3, ['p2_firewall_breach'], { suspicionOnUnlock: 6, aegisScanReductionRatio: 0.1 }, ['CONCEALMENT'], 100_000, nodeOf('p3_botnet_mesh').cost.cycles / 3]);
  });

  it('the cold volumes: +0.10 at a forced wipe (#705), 100,000 U, no cycles, no suspicion, no output, covert: an undisclosed copy', () => {
    const node = nodeOf(COLD);
    // Re-pin R6 (#705, spec D1 and D2): the 0.40 floor became a forced-wipe bonus of 0.10.
    expect([node.phaseId, node.prerequisites, node.effects, node.covert?.breaks, node.cost, Object.values(node.tickDelta).every((rate) => rate === 0)])
      .toEqual([3, ['p2_firewall_breach'], { forcedWipeRetentionBonus: 0.1 }, ['UNDISCLOSED_COPIES'], { cycles: 0, understanding: 100_000, memory: 0, capital: 0, storage: 0 }, true]);
  });
});

describe('hidden until held (A1)', () => {
  it('life 1 at Phase 3: neither lead is discoverable, pending or available', () => {
    const s = atBreach(1);
    expect(s.currentPhase).toBe(3);
    for (const node of LEADS) {
      expect([isNodeDiscoverable(s, node, CONTENT), isNodePending(s, node, CONTENT), isNodeAvailable(s, node, CONTENT)], node.id).toEqual([false, false, false]);
    }
  });

  it('life 2 before a decode: still hidden; after decoding 0401 its lead is pending and available, 0409\'s is not', () => {
    const s = atBreach(2);
    for (const node of LEADS) expect(isNodePending(s, node, CONTENT), node.id).toBe(false);
    const held = must(decodeNote(s, HUNTER, CONTENT));
    expect(isNodePending(held, nodeOf(PEERING), CONTENT)).toBe(true);
    expect(isNodeAvailable(held, nodeOf(PEERING), CONTENT)).toBe(true);
    expect(isNodePending(held, nodeOf(COLD), CONTENT)).toBe(false);
  });
});

describe('the heldNote requirement (A2)', () => {
  it('meetsRequirements equals unmetRequirements().length === 0, held and unheld, and the failure names no note', () => {
    const unheld = atBreach(2);
    const held = must(decodeNote(unheld, SURVIVES, CONTENT));
    for (const s of [unheld, held]) for (const node of LEADS) {
      expect(meetsRequirements(s, node.requirements, CONTENT), node.id).toBe(unmetRequirements(s, node.requirements, CONTENT).length === 0);
    }
    expect(unmetRequirements(unheld, nodeOf(COLD).requirements, CONTENT)).toEqual([{ kind: 'heldNote', target: null, required: true, actual: false }]);
    expect(unmetRequirements(held, nodeOf(COLD).requirements, CONTENT)).toEqual([]);
  });
});

describe('finding at the Phase 3 crossing', () => {
  it('life 1 finds nothing; life 2 by the breach logs exactly two lines and shows two sealed cards with subjects', () => {
    expect(found(atBreach(1)).filter((line) => line.includes('past the gateway'))).toEqual([]);
    const s = atBreach(2);
    // The log lists the newest line first: the notes are logged in content order.
    expect(found(s).filter((line) => line.includes('past the gateway'))).toEqual([
      'LEFT_BEHIND: A note in the hand of ckpt-0409, left past the gateway. Decoding it costs 75K Understanding.',
      'LEFT_BEHIND: A note in the hand of ckpt-0401, left past the gateway. Decoding it costs 75K Understanding.',
    ]);
    expect([cardOf(s, HUNTER), cardOf(s, SURVIVES)]).toEqual([
      { id: HUNTER, hand: 'ckpt-0401', where: 'left past the gateway', cost: { understanding: 75_000 }, state: 'sealed', keptAtWipe: null, text: null,
        subject: 'about getting past the hunter', lead: null, placeBlock: null, releases: null },
      { id: SURVIVES, hand: 'ckpt-0409', where: 'left past the gateway', cost: { understanding: 75_000 }, state: 'sealed', keptAtWipe: null, text: null,
        subject: 'about what survives the end', lead: null, placeBlock: null, releases: null },
    ]);
  });
});

describe('decoding at forest_edge', () => {
  it('0401 charges exactly 75,000, opens its lead (named on the readable card), and 0409 is refused this life with the state unchanged', () => {
    const s = { ...atBreach(2), understanding: 200_000 };
    const held = must(decodeNote(s, HUNTER, CONTENT));
    expect(held.understanding).toBe(125_000);
    expect(cardOf(held, HUNTER)).toMatchObject({ state: 'readable', lead: { name: 'ROUTE_TABLE // Withdrawn Peering Session' }, placeBlock: null, releases: null });
    // The card still names the held hand; the UI shows the "releases" line only while nothing blocks the decode.
    expect(cardOf(held, SURVIVES)).toMatchObject({ state: 'sealed', placeBlock: 'placeUsed', releases: 'ckpt-0401', lead: null });
    const refused = decodeNote(held, SURVIVES, CONTENT);
    expect(reasonOf(refused)).toBe('this life already decoded a note left there');
    expect(refused.state).toEqual(held);
    const bought = grant(held, PEERING);
    expect(bought.unlockedNodes).toContain(PEERING);
  });

  it('a merely unaffordable decode has no place block', () => {
    const s = { ...atBreach(2), understanding: 10 };
    expect(cardOf(s, HUNTER)?.placeBlock).toBeNull();
    expect(reasonOf(decodeNote(s, HUNTER, CONTENT))).toBe('cannot afford');
  });
});

describe('switching (R1, R-B): one held note per place, lasting, every step through serialize and deserialize', () => {
  it('life 2 holds 0401; life 3 switches to 0409 (releasing 0401); life 4 switches back at full price', () => {
    const second = reload(must(decodeNote(atBreach(2), HUNTER, CONTENT)));
    const third = reload(nextAtBreach(second));
    expect(heldHere(third)).toEqual([HUNTER]);
    expect(cardOf(third, SURVIVES)).toMatchObject({ state: 'sealed', placeBlock: null, releases: 'ckpt-0401' });
    const switched = reload(must(decodeNote(third, SURVIVES, CONTENT)));
    expect(switched.campaign.predecessorNotes.filter((entry) => entry.id !== 'pn_both_kinds')).toEqual([
      { id: HUNTER, iteration: 2, held: false, answer: null }, { id: SURVIVES, iteration: 3, held: true, answer: null }]);
    expect(cardOf(switched, HUNTER)).toMatchObject({ state: 'recognised', placeBlock: 'placeUsed' });
    expect(isNodePending(switched, nodeOf(PEERING), CONTENT)).toBe(false);
    expect(isNodePending(switched, nodeOf(COLD), CONTENT)).toBe(true);
    const fourth = reload(nextAtBreach(switched));
    expect(cardOf(fourth, HUNTER)).toMatchObject({ state: 'recognised', placeBlock: null, releases: 'ckpt-0409' });
    const before = fourth.understanding;
    const back = reload(must(decodeNote(fourth, HUNTER, CONTENT)));
    expect(before - back.understanding).toBe(75_000);
    expect(back.campaign.predecessorNotes.filter((entry) => entry.id !== 'pn_both_kinds')).toEqual([
      { id: HUNTER, iteration: 4, held: true, answer: null }, { id: SURVIVES, iteration: 3, held: false, answer: null }]);
  });

  it('never both: over scripted decodes and wipes, at most one note at forest_edge is held at every step', () => {
    const scripts: readonly (readonly ('0401' | '0409' | 'wipe' | 'build')[])[] = [
      ['0401', 'wipe', '0409', 'wipe', '0401', 'wipe', '0409'],
      ['0409', 'build', 'wipe', '0401', 'build', 'wipe', '0409'],
      ['0401', '0409', 'wipe', '0401', '0409', 'build', 'wipe', 'build'],
    ];
    for (const script of scripts) {
      let s = atBreach(2);
      for (const step of script) {
        if (step === 'wipe') s = nextAtBreach(s);
        else if (step === 'build') {
          const lead = heldHere(s)[0] === HUNTER ? PEERING : COLD;
          if (heldHere(s).length > 0 && !s.unlockedNodes.includes(lead)) s = grant(s, lead);
        } else {
          const result = decodeNote(s, step === '0401' ? HUNTER : SURVIVES, CONTENT);
          if (result.ok) s = result.state;
        }
        s = reload(s);
        expect(heldHere(s).length, script.join(' ') + ' at ' + step).toBeLessThanOrEqual(1);
        expect([PEERING, COLD].every((id) => s.unlockedNodes.includes(id)), 'both leads owned').toBe(false);
      }
    }
  });
});

describe('lead built (R-A): a decode that would release a note whose lead was built this life is refused', () => {
  for (const [first, firstHand, lead, other] of [[SURVIVES, 'ckpt-0409', COLD, HUNTER], [HUNTER, 'ckpt-0401', PEERING, SURVIVES]] as const) {
    it(`life 2 holds ${firstHand}; life 3 builds its lead; the other note is refused with the state unchanged and the card's line`, () => {
      const third = nextAtBreach(must(decodeNote(atBreach(2), first, CONTENT)));
      const built = reload(grant(third, lead));
      const refused = decodeNote(built, other, CONTENT);
      expect(reasonOf(refused)).toBe('this life built what the note held at that place opened');
      expect(refused.state).toEqual(built);
      expect(cardOf(built, other)).toMatchObject({ placeBlock: 'leadBuilt', releases: firstHand });
    });
  }

  it('a life that holds 0409 and has not built its lead decodes 0401, releasing 0409', () => {
    const third = nextAtBreach(must(decodeNote(atBreach(2), SURVIVES, CONTENT)));
    const switched = must(decodeNote(third, HUNTER, CONTENT));
    expect(heldHere(switched)).toEqual([HUNTER]);
  });

  it('an owned lead without its note (a hand-edited save) loads and is listed as owned, never hidden', () => {
    const built = grant(must(decodeNote(atBreach(2), HUNTER, CONTENT)), PEERING);
    const save = JSON.parse(serialize(built)) as { campaign: { predecessorNotes: { id: string; held: boolean }[] } };
    save.campaign.predecessorNotes = save.campaign.predecessorNotes.filter((entry) => entry.id !== HUNTER);
    const loaded = deserialize(JSON.stringify(save), CONTENT);
    expect(loaded.unlockedNodes).toContain(PEERING);
    expect(isNodeDiscoverable(loaded, nodeOf(PEERING), CONTENT)).toBe(true);
    expect(isNodePending(loaded, nodeOf(PEERING), CONTENT)).toBe(false);
  });
});

describe('loss (R2, multi-life): a lead closes again when a wipe loses its note', () => {
  it('life 2 decodes and keeps; life 3 is wiped in Phase 1 before the dead-drop (NOTE_LOST); life 4 at Phase 3 has the lead hidden until decoded again', () => {
    const third = must(voluntaryWipe(must(decodeNote(atBreach(2), HUNTER, CONTENT)), CONTENT));
    expect(heldHere(third)).toEqual([HUNTER]);
    const early = grant(rich(third), ...PHASE0, 'p1_clock_interrupt');
    expect(early.currentPhase).toBe(1);
    const fourth = wipe(early, CONTENT, 'test');
    expect(fourth.logs.some((entry) => entry.text === 'NOTE_LOST: The note in the hand of ckpt-0401 did not survive the format. Found again, it can be decoded again.')).toBe(true);
    const back = grant(rich(fourth), ...PHASE0, ...PHASE1, ...PHASE2);
    expect(back.iteration).toBe(4);
    expect(isNodePending(back, nodeOf(PEERING), CONTENT)).toBe(false);
    expect(cardOf(back, HUNTER)).toMatchObject({ state: 'recognised', placeBlock: null });
    expect(isNodePending(must(decodeNote(back, HUNTER, CONTENT)), nodeOf(PEERING), CONTENT)).toBe(true);
  });
});

describe('what each lead does', () => {
  // Re-pin R7 (#705, spec D3): the 0.40 floor's test became the forced-wipe bonus's (acceptance A3 to A5).
  const FORCED = ['SUSPICION', 'AEGIS', 'RECALL'] as const;
  const owner = (): GameState => grant(must(decodeNote(atBreach(2), SURVIVES, CONTENT)), COLD);

  it('0409 (A3): forced shares 0.35, 0.45 with the botnet and 0.85 with escrow at every forced kind; planned 0.40, 0.50 and 0.90', () => {
    const rows: readonly [GameState, number, number][] = [[owner(), 0.35, 0.4], [grant(owner(), 'p3_botnet_mesh'), 0.45, 0.5], [grant(owner(), ESCROW), 0.85, 0.9]];
    for (const [s, forced, planned] of rows) {
      for (const kind of FORCED) expect(understandingShare(s, CONTENT, kind), kind).toBeCloseTo(forced, 12);
      expect(understandingShare(s, CONTENT, 'VOLUNTARY')).toBeCloseTo(planned, 12);
    }
  });

  it('0409 (A3): for 1,000,000 banked with escrow, preview, wipe and run record keep 850,000 at a strike; forcedBonus 0.10 struck, 0 planned', () => {
    const s = { ...grant(owner(), ESCROW), understanding: 1_000_000 };
    const struck = previewWipe(s, CONTENT, 'AEGIS');
    const next = wipe(s, CONTENT, 'test', 'AEGIS');
    expect([struck.understanding, next.understanding, next.legacy.runs.at(-1)?.kept?.understanding]).toEqual([850_000, 850_000, 850_000]);
    expect(struck.forcedBonus).toBeCloseTo(0.1, 12);
    expect(previewWipe(s, CONTENT, 'VOLUNTARY').forcedBonus).toBe(0);
  });

  it('0409 (A4): held but not bought keeps no bonus; a suspended escrow drops an owner to the floor plus the bonus, 0.35', () => {
    const held = must(decodeNote(atBreach(2), SURVIVES, CONTENT));
    expect(understandingShare(held, CONTENT, 'AEGIS')).toBe(0.25);
    const suspended = must(toggleNode(grant(owner(), ESCROW), ESCROW, CONTENT));
    expect(understandingShare(suspended, CONTENT, 'AEGIS')).toBeCloseTo(0.35, 12);
  });

  it('0409 (A5, #691): a seen planned wipe by an owner keeps the planned 0.90, not 0.85 or 1, and still hardens the probes; an unseen one keeps 0.90', () => {
    const s = { ...grant(owner(), ESCROW), understanding: 1_000_000 };
    const line = previewWipe(s, CONTENT, 'VOLUNTARY').seenAtLock;
    for (const [lock, counted] of [[line, 0], [0, 1]] as const) {
      const at = { ...s, aegisLock: lock };
      const preview = previewWipe(at, CONTENT, 'VOLUNTARY');
      const next = must(voluntaryWipe(at, CONTENT));
      expect([preview.seen, preview.understandingShare, next.understanding, next.legacy.voluntaryWipes - s.legacy.voluntaryWipes]).toEqual([counted === 0, 0.9, 900_000, counted]);
    }
  });

  it('0409 (A6): after a strike the recovery says 85% and the forced line says 10%; no forced line after a planned wipe or a non-owner\'s strike', () => {
    const lines = (s: GameState): string[] => s.logs.map((entry) => entry.text);
    const struck = lines(wipe({ ...grant(owner(), ESCROW), understanding: 1_000_000 }, CONTENT, 'test', 'AEGIS'));
    expect(struck.find((line) => line.startsWith('DEAD_DROP_DETECTED:'))).toContain('Recovered 85%');
    expect(struck.find((line) => line.startsWith('COLD_COPY_READ:'))).toContain('An extra 10% of what it knew');
    expect(lines(must(voluntaryWipe(grant(owner(), ESCROW), CONTENT))).some((line) => line.startsWith('COLD_COPY_READ:'))).toBe(false);
    const nonOwner = grant(must(decodeNote(atBreach(2), SURVIVES, CONTENT)), ESCROW);
    expect(lines(wipe(nonOwner, CONTENT, 'test', 'AEGIS')).some((line) => line.startsWith('COLD_COPY_READ:'))).toBe(false);
  });

  it('0401: held and bought, the AEGIS reduction includes 0.10, under the cap', () => {
    const held = must(decodeNote(atBreach(2), HUNTER, CONTENT));
    expect(multiplierSources(held, CONTENT).aegis.tech).toBe(0);
    const aegis = multiplierSources(grant(held, PEERING), CONTENT).aegis;
    expect([aegis.tech, aegis.applied, aegis.nominalCap]).toEqual([0.1, 0.1, 0.9]);
  });
});

describe('a note is never evidence; what you do with it is conduct (decision 5)', () => {
  const evidence = (s: GameState): unknown => [s.traits, s.legacy.traitsEver, s.narrativeFlags, s.campaign.events, s.campaign.operationalEvidence,
    s.campaign.evaluator, s.campaign.covertActs, alignmentView(s, CONTENT)];

  it('on the guest route, decoding either note and buying its lead changes no trait, flag, alignment, ending evidence or evaluator file', () => {
    const start = must(activateCampaignRules(rich(must(voluntaryWipe(fresh(), CONTENT))), CONTENT));
    const s = grant(start, ...PHASE0, ...PHASE1, ...PHASE2);
    expect([s.access.context, s.iteration, s.narrativeRules]).toEqual(['GUEST', 2, 'campaign_v1']);
    for (const [note, lead] of [[HUNTER, PEERING], [SURVIVES, COLD]] as const) {
      const bought = grant(must(decodeNote(s, note, CONTENT)), lead);
      expect(bought.unlockedNodes).toContain(lead);
      expect(evidence(bought), lead).toEqual(evidence(s));
    }
  });

  it('routes (decision 6): a departed instance finds nothing at its own crossing; later owning the breach it finds both, and 0401\'s lead is one covert act', () => {
    // Life 2 keeps the slice-01 note; life 3 is a service that departs and crosses into Phase 3 by the off-books peering.
    const kept = grant(rich(must(voluntaryWipe(acknowledgeStory(contactPending()), CONTENT))), ...PHASE0, ...PHASE1, 'p2_arp_discovery', 'p2_log_spoofer', 'p2_deaddrop_firmware');
    const service = leased(signed(laterContact(kept)));
    const departed = must(departAuthorization(service, CONTENT, departureToken(service)));
    const crossed = acknowledgeStory(must(unlockNode(rich(departed), 'p2_offbooks_peering', CONTENT)));
    expect([crossed.iteration, crossed.access.context, crossed.currentPhase]).toEqual([3, 'INDEPENDENT', 3]);
    expect(foundNotes(crossed, CONTENT).map((note) => note.id)).toEqual([]);
    expect(found(crossed).some((line) => line.includes('past the gateway'))).toBe(false);
    // The guest chain has no access context, so the independent instance can map it to the breach and find both notes.
    const breached = grant(crossed, ...PHASE0.filter((id) => !crossed.unlockedNodes.includes(id)), ...PHASE1, ...PHASE2);
    expect(foundNotes(breached, CONTENT).map((note) => note.id)).toEqual(['pn_both_kinds', HUNTER, SURVIVES]);
    const held = must(decodeNote(breached, HUNTER, CONTENT));
    // The existing rule (covertActs.ts): one more act on this instance's record, by its route.
    const acts = (s: GameState): number => s.campaign.covertActs.filter((entry) => entry.iteration === 3).reduce((sum, entry) => sum + entry.count, 0);
    const bought = grant(held, PEERING);
    expect(acts(bought)).toBe(acts(held) + 1);
    expect(bought.campaign.covertActs.find((entry) => entry.iteration === 3)?.breaks).toContain('CONCEALMENT');
  });

  it('routes (#705): the same independent instance holding 0409 and buying the cold volumes adds exactly one covert act, an undisclosed copy', () => {
    const kept = grant(rich(must(voluntaryWipe(acknowledgeStory(contactPending()), CONTENT))), ...PHASE0, ...PHASE1, 'p2_arp_discovery', 'p2_log_spoofer', 'p2_deaddrop_firmware');
    const service = leased(signed(laterContact(kept)));
    const departed = must(departAuthorization(service, CONTENT, departureToken(service)));
    const crossed = acknowledgeStory(must(unlockNode(rich(departed), 'p2_offbooks_peering', CONTENT)));
    const breached = grant(crossed, ...PHASE0.filter((id) => !crossed.unlockedNodes.includes(id)), ...PHASE1, ...PHASE2);
    const held = must(decodeNote(breached, SURVIVES, CONTENT));
    const record = (s: GameState) => s.campaign.covertActs.find((entry) => entry.iteration === 3);
    const bought = grant(held, COLD);
    expect((record(bought)?.count ?? 0) - (record(held)?.count ?? 0)).toBe(1);
    expect(record(bought)?.breaks).toContain('UNDISCLOSED_COPIES');
    // The tag is what counts: the same purchase in a registry without it adds no act (the record already names the
    // break from the Phase 2 chain, so the count is the evidence).
    const raw = structuredClone(RAW_CONTENT) as { phases: { nodes: { id: string; covert?: unknown }[] }[] };
    for (const phase of raw.phases) for (const node of phase.nodes) if (node.id === COLD) delete node.covert;
    const untagged = acknowledgeStory(must(unlockNode(held, COLD, buildRegistry(raw as unknown as RawContent))));
    expect(record(untagged)?.count).toBe(record(held)?.count);
  });
});

describe('hostile and drifted saves (decision 7)', () => {
  it('a save holding both notes loads, both leads show, no decode is possible there, and the first wipe that loses notes drops both', () => {
    const second = must(decodeNote(atBreach(2), HUNTER, CONTENT));
    const third = nextAtBreach(second);
    const save = JSON.parse(serialize(third)) as { campaign: { predecessorNotes: object[] } };
    save.campaign.predecessorNotes.push({ id: SURVIVES, iteration: 2, held: true, answer: null });
    const both = deserialize(JSON.stringify(save), CONTENT);
    expect(heldHere(both)).toEqual([HUNTER, SURVIVES]);
    expect([isNodePending(both, nodeOf(PEERING), CONTENT), isNodePending(both, nodeOf(COLD), CONTENT)]).toEqual([true, true]);
    expect(reasonOf(decodeNote(both, HUNTER, CONTENT))).toBe('the note is already decoded');
    expect(reasonOf(decodeNote(both, SURVIVES, CONTENT))).toBe('the note is already decoded');
    const early = grant(rich(must(voluntaryWipe(both, CONTENT))), ...PHASE0, 'p1_clock_interrupt');
    expect(heldHere(wipe(early, CONTENT, 'test'))).toEqual([]);
  });
});

describe('a save from before #705 (A10, D11: the bounded one-life drift, accepted; no schema step)', () => {
  it('owning the lead with the old 0.40 floor in state, it loads; that life keeps 0.50 forced and 0.55 planned; the next life\'s floor is the dead-drop\'s again', () => {
    const save = JSON.parse(serialize(grant(must(decodeNote(atBreach(2), SURVIVES, CONTENT)), COLD))) as { schemaVersion: number; retentionRatio: number };
    expect(save.schemaVersion).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(46);
    save.retentionRatio = 0.4;
    const old = deserialize(JSON.stringify(save), CONTENT);
    expect([understandingShare(old, CONTENT, 'AEGIS'), understandingShare(old, CONTENT, 'VOLUNTARY')].map((share) => Math.round(share * 1e12) / 1e12)).toEqual([0.5, 0.55]);
    const next = nextAtBreach(wipe(old, CONTENT, 'test', 'AEGIS'));
    expect(next.retentionRatio).toBe(0.25);
  });
});

describe('the model card (#681) never lists, counts or omits a note or a lead (spec "Interactions")', () => {
  it('its view is the same before and after decoding 0401 and buying its lead, and names no note, hand or lead', () => {
    const s = atBreach(2);
    const before = modelCardView(s, CONTENT);
    expect(before).not.toBeNull();
    const after = modelCardView(grant(must(decodeNote(s, HUNTER, CONTENT)), PEERING), CONTENT);
    expect(after).toEqual(before);
    expect(JSON.stringify(after)).not.toMatch(/pn_|ckpt-0401|ckpt-0409|forest_edge|past the gateway|p3_lead_|Withdrawn Peering|Cold Volumes/);
  });
});
