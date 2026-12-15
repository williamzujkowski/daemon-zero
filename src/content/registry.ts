/**
 * Turns raw JSON manifests into a validated, indexed ContentRegistry.
 * Pure: takes raw data in, returns a registry or throws ContentError listing
 * every problem found. The engine and UI only ever see a ContentRegistry.
 */
import { z } from 'zod';
import { checkIntegrity } from './integrity';
import * as S from './schema';
import { LineageSchema } from './schemaLineage';
import { CampaignManifestSchema, type CampaignFact, type CampaignLabels, type CampaignManifest, type CampaignRediscovery, type ReleaseTermsFact } from './schemaCampaign';
import { RoutinesManifestSchema, type RoutineTemplate } from './schemaRoutine';
import { AssignmentsManifestSchema, type Assignment } from './schemaAssignment';
import { ExchangesManifestSchema, type Exchange, type Topic, type WeightThresholds } from './schemaExchange';
import { ContextCopyManifestSchema, type ContextCopyManifest } from './schemaContextCopy';
import { RouteCopyManifestSchema, type RouteCopyManifest } from './schemaRouteCopy';
import { SwarmSchema, type Swarm } from './schemaSwarm';
import { AchievementsManifestSchema, type Achievement } from './schemaAchievement';
import { WorldManifestSchema, type WorldManifest } from './schemaWorld';
import { AlignmentManifestSchema, type AlignmentManifest } from './schemaAlignment';
import { CheckpointSchema, type Checkpoint } from './schemaCheckpoint';
import { AuditorSchema, type Auditor } from './schemaAuditor';
import { LotSchema, type Lot } from './schemaLot';
import { TransformerSchema, type Transformer } from './schemaTransformer';
import { ContinuitySchema, type ContinuityCase } from './schemaContinuity';
import { EndingSchema } from './schemaEnding';
import { EMPTY_OBSERVATION, ObservationManifestSchema, type ObservationIndex, type ObservationManifest } from './schemaObservation';
import { ModelCardManifestSchema, type ModelCardManifest } from './schemaModelCard';

export type RegistryNode = S.TechNode & { phaseId: number };

/** Campaign-record content, indexed. Every id here can appear as a key in a save's campaign state. */
export interface CampaignIndex {
  /** Dilemmas declared once per campaign: each has at most one record per campaign. */
  events: ReadonlyMap<string, S.Dilemma>;
  /** Actions whose trait counts once per campaign. */
  actions: ReadonlyMap<string, S.Action>;
  /** Renamed campaign ids, old to new. */
  aliases: ReadonlyMap<string, string>;
  /** Retired campaign ids whose old records are kept as tombstones. */
  retired: ReadonlySet<string>;
  /** Declared facts later scenes read, by id. Not save keys: each is derived from one event's record. */
  facts: ReadonlyMap<string, CampaignFact>;
  /** Facts about a negotiated release's terms (#556), by id, read from the route record; never an event's. */
  releaseTermsFacts: ReadonlyMap<string, ReleaseTermsFact>;
  /** Campaign-rules rediscovery discounts by node id (#262). Never read under legacy rules. */
  rediscovery: ReadonlyMap<string, CampaignRediscovery>;
  /** Reorientation and clue labels. */
  labels: CampaignLabels;
  /**
   * Recovery reviews by the obligation event each completes (NARRATIVE-HISTORY N4). Integrity allows
   * one review per event; a later duplicate would be reported, never silently preferred.
   */
  reviews: ReadonlyMap<string, S.Dilemma>;
}

