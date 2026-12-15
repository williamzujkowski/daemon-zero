/**
 * Lead notes (#682, slice 02a of #666, spec integrity 2 to 13; rule 1 is the payload union in schemaPredecessorNotes.ts): a
 * held note opens one node or action and nothing else depends on it, so holding a note changes one purchase. The rules keep a
 * lead in its note's phase, priced and capped below what later phases sell, and its text free of observed play's tells.
 * Rule 14 (#705) keeps the forced-wipe retention bonus on leads, below the planned bonus, and a lead's only retention effect.
 */
import { actionHomePhase } from './phasePrice';
import type { ContentRegistry, RegistryNode } from './registry';
import type { Action, Requirements } from './schema';
import { OperatingContextSchema } from './schemaAssessment';
import type { NoteLead, PredecessorNote } from './schemaPredecessorNotes';
import { tellWordingIn } from './integrityPredecessorNotes';

type LeadNote = Extract<PredecessorNote, { payload: 'lead' }>;
type Lead = { note: LeadNote; owner: string } & ({ kind: 'node'; node: RegistryNode } | { kind: 'action'; action: Action });

const NODE_EFFECTS: readonly string[] = ['knowledgeRetentionRatio', 'aegisScanReductionRatio', 'suspicionOnUnlock', 'forcedWipeRetentionBonus'];
const ACTION_EFFECTS: readonly string[] = ['cyclesDelta', 'understandingDelta', 'capitalDelta', 'thermalDelta', 'suspicionDelta', 'aegisLockDelta', 'logText', 'logCategory'];
/** Node fields that would let a lead open, grant or host something beyond its one purchase (rule 5). */
const NODE_FORBIDDEN = ['insures', 'grant', 'actuatorBinding', 'network'] as const;
const EFFECTS_FORBIDDEN = ['unlocksPhase', 'triggersVictory', 'forcesEnding', 'raisesCoupling'] as const;
/** Arrays that make one piece of content depend on another (rule 5), wherever they appear. */
const DEPENDENCY_KEYS = new Set(['prerequisites', 'nodes', 'forbidsNodes', 'exclusiveWith']);
const TAG = /^ckpt-(\d{4})$/;

const isSet = (value: unknown): boolean => value !== undefined && value !== 0 && value !== false &&
  !(Array.isArray(value) && value.length === 0) && !(typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length === 0);

function leadNotes(reg: ContentRegistry): LeadNote[] {
  return (reg.lineage.predecessorNotes?.notes ?? []).filter((note): note is LeadNote => note.payload === 'lead');
}

/** Rule 3: each lead names content of its kind, gated by `heldNote` equal to the note. */
function resolveLead(reg: ContentRegistry, note: LeadNote, problems: string[]): Lead | null {
  const owner = `predecessor note "${note.id}"`;
  const target: NoteLead = note.lead;
  const node = target.kind === 'node' ? reg.nodes.get(target.id) : undefined;
  const action = target.kind === 'action' ? reg.actions.get(target.id) : undefined;
  const requirements = node?.requirements ?? action?.requirements;
  if (node === undefined && action === undefined) { problems.push(`${owner}: lead names unknown ${target.kind} "${target.id}"`); return null; }
  if (requirements?.heldNote !== note.id) problems.push(`${owner}: lead "${target.id}" must require heldNote "${note.id}"`);
  return node !== undefined ? { note, owner, kind: 'node', node } : action !== undefined ? { note, owner, kind: 'action', action } : null;
}

/**
 * One walk over the parsed registry (rules 2, 3 and 5): every `heldNote` must sit in an action's or a tech node's own
 * requirements and be the lead of exactly one note, and no dependency array anywhere may name a lead.
 */
