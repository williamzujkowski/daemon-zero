/**
 * Some node purchases can start a dilemma's countdown. Quote the optional reserve before the player commits.
 */
import type { ContentRegistry } from '../content/registry';
import { isCampaignConsumed } from './campaignQuery';
import { excludedByNarrativeHistory } from './narrativeHistory';
import { choiceCost } from './phasePrice';
import type { GameState } from './state';

/** The target is the paid answer alone. The node's separate purchase price still has to be paid. */
export function dilemmaPreparation(s: GameState, nodeId: string, reg: ContentRegistry) {
  if (s.unlockedNodes.includes(nodeId)) return null;
  const scene = reg.dilemmas.find((entry) => entry.preparationChoice !== undefined && entry.trigger.nodes?.[0] === nodeId);
  if (!scene || s.resolvedDilemmas.includes(scene.id) || isCampaignConsumed(s, scene)
    || excludedByNarrativeHistory(s, scene.trigger, reg)) return null;
  const choice = scene.choices.find((entry) => entry.id === scene.preparationChoice);
  return choice === undefined ? null : choiceCost(s, scene, choice, reg);
}