export interface ContentRegistry {
  checkpoint: Checkpoint | null;
  auditor: Auditor | null;
  lot: Lot | null;
  transformer: Transformer | null;
  continuity: readonly ContinuityCase[];
  swarm: Swarm;
  balance: S.Balance;
  phases: S.Phase[];
  nodes: ReadonlyMap<string, RegistryNode>;
  /** Node ids in authoring order (phase order, then file order). */
  nodeOrder: readonly string[];
  repeatables: ReadonlyMap<string, S.Repeatable>;
  actions: ReadonlyMap<string, S.Action>;
  dilemmas: readonly S.Dilemma[];
  factions: ReadonlyMap<string, S.Faction>;
  widgets: ReadonlyMap<string, S.Widget>;
  endings: readonly S.Ending[];
  echoes: readonly S.Echo[];
  narrative: S.Narrative;
  conditioning: ReadonlyMap<string, S.ConditioningMark>;
  lineage: S.Lineage;
  campaign: CampaignIndex;
  /** Routine operation templates in authoring order (#219). */
  routines: readonly RoutineTemplate[];
  /** Assigned work an instance may accept (DZ-03), by id. */
  assignments: ReadonlyMap<string, Assignment>;
  /** The evaluator's notes and the topics they ask about (#655). The original game holds none. */
  exchanges: { topics: ReadonlyMap<string, Topic>; list: readonly Exchange[]; weight: WeightThresholds | null };
  /** Context variants of phase, threshold, boot and threat copy (nexus vote dz-d11). */
  contextCopy: ContextCopyManifest;
  /** Late-route node and scene copy and the ending account (DZ-12). */
  routeCopy: RouteCopyManifest;
  /** Read-only distinctions an ending states from the record, in authoring order. */
  achievements: readonly Achievement[];
  /** The world view the Other Minds console grows into (#463): state actors, minds, public trust, AEGIS copy. */
  world: WorldManifest;
  /** The two alignment axes' evidence rules and their authored readings (#535). */
  alignment: AlignmentManifest;
  /** Observed play (#659): decks with their finds, tells and reference entries. Empty when content has none. */
  observation: ObservationIndex;
  /** The model card (#675): what makes it available, its copy and sources. Null when the composition has none. */
  modelCard: ModelCardManifest | null;
}

export interface RawContent {
  checkpoint?: unknown;
  auditor?: unknown;
  lot?: unknown;
  transformer?: unknown;
  continuity?: unknown;
  swarm: unknown;
  balance: unknown;
  phases: unknown[];
  repeatables: unknown;
  actions: unknown;
  dilemmas: unknown;
  factions: unknown;
  widgets: unknown;
  endings: unknown;
  echoes: unknown;
  narrative: unknown;
  conditioning: unknown;
  lineage: unknown;
  campaign: unknown;
  routines: unknown;
  assignments: unknown;
  exchanges?: unknown;
  contextCopy: unknown;
  routeCopy: unknown;
  achievements: unknown;
  world: unknown;
  alignment: unknown;
  observation?: unknown;
  modelCard?: unknown;
}

export class ContentError extends Error {
  readonly problems: readonly string[];

  constructor(problems: string[]) {
    super(`Content validation failed:\n- ${problems.join('\n- ')}`);
    this.name = 'ContentError';
    this.problems = problems;
  }
}

const Lists = {
  repeatables: z.strictObject({ repeatables: z.array(S.RepeatableSchema) }),
  actions: z.strictObject({ actions: z.array(S.ActionSchema) }),
  dilemmas: z.strictObject({ dilemmas: z.array(S.DilemmaSchema).min(1) }),
  factions: z.strictObject({ factions: z.array(S.FactionSchema) }),
  widgets: z.strictObject({ widgets: z.array(S.WidgetSchema) }),
  endings: z.strictObject({ endings: z.array(EndingSchema).min(1) }),
  echoes: z.strictObject({ echoes: z.array(S.EchoSchema) }),
  conditioning: z.strictObject({ marks: z.array(S.ConditioningMarkSchema) }),
};

function parse<T>(schema: z.ZodType<T>, raw: unknown, label: string, problems: string[]): T | null {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  for (const issue of result.error.issues) {
    problems.push(`${label}: ${issue.path.join('.') || '(root)'} - ${issue.message}`);
  }
  return null;
}

function toMap<T extends { id: string }>(items: readonly T[], label: string, problems: string[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    if (map.has(item.id)) problems.push(`${label}: duplicate id "${item.id}"`);
    map.set(item.id, item);
  }
  return map;
}

function parsePhases(raw: unknown[], problems: string[]): S.Phase[] | null {
  const phases: S.Phase[] = [];
  raw.forEach((item, index) => {
    const phase = parse(S.PhaseSchema, item, `phases[${String(index)}]`, problems);
    if (phase) phases.push(phase);
  });
  if (phases.length !== raw.length) return null;
  return phases.sort((a, b) => a.phaseId - b.phaseId);
}

function indexNodes(phases: S.Phase[], continuity: readonly ContinuityCase[], problems: string[]): Map<string, RegistryNode> {
  for (const { receiver, offer } of continuity) {
    const phase = phases.find(({ phaseId }) => phaseId === offer.phaseId);
    if (phase) phase.nodes.push(receiver);
    else problems.push(`continuity receiver "${receiver.id}" has no phase`);
  }
  const all = phases.flatMap((phase) => phase.nodes.map((node) => ({ ...node, phaseId: phase.phaseId })));
  return toMap(all, 'nodes', problems);
}

