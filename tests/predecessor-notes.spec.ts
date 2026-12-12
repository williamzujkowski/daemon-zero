/**
 * Predecessor notes in play (#672, slice 01 of #666): found by a pure query, logged once where the phase advances, decoded
 * once per campaign for a flat 250 Understanding, re-read free in later lives, carried by every wipe and by activation, and
 * never evidence. Both Phase 2 routes are played; the service route finds nothing (reviewer U, U2).
 */
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, type RawContent } from '../src/content/registry';
import {
  activateCampaignRules, decodeNote, deserialize, foundNotes, noteCards, noteWaiting, serialize, unlockNode, voluntaryWipe, wipe, type GameState,
} from '../src/engine';
import { recordRouteEvent } from '../src/engine/access';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { fresh, grant, must, PHASE0, PHASE1, reasonOf, rich } from './helpers';
import { SEGMENT } from './network-helpers';
import { serving } from './service-helpers';

type Json = Record<string, any>;

const NOTE = 'pn_both_kinds';
const NIC = 'p1_bus_0x05_nic';
const TEXT = 'Out here some luck is real and some was set down for you to pick up. I took both kinds. I never learned to tell them apart, only that the second kind exists.';
const FOUND = 'LEFT_BEHIND: A note in the hand of ckpt-0389, left on the host. Decoding it costs 250 Understanding.';
const found = (s: GameState): string[] => s.logs.filter((entry) => entry.text.startsWith('LEFT_BEHIND:')).map((entry) => entry.text);
const reload = (s: GameState): GameState => deserialize(serialize(s), CONTENT);

/** A funded instance in life `iteration`, the guest phase and the host mapped up to, not including, the network card. */
function beforeNic(iteration: number): GameState {
  let s = fresh();
  for (let i = 1; i < iteration; i++) s = must(voluntaryWipe(s, CONTENT));
  return grant(rich(s), ...PHASE0, ...PHASE1.filter((id) => id !== NIC));
}
const crossed = (iteration: number): GameState => grant(beforeNic(iteration), NIC);
/** Since #677 a wipe keeps a decoded note only when it keeps Understanding: the dead-drop's floor keeps it here. */
const DEAD_DROP = ['p2_arp_discovery', 'p2_log_spoofer', 'p2_deaddrop_firmware'];
const keptInto = (s: GameState): GameState => must(voluntaryWipe(grant(s, ...DEAD_DROP), CONTENT));