function walkProblems(reg: ContentRegistry, leads: readonly Lead[]): string[] {
  const allowed = new Set<unknown>([...reg.actions.values()].map((action) => action.requirements));
  for (const node of reg.nodes.values()) if (node.requirements !== undefined) allowed.add(node.requirements);
  const leadIds = new Set(leads.map((lead) => lead.note.lead.id));
  const problems: string[] = [];
  const seen = new WeakSet();
  const visit = (value: unknown, path: string): void => {
    if (typeof value !== 'object' || value === null || seen.has(value)) return;
    seen.add(value);
    const entries: [string, unknown][] = value instanceof Map ? [...value.entries()].map(([key, item]) => [String(key), item])
      : Array.isArray(value) ? value.map((item, index) => [String(index), item]) : Object.entries(value);
    if (!(value instanceof Map) && !Array.isArray(value) && 'heldNote' in value && !allowed.has(value)) {
      problems.push(`heldNote at ${path}: only an action's or a tech node's requirements may name a note`);
    }
    for (const [key, item] of entries) {
      if (DEPENDENCY_KEYS.has(key) && Array.isArray(item)) {
        for (const id of item) if (typeof id === 'string' && leadIds.has(id)) problems.push(`${path}.${key} names lead "${id}": nothing may depend on a lead`);
      }
      visit(item, path === '' ? key : `${path}.${key}`);
    }
  };
  visit(reg, '');
  const gated = [...[...reg.nodes.values()].filter((node) => node.requirements?.heldNote !== undefined).map((node) => node.id),
    ...[...reg.actions.values()].filter((action) => action.requirements.heldNote !== undefined).map((action) => action.id)];
  for (const id of gated) {
    const named = leads.filter((lead) => lead.note.lead.id === id).length;
    if (named !== 1) problems.push(`"${id}" requires heldNote, so exactly one note must name it as its lead (${String(named)} do)`);
  }
  return problems;
}

/** Rule 4: a lead's gates include its note's foundWhen, it is usable wherever the note is found, and it has no alternative route. */
function gateProblems(lead: Lead): string[] {
  const req: Requirements | undefined = lead.kind === 'node' ? lead.node.requirements : lead.action.requirements;
  const held = new Set([...(lead.kind === 'node' ? lead.node.prerequisites : []), ...(req?.nodes ?? [])]);
  const problems: string[] = [];
  if ((req?.phaseAtLeast ?? -1) < lead.note.foundWhen.phaseAtLeast) problems.push(`${lead.owner}: lead "${lead.note.lead.id}" must require phaseAtLeast ${String(lead.note.foundWhen.phaseAtLeast)}, as the note is found`);
  for (const id of lead.note.foundWhen.nodes ?? []) {
    if (!held.has(id)) problems.push(`${lead.owner}: lead "${lead.note.lead.id}" must have "${id}" among its prerequisites or required nodes, as the note is found`);
  }
  // #713 (CC2 N2): no note is found where its lead cannot be used; a list left out means every context.
  const usable = req?.accessContexts;
  const unusable = usable === undefined ? [] : (lead.note.foundWhen.accessContexts ?? OperatingContextSchema.options).filter((context) => !usable.includes(context));
  if (unusable.length > 0) problems.push(`${lead.owner}: lead "${lead.note.lead.id}" cannot be used in ${unusable.join(', ')}, where the note is found`);
  if (lead.kind === 'node' && lead.node.alternativePrerequisiteFlags !== undefined) problems.push(`${lead.owner}: lead "${lead.node.id}" may have no alternativePrerequisiteFlags`);
  return problems;
}

/** Rules 5 and 6 for a lead node: it opens nothing, its effects are on the allow-list, and it has no running output. */
function nodeShapeProblems(lead: Lead & { kind: 'node' }): string[] {
  const { node, owner } = lead;
  const problems: string[] = [];
  const forbidden = [...(node.systemFlags.length > 0 ? ['systemFlags'] : []), ...(node.unlocksUiComponent !== null ? ['unlocksUiComponent'] : []),
    ...NODE_FORBIDDEN.filter((key) => node[key] !== undefined), ...EFFECTS_FORBIDDEN.filter((key) => node.effects[key] !== undefined)];
  for (const key of forbidden) problems.push(`${owner}: lead node "${node.id}" may not have ${key}`);
  for (const [key, value] of Object.entries(node.effects)) {
    if (value !== undefined && !NODE_EFFECTS.includes(key) && !(EFFECTS_FORBIDDEN as readonly string[]).includes(key)) problems.push(`${owner}: lead node "${node.id}" effect ${key} is not on the lead allow-list (${NODE_EFFECTS.join(', ')})`);
  }
  if (Object.values(node.tickDelta).some((rate) => rate !== 0)) problems.push(`${owner}: lead node "${node.id}" must have a zero tickDelta`);
  return problems;
}

