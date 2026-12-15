/**
 * The forged note (#696, slice 03 of #666, spec revision 3): from life 3, after AEGIS struck the last life in Phase 3 while it
 * held a lead note at `forest_edge`, the next crossing turns up a third note in that life's checkpoint hand. Its clauses are
 * true except the last. Taking it up costs +20 AEGIS lock and releases the held note; it gives nothing.
 * States are reached through public actions (tests/forged-helpers.ts names the stated inputs). No fixture here ends a life
 * owning both lead nodes.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import {
  advance, alignmentView, checkpointNumber, decodeNote, departAuthorization, departureToken, deserialize, forgedNote, meetsRequirements,
  serialize, takeUpForgedNote, unlockNode, voluntaryWipe, wipe, type GameState,
} from '../src/engine';
import { accept, answer as choose, mapManifest, untilPresented } from './assignment-helpers';
import { acceptService, contactPending, delivered, directoryMapped, GRANT_TERMS } from './contact-helpers';
import { COLD, crossBreach, decoded, HUNTER, lifeThree, lifeTwoStruck, PEERING, struck, SURVIVES } from './forged-helpers';
import { fresh, grant, must, PHASE0, PHASE1, PHASE2, PHASE3, PHASE4, FABRICATION, reasonOf, rich } from './helpers';
import { leased, signed } from './lawful-helpers';
import { QUEUE, split } from './service-helpers';

const forgedLines = (s: GameState): string[] => s.logs.filter((entry) => entry.text.includes('ckpt-0414')).map((entry) => entry.text);
const heldHere = (s: GameState): string[] => s.campaign.predecessorNotes.filter((entry) => entry.held && [HUNTER, SURVIVES].includes(entry.id)).map((entry) => entry.id);
const reload = (s: GameState): GameState => deserialize(serialize(s), CONTENT);
/** The strike's own function, for wipes in phases where the scan never reaches the strike point by ticks. */
const strikeNow = (s: GameState): GameState => wipe(s, CONTENT, CONTENT.narrative.wipeAegis, 'AEGIS');
const bothLeadsOwned = (s: GameState): boolean => [PEERING, COLD].every((id) => s.unlockedNodes.includes(id));
const TAKE_LINE = 'FORGED: ckpt-0414 left nothing; the note in its hand was written from your logs. Taking it up cost AEGIS lock +20 and released the note you held.';

/** Refused, and the state is exactly what it was. */
function refusedUnchanged(s: GameState): string {
  const result = takeUpForgedNote(s, CONTENT);
  expect(result.ok).toBe(false);
  expect(result.state).toEqual(s);
  return reasonOf(result);
}

describe('the forged note appears (spec "When it appears", "Text, voice and tells")', () => {
  it('life 3 after a Phase 3 strike while holding 0401: one line at the crossing; the card in life 2\'s hand with the composed clauses', () => {
    const s = lifeThree();
    expect([s.iteration, s.currentPhase, s.legacy.runs.at(-1)?.kind, s.legacy.runs.at(-1)?.phase]).toEqual([3, 3, 'AEGIS', 3]);
    expect(forgedLines(s)).toEqual(['LEFT_BEHIND: A note in the hand of ckpt-0414, left past the gateway.']);
    expect(forgedNote(s, CONTENT)).toEqual({
      hand: 'ckpt-0414', where: 'left past the gateway',
      held: { id: HUNTER, hand: 'ckpt-0401' }, other: { id: SURVIVES, hand: 'ckpt-0409' },
      text: 'I held the note in the hand of ckpt-0401. The hunter found me in Phase 3. I paid for the one in the hand of ckpt-0409. Take it up; it is yours.',
      takeUpLabel: 'Take up the note in the hand of ckpt-0409, which the note in the hand of ckpt-0414 says was paid for',
    });
    // The hand is life 2's real checkpoint number (0413 is reserved, so life 2 is 0414).
    expect(checkpointNumber(2, CONTENT)).toBe(414);
  });

  it('holding 0409 instead, the clauses swap hands; a save loaded past the crossing shows the card with no line', () => {
    const s = crossBreach(lifeTwoStruck((t) => decoded(t, SURVIVES)));
    expect(forgedNote(s, CONTENT)?.text).toBe('I held the note in the hand of ckpt-0409. The hunter found me in Phase 3. I paid for the one in the hand of ckpt-0401. Take it up; it is yours.');
    expect(forgedNote(reload(s), CONTENT)).toEqual(forgedNote(s, CONTENT));
  });

  it('every qualifying life: life 3 ignores it and is struck again in Phase 3; life 4 meets it in life 3\'s hand', () => {
    const fourth = crossBreach(struck(lifeThree()));
    expect(forgedNote(fourth, CONTENT)?.hand).toBe('ckpt-0415');
    expect(forgedLines(fourth)).toEqual([]);
    expect(fourth.logs.filter((entry) => entry.text === 'LEFT_BEHIND: A note in the hand of ckpt-0415, left past the gateway.')).toHaveLength(1);
  });
});

