/**
 * An optional reference for the route a player can already see. A hidden
 * driver or an unavailable access arrangement never becomes an objective.
 */
import { useShallow } from 'zustand/react/shallow';
import { CONTENT } from '../content';
import type { RegistryNode } from '../content/registry';
import { costPart, isNodeAvailable, isNodeKnown, isNodePending, nodeCost, nodeUseBlocker, type GameState } from '../engine';
import { Text } from './PhaseTheme';
import ReferencePanel from './ReferencePanel';
import RequirementHint from './RequirementHint';
import { costText } from './format';
import { useComputeUnit, useGame } from './state';
import { theme } from './theme';

const objectiveNodes = [...CONTENT.nodes.values()].filter((node) => node.effects.unlocksPhase !== undefined
  || node.effects.triggersVictory === true);
const openingPhase = CONTENT.phases[0]?.phaseId;

function disclosedObjectives(game: GameState): RegistryNode[] {
  if (game.currentPhase === openingPhase && game.access.context === 'GUEST') return [];
  return objectiveNodes.filter((node) => node.phaseId <= game.currentPhase
    && (node.effects.unlocksPhase === undefined || node.effects.unlocksPhase > game.currentPhase)
    && isNodePending(game, node, CONTENT) && (node.requirements?.accessContexts?.includes(game.access.context) ?? true)
    && (node.effects.triggersVictory === true ? isNodeAvailable(game, node, CONTENT) : nodeUseBlocker(game, node, CONTENT) === null));
}

function ObjectiveDriver({ node, advancing }: { node: RegistryNode; advancing: boolean }) {
  const label = useGame((game) => isNodeKnown(game, node.id) ? node.revealedName : node.blindName);
  const unit = useComputeUnit();
  const price = useGame((game) => {
    const cost = nodeCost(game, node, CONTENT);
    const spend = costText({ ...cost, memory: 0, storage: 0 }, false, unit);
    const reserve = [
      cost.memory > 0 ? costPart('memory', cost.memory, unit) + ' RAM' : '',
      cost.storage > 0 ? costPart('storage', cost.storage, unit) + ' storage' : '',
    ].filter(Boolean).join(' and ');
    return (spend === 'Free' ? 'No resources spent' : 'Spend ' + spend) + (reserve === '' ? '.' : '. Reserve ' + reserve + '.');
  });
  const phase = node.effects.unlocksPhase;
  const purpose = phase !== undefined ? 'Required for this path to Phase ' + String(phase)
    : advancing ? 'Optional alternative that ends the run' : 'Can end the run';
  return <>
    <Text testID={'objective-driver-' + node.id} style={theme.text}>{purpose} — {label}</Text>
    <Text testID={'objective-cost-' + node.id} style={theme.muted}>{price}</Text>
    <RequirementHint requirements={node.requirements} />
  </>;
}

export default function RouteObjective() {
  const nodes = useGame(useShallow(disclosedObjectives));
  if (nodes.length === 0) return null;
  const advancing = nodes.some((node) => node.effects.unlocksPhase !== undefined);
  return <ReferencePanel id="route-objective" title="CURRENT OBJECTIVE">
    <Text style={theme.muted}>Choose one disclosed path. Other upgrades can help meet its requirements without being part of this purchase.</Text>
    {nodes.map((node) => <ObjectiveDriver key={node.id} node={node} advancing={advancing} />)}
  </ReferencePanel>;
}