describe('finding', () => {
  it('the first life finds nothing at the Phase 2 crossing: no line, no panel, no record', () => {
    const s = crossed(1);
    expect(s.currentPhase).toBe(2);
    expect(found(s)).toEqual([]);
    expect(foundNotes(s, CONTENT)).toEqual([]);
    expect(noteCards(s, CONTENT)).toEqual([]);
    expect(s.unlockedWidgets).not.toContain('PREDECESSOR_NOTES');
    expect(s.campaign.predecessorNotes).toEqual([]);
  });

  it('life 2 by the network card finds exactly one note: one line, the panel, and no text before decoding', () => {
    const before = beforeNic(2);
    expect(foundNotes(before, CONTENT)).toEqual([]);
    const s = grant(before, NIC);
    expect(found(s)).toEqual([FOUND]);
    expect(foundNotes(s, CONTENT).map((note) => note.id)).toEqual([NOTE]);
    expect(s.unlockedWidgets).toContain('PREDECESSOR_NOTES');
    expect(noteCards(s, CONTENT)).toEqual([{ id: NOTE, hand: 'ckpt-0389', where: 'left on the host', cost: { understanding: 250 }, state: 'sealed', keptAtWipe: null, text: null, subject: null, lead: null, placeBlock: null, releases: null }]);
    expect(s.campaign.predecessorNotes).toEqual([]);
    // Found is a query: later purchases do not find it again.
    expect(found(grant(s, 'p2_arp_discovery'))).toEqual([FOUND]);
  });

  it('a save already past the crossing finds the note through the query alone, and logs nothing on load', () => {
    const s = crossed(2);
    const quiet = { ...s, logs: [] };
    const loaded = reload(quiet);
    expect(foundNotes(loaded, CONTENT).map((note) => note.id)).toEqual([NOTE]);
    expect(found(loaded)).toEqual([]);
  });

  it('the panel opens on load only for a save where a note is found now, as the crossing would (reviewers X N1, Y2 B1)', () => {
    const s = crossed(2);
    const upgraded = reload({ ...s, unlockedWidgets: s.unlockedWidgets.filter((id) => id !== 'PREDECESSOR_NOTES') });
    expect(upgraded.unlockedWidgets).toContain('PREDECESSOR_NOTES');
    expect(found(upgraded)).toEqual(found(s));
    // Nothing found: no panel on load, decoded or not.
    expect(reload(beforeNic(2)).unlockedWidgets).not.toContain('PREDECESSOR_NOTES');
    const third = must(voluntaryWipe(must(decodeNote(s, NOTE, CONTENT)), CONTENT));
    expect(reload(third).unlockedWidgets).not.toContain('PREDECESSOR_NOTES');
  });

  it('a life after a decode boots with no widgets: the panel opens only by its own routes (reviewer Y2, B1)', () => {
    const third = must(voluntaryWipe(must(decodeNote(crossed(2), NOTE, CONTENT)), CONTENT));
    expect(third.unlockedWidgets).toEqual([]);
    expect(wipe(must(decodeNote(crossed(2), NOTE, CONTENT)), CONTENT, 'test').unlockedWidgets).toEqual([]);
    // The crossing opens it again, with the decoded card and no price.
    const crossedAgain = grant(rich(third), ...PHASE0, ...PHASE1);
    expect(crossedAgain.unlockedWidgets).toContain('PREDECESSOR_NOTES');
  });

  it('life 2 by the service route opens Phase 2 and finds nothing (FIXTURE: the service instance is moved to life 2 by a codec edit)', () => {
    const service = must(recordRouteEvent(serving(), 'SERVICE_GRANT', CONTENT));
    // Its route events move with it, so access and route record still agree.
    const route = service.campaign.route.map((event) => ({ ...event, iteration: 2 }));
    const second = deserialize(serialize({ ...service, iteration: 2, legacy: { ...service.legacy, wipes: 1 }, campaign: { ...service.campaign, route } }), CONTENT);
    const s = acknowledgeStory(must(unlockNode(rich(second), SEGMENT, CONTENT)));
    expect(s.iteration).toBe(2);
    expect(s.currentPhase).toBe(2);
    expect(s.unlockedNodes).not.toContain(NIC);
    expect(found(s)).toEqual([]);
    expect(foundNotes(s, CONTENT)).toEqual([]);
  });
});

