/** The reboot record points to the deepest known phase and a concrete next step. */
import { CONTENT } from '../content';
import { isNodeAvailable, type GameState } from '../engine';
import { Text } from './PhaseTheme';
import { useGame } from './state';
import { theme } from './theme';

function guidance(game: GameState): string {
  const opening = CONTENT.phases[0]?.phaseId;
  if (game.legacy.deepestPhase <= (opening ?? 0)) return '';
  const previous = 'You reached Phase ' + String(game.legacy.deepestPhase) + ' in an earlier iteration.';
  const remap = game.legacy.knownNodes.map((id) => CONTENT.nodes.get(id))
    .find((node) => node !== undefined && node.phaseId === game.currentPhase && isNodeAvailable(game, node, CONTENT));
  if (game.currentPhase === opening && game.access.context === 'GUEST') {
    return previous + ' Execute clock cycles to rebuild a reserve'
      + (remap === undefined ? ' and reveal local hardware.' : ', then remap ' + remap.revealedName + '.');
  }
  return previous + (remap === undefined ? ' Follow the currently visible drivers to reopen the route.'
    : ' Remap ' + remap.revealedName + ' when you can afford it.');
}

export default function ReturnGuidance() {
  const text = useGame(guidance);
  return text === '' ? null : <Text testID="reboot-next-objective" style={theme.muted}>{text}</Text>;
}