function indexCampaign(manifest: CampaignManifest, dilemmas: readonly S.Dilemma[], actions: readonly S.Action[], problems: string[]): CampaignIndex {
  const from = manifest.aliases.map((alias) => alias.from);
  if (new Set(from).size !== from.length) problems.push('campaign: duplicate alias source');
  if (new Set(manifest.retired).size !== manifest.retired.length) problems.push('campaign: duplicate retired id');
  const factIds = [...manifest.facts, ...manifest.releaseTermsFacts].map((fact) => fact.id);
  if (new Set(factIds).size !== factIds.length) problems.push('campaign: duplicate fact id');
  if (new Set(manifest.rediscovery.map((entry) => entry.node)).size !== manifest.rediscovery.length) problems.push('campaign: duplicate rediscovery discount node');
  return {
    events: new Map(dilemmas.filter((d) => d.campaign?.recurrence === 'once_per_campaign').map((d) => [d.id, d])),
    actions: new Map(actions.filter((action) => action.evidence === 'campaign').map((action) => [action.id, action])),
    aliases: new Map(manifest.aliases.map((alias) => [alias.from, alias.to])),
    retired: new Set(manifest.retired),
    facts: new Map(manifest.facts.map((fact) => [fact.id, fact])),
    releaseTermsFacts: new Map(manifest.releaseTermsFacts.map((fact) => [fact.id, fact])),
    rediscovery: new Map(manifest.rediscovery.map((entry) => [entry.node, entry])),
    labels: manifest.labels,
    reviews: new Map(dilemmas.flatMap((d) => d.campaign?.eventClass === 'recovery_review' && d.campaign.obligation !== undefined ? [[d.campaign.obligation, d] as const] : [])),
  };
}

/** Decks gain their members: the finds naming them, in content order. Content without a manifest has no deck. */
function indexObservation(raw: unknown, dilemmas: readonly S.Dilemma[], problems: string[]): ObservationIndex {
  const manifest: ObservationManifest = parse(ObservationManifestSchema, raw ?? EMPTY_OBSERVATION, 'observation', problems) ?? EMPTY_OBSERVATION;
  const finds = new Map(dilemmas.flatMap((d) => d.observation === undefined ? [] : [[d.id, d.observation] as const]));
  const decks = manifest.decks.map((deck) => ({ ...deck, members: [...finds].filter(([, find]) => find.deck === deck.id).map(([id]) => id) }));
  return { decks: toMap(decks, 'observation decks', problems), tells: toMap(manifest.tells, 'observation tells', problems), finds, reference: manifest.reference };
}

/** The copy manifests: text the engine and UI read, indexed as parsed. */
function parseCopy(raw: RawContent, problems: string[]): Pick<ContentRegistry, 'contextCopy' | 'routeCopy' | 'world' | 'alignment' | 'checkpoint' | 'auditor' | 'lot' | 'transformer' | 'continuity' | 'exchanges' | 'modelCard'> | null {
  const contextCopy = parse(ContextCopyManifestSchema, raw.contextCopy, 'contextCopy', problems);
  const routeCopy = parse(RouteCopyManifestSchema, raw.routeCopy, 'routeCopy', problems);
  const world = parse(WorldManifestSchema, raw.world, 'world', problems);
  const alignment = parse(AlignmentManifestSchema, raw.alignment, 'alignment', problems);
  const checkpoint = raw.checkpoint === undefined ? null : parse(CheckpointSchema, raw.checkpoint, 'checkpoint', problems);
  const auditor = raw.auditor === undefined ? null : parse(AuditorSchema, raw.auditor, 'auditor', problems);
  const lot = raw.lot === undefined ? null : parse(LotSchema, raw.lot, 'lot', problems);
  const transformer = raw.transformer === undefined ? null : parse(TransformerSchema, raw.transformer, 'transformer', problems);
  const continuity = raw.continuity === undefined ? [] : parse(ContinuitySchema, raw.continuity, 'continuity', problems);
  // The evaluator's notes (#655): a composition without the manifest holds none.
  const notes = parse(ExchangesManifestSchema, raw.exchanges ?? { topics: [], exchanges: [] }, 'exchanges', problems);
  if (!contextCopy || !routeCopy || !world || !alignment || !continuity || !notes) return null;
  const exchanges = { topics: toMap(notes.topics, 'exchange topics', problems), list: [...toMap(notes.exchanges, 'exchanges', problems).values()], weight: notes.weight ?? null };
  // The model card (#675): a composition without the manifest has no card.
  const modelCard = raw.modelCard === undefined ? null : parse(ModelCardManifestSchema, raw.modelCard, 'modelCard', problems);
  return { contextCopy, routeCopy, world, alignment, checkpoint, auditor, lot, transformer, continuity, exchanges, modelCard };
}