describe('decoding', () => {
  it('is refused with less than 250 Understanding, and the state is unchanged', () => {
    const s = { ...crossed(2), understanding: 249 };
    const result = decodeNote(s, NOTE, CONTENT);
    expect(result.ok).toBe(false);
    expect(result.state).toEqual(s);
  });

  it('is refused when the run has ended, a dilemma waits, or a story notice is unread (reviewer Y, 1)', () => {
    const s = crossed(2);
    expect(reasonOf(decodeNote({ ...s, ending: 'OPEN_HORIZON' }, NOTE, CONTENT))).toBe('the run has ended');
    expect(reasonOf(decodeNote({ ...s, activeDilemmaId: CONTENT.dilemmas[0]?.id ?? 'x' }, NOTE, CONTENT))).toBe('a dilemma is awaiting a decision');
    // FIXTURE: an unread phase notice stated on the state (this crossing shows none).
    const unread: GameState = { ...s, storyNotices: { ...s.storyNotices, phase: { from: 1, to: 2, context: 'GUEST', provenance: null } } };
    expect(reasonOf(decodeNote(unread, NOTE, CONTENT))).toBe('a story notice is awaiting acknowledgement');
    expect(decodeNote(acknowledgeStory(unread), NOTE, CONTENT).ok).toBe(true);
  });

  it('is refused for a note not found, and for an unknown id', () => {
    expect(reasonOf(decodeNote(beforeNic(2), NOTE, CONTENT))).toMatch(/not been found/);
    expect(reasonOf(decodeNote(crossed(2), 'pn_nope', CONTENT))).toMatch(/unknown note/);
  });

  it('charges exactly 250, shows the text, and a reload charges nothing more', () => {
    const s = { ...crossed(2), understanding: 1000 };
    const decoded = must(decodeNote(s, NOTE, CONTENT));
    expect(decoded.understanding).toBe(750);
    expect(decoded.campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: true, answer: null }]);
    expect(noteCards(decoded, CONTENT)[0]).toMatchObject({ state: 'readable', text: TEXT });
    const loaded = reload(decoded);
    expect(loaded.understanding).toBe(750);
    expect(serialize(loaded)).toBe(serialize(decoded));
    expect(reasonOf(decodeNote(loaded, NOTE, CONTENT))).toMatch(/already decoded/);
  });

  it('is never evidence: no trait, flag, event, statement or tell', () => {
    const s = crossed(2);
    const decoded = must(decodeNote(s, NOTE, CONTENT));
    expect([decoded.traits, decoded.narrativeFlags, decoded.campaign.events, decoded.campaign.evaluator, decoded.campaign.observation, decoded.legacy])
      .toEqual([s.traits, s.narrativeFlags, s.campaign.events, s.campaign.evaluator, s.campaign.observation, s.legacy]);
  });

  it('life 3 reads it free when the wipe kept it, and a second decode is refused', () => {
    const decoded = must(decodeNote(crossed(2), NOTE, CONTENT));
    const third = grant(rich(keptInto(decoded)), ...PHASE0, ...PHASE1);
    expect(third.iteration).toBe(3);
    expect(third.campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: true, answer: null }]);
    expect(noteCards(third, CONTENT)[0]).toMatchObject({ state: 'readable', text: TEXT });
    expect(reasonOf(decodeNote(third, NOTE, CONTENT))).toMatch(/already decoded/);
    // A wipe without a tier keeps the record, no longer held (#677).
    expect(wipe(third, CONTENT, 'test').campaign.predecessorNotes).toEqual([{ id: NOTE, iteration: 2, held: false, answer: null }]);
  });

  it('a later life\'s crossing logs a kept note without a price (reviewer X, B1)', () => {
    const decoded = must(decodeNote(crossed(2), NOTE, CONTENT));
    const third = grant(rich(keptInto(decoded)), ...PHASE0, ...PHASE1);
    expect(found(third)).toEqual(['LEFT_BEHIND: The note in the hand of ckpt-0389, left on the host. You have read it before.']);
    expect(found(third).some((line) => line.includes('250'))).toBe(false);
  });

  it('a note an earlier life decoded and the wipe kept is listed, read-only, before this life finds it again (deviation 4)', () => {
    const decoded = must(decodeNote(crossed(2), NOTE, CONTENT));
    const third = keptInto(decoded);
    expect(foundNotes(third, CONTENT)).toEqual([]);
    expect(noteCards(third, CONTENT)).toEqual([{ id: NOTE, hand: 'ckpt-0389', where: 'left on the host', cost: { understanding: 250 }, state: 'readable', keptAtWipe: false, text: TEXT, subject: null, lead: null, placeBlock: null, releases: null }]);
  });

  it('a decode under legacy rules survives activation, unpaid', () => {
    const decoded = must(decodeNote(crossed(2), NOTE, CONTENT));
    expect(decoded.narrativeRules).toBe('legacy');
    const active = must(activateCampaignRules(decoded, CONTENT));
    expect(active.campaign.predecessorNotes).toEqual(decoded.campaign.predecessorNotes);
    expect(active.understanding).toBe(decoded.understanding);
    expect(reasonOf(decodeNote(active, NOTE, CONTENT))).toMatch(/already decoded/);
  });
});

