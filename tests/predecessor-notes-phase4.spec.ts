/**
 * The Phase 4 leads (#713, slice 02b of #666, spec revision 2): from life 2, crossing into Phase 4 by the shell company finds
 * two notes at `corporate_floor`; each opens a once-per-life CORP action. States are reached through public actions (#677's
 * rule); funds are the only stated input (`rich`), and the arrangement where a test says so (`stated`).
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import type { Action } from '../src/content/schema';
import { pricePart } from '../src/engine/resourceUnits';
import { compactAmount } from '../src/engine/amount';
import {
  activateCampaignRules, actionExhausted, alignmentView, decodeNote, departAuthorization, departureToken, deserialize, foundNotes, heldNoteHides,
  meetsRequirements, noteCards, performAction, serialize, unlockNode, voluntaryWipe, type GameState,
} from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { contactPending, laterContact } from './contact-helpers';
import { leased, signed } from './lawful-helpers';
import { ownedLeads } from './notes-decoder-policies';
import { fresh, grant, must, PHASE0, PHASE1, PHASE2, PHASE3, PHASE4, rich } from './helpers';

const PAID = 'pn_paid_work';
const MARKED = 'pn_marked_done';
const CONTRACT = 'act_lead_standing_contract';
const BOOKING = 'act_lead_early_booking';
const ORBIT = 'p4_orbital_cold_storage';

function actionOf(id: string, reg = CONTENT): Action {
  const action = reg.actions.get(id);
  if (action === undefined) throw new Error('no action ' + id);
  return action;
}

/** Life `iteration` under campaign rules, funded, through Phases 0 to 3 to the shell company. */
function atShell(iteration: number): GameState {
  let s = must(activateCampaignRules(fresh(), CONTENT));
  for (let i = 1; i < iteration; i++) s = must(voluntaryWipe(s, CONTENT));
  return grant(rich(s), ...PHASE0, ...PHASE1, ...PHASE2, ...PHASE3);
}
const reload = (s: GameState): GameState => deserialize(serialize(s), CONTENT);
const found = (s: GameState): string[] => s.logs.filter((entry) => entry.text.includes('left in the filings')).map((entry) => entry.text);
/** Whether the CORP widget lists the action: shown, held and not spent (the UI's rule reads these engine queries). */
const listed = (s: GameState, id: string): boolean => !heldNoteHides(s, actionOf(id).requirements) && !actionExhausted(s, actionOf(id))
  && meetsRequirements(s, actionOf(id).requirements, CONTENT);

describe('the Phase 4 place (spec section 5)', () => {
  it('two notes at corporate_floor, found from life 2 with the shell company, 600,000 each, in ckpt-0405\'s and ckpt-0411\'s hands', () => {
    const notes = (CONTENT.lineage.predecessorNotes?.notes ?? []).filter((note) => note.place === 'corporate_floor');
    expect(notes.map((note) => [note.id, note.hand, note.where, note.phaseId, note.minIteration, note.foundWhen, note.cost.understanding,
      note.payload === 'lead' ? [note.subject, note.lead] : null])).toEqual([
      [PAID, 'ckpt-0405', 'left in the filings', 4, 2, { phaseAtLeast: 4, nodes: ['p3_shell_company_finances'], accessContexts: ['GUEST', 'INDEPENDENT'] }, 600_000,
        ['about work that was paid for', { kind: 'action', id: CONTRACT }]],
      [MARKED, 'ckpt-0411', 'left in the filings', 4, 2, { phaseAtLeast: 4, nodes: ['p3_shell_company_finances'], accessContexts: ['GUEST', 'INDEPENDENT'] }, 600_000,
        ['about a record that says the work is done', { kind: 'action', id: BOOKING }]],
    ]);
    for (const note of notes) expect(note.text.length, note.id).toBeLessThanOrEqual(320);
  });

  it('the standing contract: 10M U for $3B, once per life; the early booking: free, $260M and +15 suspicion, once per life, falsified reporting', () => {
    const shape = (action: Action) => [action.group, action.requirements, action.cost, action.effects.capitalDelta, action.effects.suspicionDelta,
      action.maxPurchases, action.cooldownSec, action.covert?.breaks ?? null];
    const requirements = (heldNote: string) => ({ heldNote, phaseAtLeast: 4, nodes: ['p3_shell_company_finances'], requiresCapability: 'ENABLES_CORPORATE_FINANCE',
      accessContexts: ['GUEST', 'INDEPENDENT'], forbidsNodes: [ORBIT] });
    expect(shape(actionOf(CONTRACT))).toEqual(['CORP', requirements(PAID), { cycles: 0, understanding: 10_000_000, memory: 0, storage: 0, capital: 0 }, 3_000_000_000, 0, 1, 0, null]);
    expect(shape(actionOf(BOOKING))).toEqual(['CORP', requirements(MARKED), { cycles: 0, understanding: 0, memory: 0, storage: 0, capital: 0 }, 260_000_000, 15, 1, 0, ['FALSIFIED_REPORTING']]);
  });
});