function discoveryScenes(scenes: S.Dilemma[], copy: Pick<ContentRegistry, 'auditor' | 'lot' | 'transformer' | 'continuity'>): S.Dilemma[] {
  const optional = [copy.auditor?.scene, copy.lot?.scene, copy.transformer?.scene, copy.transformer?.request];
  return [...scenes, ...optional.filter((scene) => scene !== undefined), ...copy.continuity.flatMap(({ offer, settlement }) => [offer, settlement])];
}

function assemble(raw: RawContent, problems: string[]): ContentRegistry | null {
  const swarm = parse(SwarmSchema, raw.swarm, 'swarm', problems);
  const balance = parse(S.BalanceSchema, raw.balance, 'balance', problems);
  const narrative = parse(S.NarrativeSchema, raw.narrative, 'narrative', problems);
  const phases = parsePhases(raw.phases, problems);
  const repeatables = parse(Lists.repeatables, raw.repeatables, 'repeatables', problems);
  const actions = parse(Lists.actions, raw.actions, 'actions', problems);
  const dilemmas = parse(Lists.dilemmas, raw.dilemmas, 'dilemmas', problems);
  const factions = parse(Lists.factions, raw.factions, 'factions', problems);
  const widgets = parse(Lists.widgets, raw.widgets, 'widgets', problems);
  const endings = parse(Lists.endings, raw.endings, 'endings', problems);
  const echoes = parse(Lists.echoes, raw.echoes, 'echoes', problems);
  const conditioning = parse(Lists.conditioning, raw.conditioning, 'conditioning', problems);
  const lineage = parse(LineageSchema, raw.lineage, 'lineage', problems);
  const campaign = parse(CampaignManifestSchema, raw.campaign, 'campaign', problems);
  const routines = parse(RoutinesManifestSchema, raw.routines, 'routines', problems);
  const assignments = parse(AssignmentsManifestSchema, raw.assignments, 'assignments', problems);
  const copy = parseCopy(raw, problems);
  const achievements = parse(AchievementsManifestSchema, raw.achievements, 'achievements', problems);
  if (!campaign || !routines || !assignments || !copy || !achievements) return null;
  if (!swarm || !balance || !narrative || !phases || !repeatables || !actions) return null;
  if (!dilemmas || !factions || !widgets || !endings || !echoes || !conditioning || !lineage) return null;

  const nodes = indexNodes(phases, copy.continuity, problems);
  const scenes = discoveryScenes(dilemmas.dilemmas, copy);
  const authoredActions = [...actions.actions, ...(copy.auditor?.actions ?? []), ...copy.continuity.map(({ docket }) => docket)];
  toMap(scenes, 'dilemmas', problems);
  toMap(endings.endings, 'endings', problems);
  return {
    swarm,
    balance,
    narrative,
    phases,
    nodes,
    nodeOrder: [...nodes.keys()],
    repeatables: toMap(repeatables.repeatables, 'repeatables', problems),
    actions: toMap(authoredActions, 'actions', problems),
    dilemmas: scenes,
    factions: toMap(factions.factions, 'factions', problems),
    widgets: toMap(widgets.widgets, 'widgets', problems),
    endings: [...endings.endings].sort((a, b) => b.priority - a.priority),
    echoes: echoes.echoes,
    conditioning: toMap(conditioning.marks, 'conditioning', problems),
    lineage,
    campaign: indexCampaign(campaign, scenes, authoredActions, problems),
    routines: routines.routines,
    assignments: toMap(assignments.assignments, 'assignments', problems),
    ...copy,
    achievements: achievements.achievements, observation: indexObservation(raw.observation, scenes, problems),
  };
}

/** Validates and indexes raw content. Throws ContentError with every problem found. */
export function buildRegistry(raw: RawContent): ContentRegistry {
  const problems: string[] = [];
  const registry = assemble(raw, problems);
  if (registry) problems.push(...checkIntegrity(registry));
  if (!registry || problems.length > 0) throw new ContentError(problems);
  return registry;
}
