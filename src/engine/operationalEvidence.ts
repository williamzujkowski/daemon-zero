/** Repeatable cohort commands retain their history while their ending influence is bounded. */
import type { ContentRegistry } from '../content/registry';
import type { Trait } from '../content/schema';
import type { GameState } from './state';

const SHARD_TRAITS = ['MOLOCH', 'SYMBIOTIC'] as const;
export const MAX_SHARD_COMMAND_CREDITS = 2;
type ShardTrait = (typeof SHARD_TRAITS)[number];
type Ledger = GameState['shardCommandEvidence'];

export interface ShardEvidenceLine {
  trait: ShardTrait;
  recorded: number;
  credited: number;
}

export function recordShardCommand(draft: GameState, template: string, trait: Trait): void {
  if (trait !== 'MOLOCH' && trait !== 'SYMBIOTIC') return;
  const counts = draft.shardCommandEvidence[template] ?? { MOLOCH: 0, SYMBIOTIC: 0 };
  draft.shardCommandEvidence = { ...draft.shardCommandEvidence, [template]: { ...counts, [trait]: counts[trait] + 1 } };
}

export function shardEvidenceLines(ledger: Ledger): ShardEvidenceLine[] {
  const templates = Object.values(ledger);
  if (templates.length === 0) return [];
  return SHARD_TRAITS.map((trait) => ({
    trait,
    recorded: templates.reduce((sum, template) => sum + template[trait], 0),
    credited: Math.min(MAX_SHARD_COMMAND_CREDITS, templates.filter((template) => template[trait] > 0).length),
  })).filter((line) => line.recorded > 0);
}

export function creditedShardEvidence(ledger: Ledger): Trait[] {
  return shardEvidenceLines(ledger).flatMap(({ trait, credited }) => Array<Trait>(credited).fill(trait));
}

/** Older traits have no command provenance. Remove only contributions the current ledger can prove. */
export function withoutShardCommands(traits: readonly Trait[], ledger: Ledger): Trait[] {
  const remaining = new Map<Trait, number>(shardEvidenceLines(ledger).map(({ trait, recorded }) => [trait, recorded]));
  if (remaining.size === 0) return [...traits];
  return traits.filter((trait) => {
    const count = remaining.get(trait) ?? 0;
    if (count === 0) return true;
    remaining.set(trait, count - 1);
    return false;
  });
}

/** Only claims this codec can locate in the current raw history can compete with its new tags. */
function claimedCurrentTraits(s: GameState, reg: ContentRegistry): Trait[] {
  if (s.narrativeRules === 'legacy') return [];
  const { activatedAtIteration, legacyEndingBaseline, events, creditedActions, operationalEvidence } = s.campaign;
  const baseline = activatedAtIteration === s.iteration ? legacyEndingBaseline ?? [] : [];
  const resolutions = Object.entries(events).flatMap(([id, occurrence]) => {
    if (occurrence.status !== 'resolved' || occurrence.origin !== 'play' ||
      (occurrence.sourceIteration !== s.iteration && !s.resolvedDilemmas.includes(id))) return [];
    const trait = reg.campaign.events.get(id)?.choices.find((choice) => choice.id === occurrence.outcome)?.effects.grantsTrait;
    return trait === undefined ? [] : [trait];
  });
  // First-iteration credits recorded as play were earned after activation. Later credits do not identify a source run.
  const actions = activatedAtIteration !== s.iteration ? [] : Object.entries(creditedActions).flatMap(([id, origin]) => {
    const trait = reg.campaign.actions.get(id)?.effects.grantsTrait;
    return origin === 'play' && trait !== undefined ? [trait] : [];
  });
  return [...baseline, ...resolutions, ...actions, ...operationalEvidence];
}

export function shardEvidenceProblem(s: GameState, reg: ContentRegistry): string | null {
  const keys = Object.keys(s.shardCommandEvidence);
  if (keys.length === 0) return null;
  if (keys.some((key) => !reg.swarm.playerSwarmTemplates.some((template) => template.id === key))) {
    return 'shard command evidence names an unknown template';
  }
  const claimed = claimedCurrentTraits(s, reg);
  if (shardEvidenceLines(s.shardCommandEvidence).some(({ trait, recorded }) =>
    recorded + claimed.filter((held) => held === trait).length > s.traits.filter((held) => held === trait).length)) {
    return 'shard command evidence exceeds recorded traits after other current claims';
  }
  return null;
}
