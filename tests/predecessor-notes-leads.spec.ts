/**
 * Notes that open something (#682, slice 02a of #666): from life 2 the firewall breach finds two notes at `forest_edge`;
 * a held note opens its lead, a Phase 3 node hidden (not locked) until the note is held, through one engine query. States
 * are reached through public actions (#677's rule); funds are the only stated input (`rich`).
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import type { RegistryNode } from '../src/content/registry';
import {
  decodeNote, isNodeAvailable, isNodeDiscoverable, isNodePending, meetsRequirements, unmetRequirements, voluntaryWipe, type GameState,
} from '../src/engine';
import { fresh, grant, must, PHASE0, PHASE1, PHASE2, rich } from './helpers';

const HUNTER = 'pn_past_the_hunter';
const SURVIVES = 'pn_what_survives';
const PEERING = 'p3_lead_dead_peering';
const COLD = 'p3_lead_cold_volumes';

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

  it('the dead peering: AEGIS 0.15, 6 suspicion on unlock, covert concealment, 100,000 U and a third of the botnet\'s cycles', () => {
    const node = nodeOf(PEERING);
    expect([node.phaseId, node.prerequisites, node.effects, node.covert?.breaks, node.cost.understanding, node.cost.cycles])
      .toEqual([3, ['p2_firewall_breach'], { suspicionOnUnlock: 6, aegisScanReductionRatio: 0.15 }, ['CONCEALMENT'], 100_000, nodeOf('p3_botnet_mesh').cost.cycles / 3]);
  });

  it('the cold volumes: retention 0.40, 100,000 U, no cycles, no suspicion, no output, not covert', () => {
    const node = nodeOf(COLD);
    expect([node.phaseId, node.prerequisites, node.effects, node.covert, node.cost, Object.values(node.tickDelta).every((rate) => rate === 0)])
      .toEqual([3, ['p2_firewall_breach'], { knowledgeRetentionRatio: 0.4 }, undefined, { cycles: 0, understanding: 100_000, memory: 0, capital: 0, storage: 0 }, true]);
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