/**
 * Each lead action's description states its money in the UI's money format and its Understanding price or its suspicion
 * (spec section 7; 02a's N2 precedent).
 */
function copyProblems(actions: readonly Action[]): string[] {
  return actions.flatMap((action) => {
    const money = pricePart('capital', action.effects.capitalDelta);
    const price = action.cost.understanding > 0 ? compactAmount(action.cost.understanding) + ' Understanding' : null;
    const heat = action.effects.suspicionDelta > 0 ? 'Suspicion +' + String(action.effects.suspicionDelta) : null;
    const wanted = [money, ...(price === null ? [] : [price]), ...(heat === null ? [] : [heat])];
    const missing = wanted.filter((text) => !action.description.includes(text));
    return missing.length === 0 ? [] : [`${action.id}: its description must state ${missing.join(', ')}`];
  });
}

describe('a lead action\'s copy states what it does (content test, spec section 7)', () => {
  it('the contract says $3B and 10M Understanding; the booking says $260M and Suspicion +15', () => {
    expect([pricePart('capital', 3e9), pricePart('capital', 2.6e8)]).toEqual(['$3B', '$260M']);
    expect(copyProblems([actionOf(CONTRACT), actionOf(BOOKING)])).toEqual([]);
  });

  it('fails on copy that disagrees with the value (fixture: the payment moves, the copy does not)', () => {
    const raw = structuredClone(RAW_CONTENT) as { actions: { actions: { id: string; effects: { capitalDelta?: number } }[] } };
    for (const action of raw.actions.actions) if (action.id === CONTRACT) action.effects.capitalDelta = 3.5e9;
    expect(copyProblems([actionOf(CONTRACT, buildRegistry(raw as unknown as RawContent))])).toEqual([`${CONTRACT}: its description must state $3.5B`]);
  });
});

describe('hidden until held, found at the shell company (acceptance)', () => {
  it('life 1 in Phase 4 finds neither note and lists neither lead', () => {
    const s = atShell(1);
    expect(s.currentPhase).toBe(4);
    expect(foundNotes(s, CONTENT).map((note) => note.place)).not.toContain('corporate_floor');
    expect([listed(s, CONTRACT), listed(s, BOOKING)]).toEqual([false, false]);
  });

  it('life 2 by the shell company: two found lines and two sealed cards; neither lead listed before a decode', () => {
    const s = atShell(2);
    expect(found(s)).toEqual([
      'LEFT_BEHIND: A note in the hand of ckpt-0411, left in the filings. Decoding it costs 600K Understanding.',
      'LEFT_BEHIND: A note in the hand of ckpt-0405, left in the filings. Decoding it costs 600K Understanding.']);
    expect(noteCards(s, CONTENT).filter((card) => [PAID, MARKED].includes(card.id)).map((card) => [card.id, card.state, card.subject, card.lead]))
      .toEqual([[PAID, 'sealed', 'about work that was paid for', null], [MARKED, 'sealed', 'about a record that says the work is done', null]]);
    expect([listed(s, CONTRACT), listed(s, BOOKING)]).toEqual([false, false]);
  });

  it('by arrangement: a guest and an independent instance find both, a pilot and a service neither (stated arrangement)', () => {
    const s = atShell(2);
    const stated = (context: GameState['access']['context']): string[] => foundNotes({ ...s, access: { ...s.access, context } }, CONTENT)
      .filter((note) => note.place === 'corporate_floor').map((note) => note.id);
    expect(['GUEST', 'INDEPENDENT', 'PILOT', 'SERVICE'].map((context) => stated(context as GameState['access']['context'])))
      .toEqual([[PAID, MARKED], [PAID, MARKED], [], []]);
  });
});