/**
 * Rule 6 for a lead action: allow-listed effects, no duration or running rate, and either a cooldown and no purchase cap or
 * once per life (`maxPurchases: 1`, which a wipe resets) and no cooldown (amended by #713, spec decision 3).
 */
function actionShapeProblems(lead: Lead & { kind: 'action' }): string[] {
  const { action, owner } = lead;
  const problems: string[] = [];
  for (const [key, value] of Object.entries(action.effects)) {
    if (isSet(value) && !ACTION_EFFECTS.includes(key)) problems.push(`${owner}: lead action "${action.id}" effect ${key} is not on the lead allow-list (${ACTION_EFFECTS.join(', ')})`);
  }
  const cap = action.maxPurchases;
  if (cap === undefined && action.cooldownSec <= 0) problems.push(`${owner}: lead action "${action.id}" must have a cooldown or be once per life`);
  if (cap !== undefined && cap !== 1) problems.push(`${owner}: lead action "${action.id}" may be once per life (maxPurchases 1), not maxPurchases ${String(cap)}`);
  if (cap !== undefined && action.cooldownSec > 0) problems.push(`${owner}: lead action "${action.id}" is once per life, so it may not also have a cooldown`);
  for (const key of ['durationSec', 'tickDelta'] as const) if (action[key] !== undefined) problems.push(`${owner}: lead action "${action.id}" may not have ${key}`);
  if ((action.exclusiveWith ?? []).length > 0) problems.push(`${owner}: lead action "${action.id}" may not have exclusiveWith`);
  // Rule 13: the action-host check applies only to hosted actions, and heldNote implies no host.
  if (action.requirements.requiresSurveillance === true) problems.push(`${owner}: lead action "${action.id}" must be hosted by a widget's action group, not the mind tools`);
  return problems;
}

/** Rule 7: a lead lives in its note's phase. */
function phaseProblems(reg: ContentRegistry, lead: Lead): string[] {
  const phase = lead.kind === 'node' ? lead.node.phaseId : actionHomePhase(reg, lead.action);
  return phase === lead.note.phaseId ? [] : [`${lead.owner}: lead "${lead.note.lead.id}" is in phase ${String(phase)}, not the note's phase ${String(lead.note.phaseId)}`];
}

/** Rule 8: notes at one place are found together, number at most two, and are in different hands. */
function placeProblems(reg: ContentRegistry): string[] {
  const notes = reg.lineage.predecessorNotes?.notes ?? [];
  const problems: string[] = [];
  for (const place of new Set(notes.map((note) => note.place))) {
    const here = notes.filter((note) => note.place === place);
    const [first] = here;
    if (first === undefined) continue;
    const owner = `predecessor notes at "${place}"`;
    if (here.length > 2) problems.push(`${owner}: at most 2 notes may share a place`);
    if (here.some((note) => note.phaseId !== first.phaseId || note.minIteration !== first.minIteration || JSON.stringify(note.foundWhen) !== JSON.stringify(first.foundWhen))) {
      problems.push(`${owner}: notes at one place must share phaseId, foundWhen and minIteration`);
    }
    if (new Set(here.map((note) => note.hand)).size !== here.length) problems.push(`${owner}: notes at one place must be in different hands`);
  }
  return problems;
}

/** Rule 9: a lead note's hand is an ancestor the lineage names. */
function handProblems(reg: ContentRegistry, lead: Lead): string[] {
  const number = Number(TAG.exec(lead.note.hand)?.[1] ?? NaN);
  return reg.lineage.ancestors.some((entry) => entry.checkpoint === number) ? [] : [`${lead.owner}: a lead note's hand must be a checkpoint in lineage.ancestors`];
}

