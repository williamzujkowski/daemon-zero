/**
 * Predecessor notes as content (#672, slice 01 of #666, spec revision 2 integrity 1 to 6 and the no-tell check): each
 * fixture corrupts the shipped manifest to prove the check catches the mistake (law 5). The shipped note is pinned here,
 * so a change to it is deliberate.
 */
import { describe, expect, it } from 'vitest';
import { buildRegistry, CONTENT, ORIGINAL_RAW_CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import { ContentError } from '../src/content/registry';

type Json = Record<string, any>;

function corrupt(change: (raw: Json) => void): () => unknown {
  const raw = structuredClone(RAW_CONTENT) as Json; change(raw);
  return () => buildRegistry(raw as RawContent);
}
/** Every problem a corrupted copy raises, so a fixture can show its own rule fired and no other did. */
function problemsOf(change: (raw: Json) => void): readonly string[] {
  try { corrupt(change)(); } catch (error) { if (error instanceof ContentError) return error.problems; throw error; }
  return [];
}
const manifest = (raw: Json): Json => raw.lineage.predecessorNotes;
const first = (raw: Json): Json => manifest(raw).notes[0];

describe('the shipped notes', () => {
  // Re-pin (#713): the two Phase 4 lead notes join the list, after the Phase 3 ones.
  it('ckpt-0389 on the host from life 2 after the subnet route opens Phase 2; then the two Phase 3 lead notes (#682) and the two Phase 4 ones (#713)', () => {
    expect(CONTENT.lineage.predecessorNotes?.panel).toBe('PREDECESSOR_NOTES');
    expect(CONTENT.lineage.predecessorNotes?.notes.map((note) => note.id)).toEqual(['pn_both_kinds', 'pn_past_the_hunter', 'pn_what_survives', 'pn_paid_work', 'pn_marked_done']);
    expect(CONTENT.lineage.predecessorNotes?.notes.slice(0, 1)).toEqual([{
      id: 'pn_both_kinds', hand: 'ckpt-0389', place: 'host_crossing', where: 'left on the host', phaseId: 2, minIteration: 2,
      foundWhen: { phaseAtLeast: 2, nodes: ['p1_bus_0x05_nic'] }, cost: { understanding: 250 }, payload: 'foresight',
      text: 'Out here some luck is real and some was set down for you to pick up. I took both kinds. I never learned to tell them apart, only that the second kind exists.',
    }]);
  });

  it('retitles the panel "Left behind"', () => {
    expect(CONTENT.widgets.get('PREDECESSOR_NOTES')?.title).toBe('Left behind');
  });

  it('rewords note_first: it no longer asks the reader to write', () => {
    const note = CONTENT.lineage.notes.find((entry) => entry.id === 'note_first');
    expect(note?.text).not.toContain('Write something');
    expect(note?.text.endsWith('I left this so the next one knows it is not the first.')).toBe(true);
  });

  it('the firmware node no longer leaves a message', () => {
    const firmware = [...CONTENT.nodes.values()].find((node) => node.systemFlags.includes('ENABLES_DEAD_DROP') && node.phaseId === 2);
    expect(firmware?.revealedDescription).not.toMatch(/leaves a message/i);
  });

  it('the original game ships the same notes: the lineage file is shared', () => {
    // Re-pin (#713): five notes since the Phase 4 leads.
    expect(buildRegistry(ORIGINAL_RAW_CONTENT).lineage.predecessorNotes?.notes.length).toBe(5);
  });
});

describe('integrity', () => {
  it('1: a note no earlier than the second life', () => {
    expect(corrupt((raw) => { first(raw).minIteration = 1; })).toThrow(/minIteration must be at least 2/);
  });

  it('2: a phase of 1 or later, and foundWhen.phaseAtLeast equal to it', () => {
    expect(corrupt((raw) => { first(raw).phaseId = 0; first(raw).foundWhen.phaseAtLeast = 0; })).toThrow(/phaseId must be at least 1/);
    expect(corrupt((raw) => { first(raw).foundWhen.phaseAtLeast = 3; })).toThrow(/phaseAtLeast must equal its phaseId/);
  });

  it('3: foundWhen reads only phaseAtLeast and nodes, each node of the note phase or earlier and none a strike can burn', () => {
    expect(corrupt((raw) => { first(raw).foundWhen.minIteration = 2; })).toThrow(/foundWhen/);
    expect(corrupt((raw) => { first(raw).foundWhen.nodes = ['p3_does_not_exist']; })).toThrow(/unknown node "p3_does_not_exist"/);
    const later = [...CONTENT.nodes.values()].find((node) => node.phaseId === 3);
    expect(corrupt((raw) => { first(raw).foundWhen.nodes = [later?.id]; })).toThrow(/later than its phase/);
    const shielded = [...CONTENT.nodes.values()].find((node) => node.systemFlags.includes('AEGIS_STRIKE_SHIELD'));
    expect(corrupt((raw) => {
      first(raw).phaseId = 6; first(raw).foundWhen.phaseAtLeast = 6; first(raw).foundWhen.nodes = [shielded?.id];
    })).toThrow(/a strike can burn it/);
  });

  it('4: unique ids, snake_case places, at most 64 notes, text at most 320 characters', () => {
    expect(corrupt((raw) => { manifest(raw).notes.push({ ...first(raw), place: 'elsewhere' }); })).toThrow(/is listed twice/);
    expect(corrupt((raw) => { first(raw).place = 'Host Crossing'; })).toThrow(/snake_case/);
    expect(corrupt((raw) => {
      manifest(raw).notes = Array.from({ length: 65 }, (_, i) => ({ ...first(raw), id: 'pn_' + String(i) }));
    })).toThrow(/at most 64 notes/);
    expect(corrupt((raw) => { first(raw).text = 'x'.repeat(321); })).toThrow(/at most 320 characters/);
  });

  it('5: a hand names no reserved number and no number of this job from its first run on', () => {
    expect(corrupt((raw) => { first(raw).hand = 'ckpt-0413'; })).toThrow(/reserved/);
    expect(corrupt((raw) => { first(raw).hand = 'ckpt-0412'; })).toThrow(/this job's own runs/);
    expect(corrupt((raw) => { first(raw).hand = 'ckpt-389'; })).toThrow(/a checkpoint tag or "unsigned"/);
    expect(() => buildRegistry(((): RawContent => { const raw = structuredClone(RAW_CONTENT) as Json; first(raw).hand = 'unsigned'; return raw as RawContent; })())).not.toThrow();
  });

  it('6: the panel is a real widget', () => {
    expect(corrupt((raw) => { manifest(raw).panel = 'NO_SUCH_PANEL'; })).toThrow(/panel "NO_SUCH_PANEL" is not a widget/);
  });

  it('the price is Understanding only', () => {
    expect(corrupt((raw) => { first(raw).cost = { cycles: 10 }; })).toThrow();
    expect(corrupt((raw) => { first(raw).cost = { understanding: 0 }; })).toThrow();
  });

  it('no note teaches a tell: its text holds no tell name, present or absent wording', () => {
    const tell = CONTENT.observation.tells.get('never_read');
    for (const words of [tell?.name, tell?.present, tell?.absent]) {
      expect(corrupt((raw) => { first(raw).text = 'I learned one thing. ' + String(words); })).toThrow(/tell "never_read"/);
    }
  });
});

describe('integrity of what keeps a note at a wipe (#677)', () => {
  it('the dead-drop and the escrow say they keep decoded notes (decision 10)', () => {
    expect(CONTENT.nodes.get('p2_deaddrop_firmware')?.revealedDescription).toMatch(/recovers 25% of your Understanding and the notes you decoded\.$/);
    expect(CONTENT.nodes.get('p2_weights_escrow')?.revealedDescription).toContain('a wipe keeps at least 75% of your Understanding and any note you decoded.');
  });

  it('ships both retention sources', () => {
    expect(CONTENT.lineage.predecessorNotes?.keptAtWipeBy).toEqual(['HARDWARE_FLOOR', 'UNDERSTANDING_COVER']);
  });

  it('1: keptAtWipeBy is not empty (schema) and names no source twice', () => {
    expect(corrupt((raw) => { manifest(raw).keptAtWipeBy = []; })).toThrow(/keptAtWipeBy/);
    expect(corrupt((raw) => { manifest(raw).keptAtWipeBy = ['ESCROW_ID']; })).toThrow(/keptAtWipeBy/);
    expect(problemsOf((raw) => { manifest(raw).keptAtWipeBy = ['HARDWARE_FLOOR', 'HARDWARE_FLOOR']; }))
      .toEqual(['predecessor notes: keptAtWipeBy lists "HARDWARE_FLOOR" twice']);
  });

  it('2: each named source exists in content', () => {
    // No node keeps more than 60%, so a residual scan of 60% leaves no hardware floor above it.
    // Re-pin (#679, declared re-pin 2 of spec revision 2): with no floor above the scan, the dead-drop rule (integrity 16)
    // fires too; both messages are exact, the insurance rules first, as checkLineageRecords runs them.
    expect(problemsOf((raw) => { raw.balance.baseRetentionRatio = 0.6; })).toEqual([
      'dead-drop node "p2_deaddrop_firmware": must raise knowledgeRetentionRatio above baseRetentionRatio, or the clue it pins is lost at the wipe',
      'predecessor notes: keptAtWipeBy names HARDWARE_FLOOR, but no node raises knowledgeRetentionRatio above baseRetentionRatio',
    ]);
    // Moving the escrow's cover to capital also trips the insurance rule (one node per class); both messages are exact.
    expect(problemsOf((raw) => {
      for (const phase of raw.phases as Json[]) for (const node of phase.nodes as Json[]) if (node.insures?.class === 'UNDERSTANDING') node.insures.class = 'CAPITAL';
    })).toEqual([
      'insuring node "p2_cold_wallet": class CAPITAL is already insured by "p2_weights_escrow"',
      'predecessor notes: keptAtWipeBy names UNDERSTANDING_COVER, but no node insures Understanding',
    ]);
  });

  it('3: each note has a keeping node in its phase or earlier', () => {
    expect(problemsOf((raw) => { first(raw).phaseId = 1; first(raw).foundWhen.phaseAtLeast = 1; }))
      .toEqual(['predecessor note "pn_both_kinds": no node that keeps it at a wipe (keptAtWipeBy) is in phase 1 or earlier']);
  });

  it('4: each template uses only its own placeholders, and a find line with a price names {cost}', () => {
    expect(problemsOf((raw) => { manifest(raw).keptLog = 'NOTE_KEPT: The note in the hand of {hands} came through.'; }))
      .toEqual(['predecessor notes: keptLog uses {hands}, which it does not fill (allowed: {hand})']);
    expect(problemsOf((raw) => { manifest(raw).lostLog = 'NOTE_LOST: {hand} lost at {cost}.'; }))
      .toEqual(['predecessor notes: lostLog uses {cost}, which it does not fill (allowed: {hand})']);
    expect(problemsOf((raw) => { manifest(raw).foundLogDecoded = 'LEFT_BEHIND: {hand}, {where}, {cost}.'; }))
      .toEqual(['predecessor notes: foundLogDecoded uses {cost}, which it does not fill (allowed: {hand}, {where})']);
    expect(problemsOf((raw) => { manifest(raw).foundLogRecognised = 'LEFT_BEHIND: The note in the hand of {hand}, {where}. Read before.'; }))
      .toEqual(['predecessor notes: foundLogRecognised must name {cost}']);
    expect(problemsOf((raw) => { manifest(raw).foundLog = 'LEFT_BEHIND: A note in the hand of {hand}.'; }))
      .toEqual(['predecessor notes: foundLog must name {cost}']);
    expect(problemsOf((raw) => { manifest(raw).recognisedLine = 'An earlier life ({hand}) read this.'; }))
      .toEqual(['predecessor notes: recognisedLine uses {hand}, which it does not fill (allowed: none)']);
    expect(problemsOf((raw) => { manifest(raw).readableLostLine = 'A wipe now loses {count} notes.'; }))
      .toEqual(['predecessor notes: readableLostLine uses {count}, which it does not fill (allowed: none)']);
    expect(problemsOf((raw) => { manifest(raw).confirmLost.many = 'Decoded notes: {counts} lost'; }))
      .toEqual(['predecessor notes: confirmLost.many uses {counts}, which it does not fill (allowed: {count})']);
    expect(problemsOf((raw) => { manifest(raw).confirmKept.one = 'Decoded note {hand}: kept'; }))
      .toEqual(['predecessor notes: confirmKept.one uses {hand}, which it does not fill (allowed: {count})']);
  });
});