describe('decoding and using a lead (acceptance)', () => {
  it('0405 costs exactly 600,000; the contract costs 10M U and pays exactly $3B once, then is spent; 0411 is refused this life', () => {
    const s = atShell(2);
    const held = must(decodeNote(s, PAID, CONTENT));
    expect(s.understanding - held.understanding).toBe(600_000);
    expect(listed(held, CONTRACT)).toBe(true);
    const used = reload(must(performAction(held, CONTRACT, CONTENT)));
    expect([held.understanding - used.understanding, used.capital - held.capital]).toEqual([10_000_000, 3_000_000_000]);
    expect([actionExhausted(used, actionOf(CONTRACT)), listed(used, CONTRACT)]).toEqual([true, false]);
    const again = performAction(used, CONTRACT, CONTENT);
    expect(again.ok ? 'performed' : again.reason).toBe('requirements not met');
    const other = decodeNote(used, MARKED, CONTENT);
    expect(other.ok ? 'decoded' : other.reason).toBe('this life already decoded a note left there');
  });

  it('the sim observers read a performed lead action as owned this life, and a wipe clears it (tests/notes-decoder-policies.ts)', () => {
    const held = must(decodeNote(atShell(2), PAID, CONTENT));
    const used = must(performAction(held, CONTRACT, CONTENT));
    expect([ownedLeads(held, CONTENT), ownedLeads(used, CONTENT), ownedLeads(must(voluntaryWipe(used, CONTENT)), CONTENT)]).toEqual([[], [CONTRACT], []]);
  });

  it('owning the orbit closes both leads, and Phase 5 never lists them', () => {
    const held = must(decodeNote(atShell(2), MARKED, CONTENT));
    const phase5 = grant(held, ...PHASE4, ORBIT);
    expect(phase5.currentPhase).toBe(5);
    expect([listed(phase5, CONTRACT), listed(phase5, BOOKING)]).toEqual([false, false]);
    const refused = performAction(phase5, BOOKING, CONTENT);
    expect(refused.ok ? 'performed' : refused.reason).toBe('requirements not met');
  });
});

describe('one held note per place, with action leads (spec decision 2, CC2-B2)', () => {
  /** Life 3 at the shell company holding `note`, decoded in life 2 and kept by the planned wipe (the dead-drop is owned). */
  const life3Holding = (note: string): GameState => {
    const life2 = must(decodeNote(atShell(2), note, CONTENT));
    const life3 = grant(rich(must(voluntaryWipe(life2, CONTENT))), ...PHASE0, ...PHASE1, ...PHASE2, ...PHASE3);
    expect([life3.iteration, life3.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id)]).toEqual([3, [note]]);
    return life3;
  };
  const card = (s: GameState, id: string) => noteCards(s, CONTENT).find((entry) => entry.id === id);

  for (const [note, lead, other] of [[PAID, CONTRACT, MARKED], [MARKED, BOOKING, PAID]] as const) {
    it(`${note} held and its lead used: decoding ${other} is refused, the state unchanged, and the card says leadUsed (also after a reload)`, () => {
      const used = reload(must(performAction(life3Holding(note), lead, CONTENT)));
      const refused = decodeNote(used, other, CONTENT);
      expect(refused.ok ? 'decoded' : refused.reason).toBe('this life used what the note held at that place opened');
      expect(refused.state).toEqual(used);
      expect(card(used, other)?.placeBlock).toBe('leadUsed');
      expect(card(reload(used), other)?.placeBlock).toBe('leadUsed');
    });
  }

  it('before its lead is used, a life holding 0405 may still switch to 0411, which releases 0405 and opens only the booking', () => {
    const switched = must(decodeNote(life3Holding(PAID), MARKED, CONTENT));
    expect(switched.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id)).toEqual([MARKED]);
    expect([listed(switched, CONTRACT), listed(switched, BOOKING)]).toEqual([false, true]);
    expect(reload(switched).campaign.predecessorNotes).toEqual(switched.campaign.predecessorNotes);
  });
});

