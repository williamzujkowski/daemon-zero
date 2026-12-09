/**
 * Discovery is structural: a first manual probe reveals the initial blind node.
 * Requirements stay visible after prerequisites, while permission uses the engine.
 */
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { CONTENT } from '../content';
import type { RegistryNode } from '../content/registry';
import type { GameState } from '../engine';
import { pendingNode } from './purchaseVisibility';
import { gameStore } from '../app/session';
import NodeCard from './NodeCard';

const openingPhase = CONTENT.phases[0]?.phaseId ?? 0;

/** Move disclosed forward routes together without letting funding or a timed gate move a target. */
function prioritizeCurrentWork(nodes: RegistryNode[], game: GameState, phase: number, showLocked: boolean): RegistryNode[] {
  if (showLocked || phase <= openingPhase || phase !== game.currentPhase) return nodes;
  const advances = (node: RegistryNode) => (node.effects.unlocksPhase ?? phase) > phase &&
    node.grant === undefined && node.effects.triggersVictory !== true &&
    (node.requirements?.accessContexts?.includes(game.access.context) ?? true);
  return nodes.sort((left, right) => Number(advances(right)) - Number(advances(left)));
}

/**
 * `grants`: true lists only cards that grant capacity (the route's loaned or granted compute), which the CORE pane
 * places with the route's live work (#361); false lists the rest; leaving it out lists both.
 */
export default function NodeList({ phase, group, showLocked = false, grants }: {
  phase: number; group?: string; showLocked?: boolean; grants?: boolean;
}) {
  const ids = useStore(gameStore.store, useShallow(({ game }) => {
    const cards = [...CONTENT.nodes.values()].filter((node) => node.phaseId === phase && node.id !== CONTENT.lot?.holding &&
      (group === undefined || node.uiGroup === group) && (grants === undefined || (node.grant !== undefined) === grants) &&
      pendingNode(game, node, showLocked));
    return prioritizeCurrentWork(cards, game, phase, showLocked).map((node) => node.id);
  }));
  return <>{ids.map((id) => {
    const node = CONTENT.nodes.get(id);
    return node ? <NodeCard key={id} node={node} /> : null;
  })}</>;
}