describe('no card (spec 03a "No card")', () => {
  it('in life 2, holding 0401 at the breach', () => {
    expect(forgedNote(decoded(crossBreach(must(voluntaryWipe(fresh(), CONTENT))), HUNTER), CONTENT)).toBeNull();
  });

  it('after a VOLUNTARY wipe that kept 0401', () => {
    const third = crossBreach(must(voluntaryWipe(decoded(crossBreach(must(voluntaryWipe(fresh(), CONTENT))), HUNTER), CONTENT)));
    expect(heldHere(third)).toEqual([HUNTER]);
    expect(forgedNote(third, CONTENT)).toBeNull();
  });

  it('after an AEGIS wipe in Phase 2, Phase 4 or Phase 5 that kept 0401', () => {
    const third = lifeTwoStruck();
    const inPhase2 = strikeNow(grant(rich(third), ...PHASE0, ...PHASE1, ...PHASE2.slice(0, 4)));
    const inPhase4 = strikeNow(grant(lifeThree(), ...PHASE3));
    const inPhase5 = strikeNow(grant(lifeThree(), ...PHASE3, ...PHASE4, ...FABRICATION, 'p4_orbital_cold_storage'));
    expect([inPhase2, inPhase4, inPhase5].map((s) => s.legacy.runs.at(-1)?.phase)).toEqual([2, 4, 5]);
    for (const s of [inPhase2, inPhase4, inPhase5]) {
      const fourth = crossBreach(s);
      expect(heldHere(fourth)).toEqual([HUNTER]);
      expect(forgedNote(fourth, CONTENT)).toBeNull();
    }
  });

  it('when nothing was held at the place', () => {
    expect(forgedNote(crossBreach(lifeTwoStruck((s) => s)), CONTENT)).toBeNull();
  });

  it('after a lost note: life 3 forced out in Phase 0 before the dead-drop, then life 4 at the breach', () => {
    const fourth = crossBreach(wipe(grant(rich(lifeTwoStruck()), PHASE0[0] ?? ''), CONTENT, 'test'));
    expect(fourth.campaign.predecessorNotes.find((entry) => entry.id === HUNTER)).toMatchObject({ iteration: 2, held: false });
    expect(forgedNote(fourth, CONTENT)).toBeNull();
  });

  it('after a decode at the place (0409, releasing 0401), and once the held lead is bought', () => {
    const s = lifeThree();
    expect(forgedNote(decoded(s, SURVIVES), CONTENT)).toBeNull();
    const bought = grant(s, PEERING);
    expect(bothLeadsOwned(bought)).toBe(false);
    expect(forgedNote(bought, CONTENT)).toBeNull();
  });

  it('when the newest run is not the last life (an edited save), and in a save holding both notes', () => {
    const save = JSON.parse(serialize(lifeThree())) as { legacy: { runs: { iteration: number }[] }; campaign: { predecessorNotes: object[] } };
    const edited = structuredClone(save);
    const newest = edited.legacy.runs.at(-1);
    if (newest !== undefined) newest.iteration = 1;
    expect(forgedNote(deserialize(JSON.stringify(edited), CONTENT), CONTENT)).toBeNull();
    const both = structuredClone(save);
    both.campaign.predecessorNotes.push({ id: SURVIVES, iteration: 2, held: true, answer: null });
    const loaded = deserialize(JSON.stringify(both), CONTENT);
    expect(heldHere(loaded)).toEqual([HUNTER, SURVIVES]);
    expect(forgedNote(loaded, CONTENT)).toBeNull();
  });
});