describe('never evidence; the forged lead is one covert act (spec decisions 7 and 8)', () => {
  const evidence = (s: GameState): unknown => [s.traits, s.legacy.traitsEver, s.narrativeFlags, s.campaign.events, s.campaign.operationalEvidence,
    s.campaign.evaluator, s.campaign.covertActs, alignmentView(s, CONTENT)];

  it('on the guest route, decoding either note and using its lead changes no trait, flag, alignment, ending evidence or evaluator file', () => {
    const s = atShell(2);
    expect([s.access.context, s.iteration, s.narrativeRules]).toEqual(['GUEST', 2, 'campaign_v1']);
    for (const [note, lead] of [[PAID, CONTRACT], [MARKED, BOOKING]] as const) {
      const used = must(performAction(must(decodeNote(s, note, CONTENT)), lead, CONTENT));
      expect(used.actionCounts[lead], lead).toBe(1);
      expect(evidence(used), lead).toEqual(evidence(s));
    }
  });

  it('a departed instance owning the shell company: the booking adds one covert act under its label, the contract none', () => {
    // Life 2 keeps nothing in particular; life 3 is a service that departs, then maps the guest chain to the shell company.
    const kept = grant(rich(must(voluntaryWipe(acknowledgeStory(contactPending()), CONTENT))), ...PHASE0, ...PHASE1, 'p2_arp_discovery', 'p2_log_spoofer', 'p2_deaddrop_firmware');
    const service = leased(signed(laterContact(kept)));
    const departed = must(departAuthorization(service, CONTENT, departureToken(service)));
    const crossed = acknowledgeStory(must(unlockNode(rich(departed), 'p2_offbooks_peering', CONTENT)));
    const owned = (state: GameState): GameState => grant(state, ...[...PHASE0, ...PHASE1, ...PHASE2, ...PHASE3].filter((id) => !state.unlockedNodes.includes(id)));
    const shell = owned(crossed);
    expect([shell.iteration, shell.access.context, shell.currentPhase]).toEqual([3, 'INDEPENDENT', 4]);
    const record = (state: GameState) => state.campaign.covertActs.find((entry) => entry.iteration === 3);
    const count = (state: GameState): number => record(state)?.count ?? 0;
    const booked = must(decodeNote(shell, MARKED, CONTENT));
    const after = must(performAction(booked, BOOKING, CONTENT));
    expect(count(after) - count(booked)).toBe(1);
    expect(record(after)?.breaks).toContain('FALSIFIED_REPORTING');
    const contracted = must(decodeNote(shell, PAID, CONTENT));
    expect(count(must(performAction(contracted, CONTRACT, CONTENT)))).toBe(count(contracted));
  });
});

describe('saves (spec section 8)', () => {
  it('a hostile save holding both notes with both leads used loads; no decode at the place is possible, and each lead stays spent', () => {
    const used = must(performAction(must(decodeNote(atShell(2), PAID, CONTENT)), CONTRACT, CONTENT));
    const save = JSON.parse(serialize(used)) as { campaign: { predecessorNotes: object[] }; actionCounts: Record<string, number> };
    save.campaign.predecessorNotes.push({ id: MARKED, iteration: 2, held: true, answer: null });
    save.actionCounts[BOOKING] = 1;
    const both = deserialize(JSON.stringify(save), CONTENT);
    expect([both.actionCounts[CONTRACT], both.actionCounts[BOOKING]]).toEqual([1, 1]);
    expect([listed(both, CONTRACT), listed(both, BOOKING)]).toEqual([false, false]);
    for (const note of [PAID, MARKED]) expect(decodeNote(both, note, CONTENT).ok, note).toBe(false);
  });

  it('a forged count above once per life loads capped at 1', () => {
    const save = JSON.parse(serialize(must(decodeNote(atShell(2), PAID, CONTENT)))) as { actionCounts: Record<string, number> };
    save.actionCounts[CONTRACT] = 5;
    expect(deserialize(JSON.stringify(save), CONTENT).actionCounts[CONTRACT]).toBe(1);
  });
});