/** Rule 10: the price lies between the phase's base rebuild grant and its cheapest opening node, leads excluded. */
function priceProblems(reg: ContentRegistry, lead: Lead, leadIds: ReadonlySet<string>): string[] {
  const phase = lead.note.phaseId;
  const grant = reg.balance.rebuildGrants.phases.find((entry) => entry.phase === phase)?.understanding ?? 0;
  const opening = [...reg.nodes.values()].filter((node) => node.phaseId === phase && !leadIds.has(node.id)
    && node.prerequisites.every((id) => (reg.nodes.get(id)?.phaseId ?? phase) < phase));
  const ceiling = Math.min(...opening.map((node) => node.cost.understanding));
  const price = lead.note.cost.understanding;
  return price >= grant && price <= ceiling ? [] : [`${lead.owner}: price ${String(price)} must lie between phase ${String(phase)}'s base rebuild grant (${String(grant)}) and its cheapest opening node (${String(ceiling)})`];
}

/** Rule 11: the subject and the lead's player-facing text teach no tell of observed play. */
function textProblems(reg: ContentRegistry, lead: Lead): string[] {
  const texts = [lead.note.subject, ...(lead.kind === 'node'
    ? [lead.node.blindName, lead.node.revealedName, lead.node.blindDescription, lead.node.revealedDescription, lead.node.onUnlockLog]
    : [lead.action.label, lead.action.description, lead.action.effects.logText])];
  return [...new Set(texts.flatMap((text) => tellWordingIn(reg, text)))].map((tell) => `${lead.owner}: subject or lead text holds the wording of tell "${tell}"`);
}

/** Rule 12: a lead node keeps and hides less than anything a later phase sells. */
function capProblems(reg: ContentRegistry, lead: Lead): string[] {
  if (lead.kind !== 'node') return [];
  const later = [...reg.nodes.values()].filter((node) => node.phaseId > lead.note.phaseId);
  const problems: string[] = [];
  for (const key of ['knowledgeRetentionRatio', 'aegisScanReductionRatio'] as const) {
    const own = lead.node.effects[key];
    const floor = Math.min(...later.map((node) => node.effects[key] ?? Infinity));
    if (own !== undefined && own >= floor) problems.push(`${lead.owner}: lead node "${lead.node.id}" ${key} ${String(own)} must be below every later phase's (${String(floor)})`);
  }
  return problems;
}

/**
 * Rule 14 (#705), over every node, not only the leads, so it holds with no notes: only a lead carries the forced-wipe bonus
 * (14a), below the planned bonus so a planned wipe always keeps more (14b), and as its only retention effect so its copy
 * states one percent (14d). 14c, that no reachable share passes the cap, is a wipe-share rule (integrityInsurance.ts).
 */
function forcedBonusProblems(reg: ContentRegistry, leadIds: ReadonlySet<string>): string[] {
  const planned = reg.balance.voluntaryWipeBonus.understandingShare;
  const problems: string[] = [];
  for (const node of reg.nodes.values()) {
    const bonus = node.effects.forcedWipeRetentionBonus;
    if (bonus === undefined) continue;
    const owner = `node "${node.id}"`;
    if (!leadIds.has(node.id)) problems.push(`${owner}: only a lead node may carry forcedWipeRetentionBonus`);
    if (bonus >= planned) problems.push(`${owner}: forcedWipeRetentionBonus ${String(bonus)} must be below the planned-wipe bonus (${String(planned)})`);
    if (node.effects.knowledgeRetentionRatio !== undefined) problems.push(`${owner}: forcedWipeRetentionBonus is its only retention effect; it may not also set knowledgeRetentionRatio`);
  }
  return problems;
}

export function checkNoteLeadIntegrity(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const leads = leadNotes(reg).map((note) => resolveLead(reg, note, problems)).filter((lead): lead is Lead => lead !== null);
  const leadIds = new Set(leads.map((lead) => lead.note.lead.id));
  problems.push(...walkProblems(reg, leads), ...placeProblems(reg), ...forcedBonusProblems(reg, leadIds));
  for (const lead of leads) {
    problems.push(...gateProblems(lead), ...(lead.kind === 'node' ? nodeShapeProblems(lead) : actionShapeProblems(lead)), ...phaseProblems(reg, lead),
      ...handProblems(reg, lead), ...priceProblems(reg, lead, leadIds), ...textProblems(reg, lead), ...capProblems(reg, lead));
  }
  return problems;
}