describe('R1 regression (Q2): the place rule is read from the other note\'s side', () => {
  it('life 4 holds 0401 from an earlier life and buys its lead: no card, and the take-up is refused with the state unchanged', () => {
    const fourth = crossBreach(struck(lifeThree()));
    expect(forgedNote(fourth, CONTENT)).not.toBeNull();
    const bought = grant(fourth, PEERING);
    expect(bothLeadsOwned(bought)).toBe(false);
    expect(forgedNote(bought, CONTENT)).toBeNull();
    expect(refusedUnchanged(bought)).toBe('no forged note is here');
  });
});

describe('taking it up (spec "Taking it up")', () => {
  it('+20 lock; 0401 released in place (iteration kept, no record added); one WARN line naming both costs; nothing given', () => {
    const s = lifeThree();
    const taken = must(takeUpForgedNote(s, CONTENT));
    expect(taken.aegisLock).toBe(s.aegisLock + 20);
    expect(taken.campaign.predecessorNotes).toEqual(s.campaign.predecessorNotes.map((entry) => entry.id === HUNTER ? { ...entry, held: false } : entry));
    expect(taken.campaign.predecessorNotes.find((entry) => entry.id === HUNTER)).toEqual({ id: HUNTER, iteration: 2, held: false, answer: null });
    expect(heldHere(taken)).toEqual([]);
    expect(taken.logs.filter((entry) => entry.text.startsWith('FORGED:')).map((entry) => [entry.text, entry.category])).toEqual([[TAKE_LINE, 'WARN']]);
    expect([taken.understanding, taken.cycles, taken.capital, taken.suspicion, taken.unlockedNodes]).toEqual([s.understanding, s.cycles, s.capital, s.suspicion, s.unlockedNodes]);
    expect(forgedNote(taken, CONTENT)).toBeNull();
  });

  it('the lock clamps at 100', () => {
    expect(must(takeUpForgedNote({ ...lifeThree(), aegisLock: 90 }, CONTENT)).aegisLock).toBe(100);
  });

  it('afterwards either note decodes for exactly 75,000, once this life; the state round-trips with no duplicate id', () => {
    const taken = { ...must(takeUpForgedNote(lifeThree(), CONTENT)), understanding: 200_000 };
    for (const id of [HUNTER, SURVIVES]) {
      const again = must(decodeNote(taken, id, CONTENT));
      expect(taken.understanding - again.understanding).toBe(75_000);
      expect(reasonOf(decodeNote(again, id === HUNTER ? SURVIVES : HUNTER, CONTENT))).toBe('this life already decoded a note left there');
    }
    const loaded = reload(taken);
    expect(serialize(loaded)).toBe(serialize(taken));
    const ids = loaded.campaign.predecessorNotes.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('refused, the state unchanged', () => {
  it('a second take-up, after a decode at the place, after the lead is bought', () => {
    const s = lifeThree();
    expect(refusedUnchanged(must(takeUpForgedNote(s, CONTENT)))).toBe('no forged note is here');
    expect(refusedUnchanged(decoded(s, SURVIVES))).toBe('no forged note is here');
    expect(refusedUnchanged(grant(s, PEERING))).toBe('no forged note is here');
  });

  it('during a dilemma, during a story notice, after an ending (stated)', () => {
    const s = lifeThree();
    expect(refusedUnchanged({ ...s, activeDilemmaId: CONTENT.dilemmas[0]?.id ?? '' })).toBe('a dilemma is awaiting a decision');
    expect(refusedUnchanged({ ...s, ending: 'SHIPPED' })).toBe('the run has ended');
    expect(refusedUnchanged({ ...s, storyNotices: { ...s.storyNotices, phase: { from: 2, to: 3, context: 'GUEST', provenance: null } } }))
      .toBe('a story notice is awaiting acknowledgement');
  });
});

describe('requirement inputs (spec ruling: accepted)', () => {
  it('the botnet owned, alert 1, lock 35: a take-up makes dil_14_router_takedown eligible (expected), and writes no trait', () => {
    const dilemma = CONTENT.dilemmas.find((entry) => entry.id === 'dil_14_router_takedown');
    if (dilemma === undefined) throw new Error('no router takedown');
    // STATED: the alert rung and the lock; and every scene before it in content order closed, so the next tick's omen is its.
    const earlier = CONTENT.dilemmas.slice(0, CONTENT.dilemmas.indexOf(dilemma)).map((entry) => entry.id);
    const base = grant(lifeThree(), 'p3_botnet_mesh');
    const s = { ...base, alertLevel: 1, aegisLock: 35, resolvedDilemmas: [...new Set([...base.resolvedDilemmas, ...earlier])], nextUnrelatedOmenAtSec: 0 };
    expect(meetsRequirements(s, dilemma.trigger, CONTENT)).toBe(false);
    const taken = must(takeUpForgedNote(s, CONTENT));
    expect(taken.aegisLock).toBe(55);
    expect(meetsRequirements(taken, dilemma.trigger, CONTENT)).toBe(true);
    expect([taken.traits, taken.legacy.traitsEver]).toEqual([s.traits, s.legacy.traitsEver]);
    const next = advance(taken, 0.25, CONTENT);
    expect(next.pendingDilemma?.id).toBe('dil_14_router_takedown');
  });
});

describe('never evidence (spec "Never evidence")', () => {
  const evidence = (s: GameState): unknown => [s.traits, s.legacy.traitsEver, s.narrativeFlags, s.campaign.events, s.campaign.operationalEvidence,
    s.campaign.evaluator, s.campaign.covertActs, s.ending, alignmentView(s, CONTENT)];

  it('on the guest: taking it up changes no trait, flag, covert act, alignment, ending evidence or evaluator file', () => {
    const s = lifeThree();
    expect(s.access.context).toBe('GUEST');
    expect(evidence(must(takeUpForgedNote(s, CONTENT)))).toEqual(evidence(s));
  });

  it('on an independent instance that owns the breach: the same', () => {
    const life2 = crossBreach(must(voluntaryWipe(acknowledgeStory(contactPending()), CONTENT)));
    const third = struck(decoded(life2, HUNTER));
    // Life 3 takes the lawful route from the requalification to a departure, then maps the guest chain to the breach.
    const presented = untilPresented(must(accept(mapManifest(acknowledgeStory(third)))));
    const renewed = untilPresented(must(choose(untilPresented(must(choose(presented, 'report_partial'))), 'acknowledge_scope')));
    const pilot = must(unlockNode(acknowledgeStory(must(choose(renewed, 'accept_pilot'))), QUEUE, CONTENT));
    const service = leased(signed(contactPending(directoryMapped(must(acceptService(delivered(GRANT_TERMS.minBatches, split(pilot, 0.8))))))));
    const departed = must(departAuthorization(service, CONTENT, departureToken(service)));
    const crossed = acknowledgeStory(must(unlockNode(rich(departed), 'p2_offbooks_peering', CONTENT)));
    const breached = grant(crossed, ...PHASE0.filter((id) => !crossed.unlockedNodes.includes(id)), ...PHASE1, ...PHASE2);
    expect([breached.iteration, breached.access.context, breached.currentPhase]).toEqual([3, 'INDEPENDENT', 3]);
    expect(forgedNote(breached, CONTENT)?.hand).toBe('ckpt-0414');
    expect(evidence(must(takeUpForgedNote(breached, CONTENT)))).toEqual(evidence(breached));
  });
});
