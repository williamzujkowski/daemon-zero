/**
 * Lead integrity rule 15 (#713, spec revision 2 decision 4): a lead action is bound to its note's phase by that phase's exits,
 * read from data alone (a node whose `effects.unlocksPhase` is above the phase). Its once-per-life sum stays below the price
 * of the way out, and no exit can be lost to a strike, which would reopen a lead the exit closed.
 */
import type { ContentRegistry, RegistryNode } from './registry';
import type { PredecessorNote } from './schemaPredecessorNotes';

type LeadNote = Extract<PredecessorNote, { payload: 'lead' }>;
const SHIELD = 'AEGIS_STRIKE_SHIELD';
/** Each positive delta rule 15b caps, with the cost it is measured against. */
const CAPPED = [['capitalDelta', 'capital'], ['cyclesDelta', 'cycles'], ['understandingDelta', 'understanding']] as const;

/**
 * The nodes that leave `phase`: bought in it or earlier, opening a later phase. Earlier phases count (CC2 N4), because the
 * lawful charter goes from Phase 2 to Phase 4 and so leaves Phase 3 without passing through it.
 */
export function exitsOf(reg: ContentRegistry, phase: number): RegistryNode[] {
  return [...reg.nodes.values()].filter((node) => node.phaseId <= phase && (node.effects.unlocksPhase ?? -1) > phase);
}

/** The cap on a positive delta: half the lowest price in that resource among the phase's own exits, 0 if none prices it. */
function capOf(reg: ContentRegistry, phase: number, resource: (typeof CAPPED)[number][1]): number {
  const prices = exitsOf(reg, phase).filter((node) => node.phaseId === phase).map((node) => node.cost[resource]).filter((price) => price > 0);
  return prices.length === 0 ? 0 : Math.min(...prices) / 2;
}

/** Rules 15a and 15b for one lead action. */
function actionProblems(reg: ContentRegistry, note: LeadNote): string[] {
  const action = reg.actions.get(note.lead.id);
  if (action === undefined) return [];
  const owner = `predecessor note "${note.id}": lead action "${action.id}"`;
  const forbidden = action.requirements.forbidsNodes ?? [];
  const problems = exitsOf(reg, note.phaseId).filter((exit) => !forbidden.includes(exit.id))
    .map((exit) => `${owner} must forbid "${exit.id}": owning it leaves phase ${String(note.phaseId)}, so the lead stays in its phase`);
  for (const [key, resource] of CAPPED) {
    const delta = action.effects[key];
    const cap = capOf(reg, note.phaseId, resource);
    if (delta > cap) problems.push(`${owner} ${key} ${String(delta)} is above half of phase ${String(note.phaseId)}'s cheapest exit in that resource (cap ${String(cap)})`);
  }
  return problems;
}

export function checkNoteLeadExitIntegrity(reg: ContentRegistry): string[] {
  const notes = (reg.lineage.predecessorNotes?.notes ?? [])
    .filter((note): note is LeadNote => note.payload === 'lead' && note.lead.kind === 'action');
  const problems = notes.flatMap((note) => actionProblems(reg, note));
  // Rule 15c: a strike takes back a shield node (systems/threats.ts), the only way an owned node stops being owned in a life.
  for (const phase of new Set(notes.map((note) => note.phaseId))) {
    for (const exit of exitsOf(reg, phase).filter((node) => node.systemFlags.includes(SHIELD))) {
      problems.push(`exit "${exit.id}" of phase ${String(phase)} may not carry ${SHIELD}: a strike would take it back and reopen the lead actions it closes`);
    }
  }
  return problems;
}