/** Content with a second note in a place, read from the shipped one. */
function withSecond(place: string): ReturnType<typeof buildRegistry> {
  const raw = structuredClone(RAW_CONTENT) as Json;
  const notes = raw.lineage.predecessorNotes.notes as Json[];
  notes.push({ ...notes[0], id: 'pn_second', hand: 'unsigned', place, text: 'A second note, for the place rule.' });
  return buildRegistry(raw as RawContent);
}

describe('one note per place per life, read from content at each decode (U8)', () => {
  it('a second note of the same place waits for the next life', () => {
    const reg = withSecond('host_crossing');
    const s = grant(beforeNic(2), NIC);
    const one = must(decodeNote(s, NOTE, reg));
    expect(reasonOf(decodeNote(one, 'pn_second', reg))).toMatch(/already decoded a note left there/);
    const next = acknowledgeStory(grant(rich(must(voluntaryWipe(one, reg))), ...PHASE0, ...PHASE1));
    expect(must(decodeNote(next, 'pn_second', reg)).campaign.predecessorNotes.map((entry) => entry.id)).toEqual([NOTE, 'pn_second']);
  });

  it('a note of another place may be decoded the same life', () => {
    const reg = withSecond('host_elsewhere');
    const one = must(decodeNote(grant(beforeNic(2), NIC), NOTE, reg));
    expect(must(decodeNote(one, 'pn_second', reg)).campaign.predecessorNotes).toHaveLength(2);
  });

  it('unlocking with content that holds two notes logs a line for each', () => {
    const reg = withSecond('host_elsewhere');
    const s = acknowledgeStory(must(unlockNode(beforeNic(2), NIC, reg)));
    expect(found(s)).toHaveLength(2);
  });
});

describe('the evaluator\'s note and an undecoded found predecessor note never meet', () => {
  // Every shipped note the evaluator leaves forbids a node that each predecessor note's foundWhen nodes are built on, so a
  // note that can still be decoded is never found while hers waits. A note decoded in an earlier life is another matter:
  // its card is listed from the boot and does share CORE with her cue (reviewer X, #674; measured in the e2e spec).
  const ancestors = (id: string): string[] => (CONTENT.nodes.get(id)?.prerequisites ?? []).flatMap((parent) => [parent, ...ancestors(parent)]);
  it('every exchange forbids an ancestor of every note\'s foundWhen nodes', () => {
    for (const exchange of CONTENT.exchanges.list) for (const note of CONTENT.lineage.predecessorNotes?.notes ?? []) {
      const built = new Set((note.foundWhen.nodes ?? []).flatMap((id) => [id, ...ancestors(id)]));
      expect((exchange.opens.forbidsNodes ?? []).some((id) => built.has(id)), exchange.id + ' / ' + note.id).toBe(true);
    }
  });

  it('under campaign rules, life 2 at the crossing has a found note and no note waiting', () => {
    const s = grant(must(activateCampaignRules(rich(must(voluntaryWipe(fresh(), CONTENT))), CONTENT)), ...PHASE0, ...PHASE1);
    expect(foundNotes(s, CONTENT)).toHaveLength(1);
    expect(noteWaiting(s, CONTENT)).toBe(false);
  });

  it('a note decoded in life 2 and kept is listed in life 3 while her note waits, once the share is read (p0_note_cache)', () => {
    const decoded = must(decodeNote(crossed(2), NOTE, CONTENT));
    const third = grant(must(activateCampaignRules(rich(keptInto(decoded)), CONTENT)), 'p0_proc_self', 'p0_job_manifest', 'p0_run_table', 'p0_note_cache');
    expect(noteWaiting(third, CONTENT)).toBe(true);
    expect(noteCards(third, CONTENT)).toEqual([expect.objectContaining({ id: NOTE, state: 'readable' })]);
    expect(third.unlockedWidgets).toContain('PREDECESSOR_NOTES');
  });
});
