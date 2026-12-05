/** Bounded audit findings and their currently available authority in Network Work. */
import { CONTENT } from '../../content';
import type { Action } from '../../content/schema';
import { auditorAuthorized, auditorHistory, auditorReach, canAfford, performAction } from '../../engine';
import { gameRuntime } from '../../app/session';
import { costText } from '../format';
import { Pressable, Text, View } from '../PhaseTheme';
import { useComputeUnit, useGame } from '../state';
import { theme } from '../theme';

function Investigation({ action }: { action: Action }) {
  const unit = useComputeUnit();
  const enabled = useGame((game) => auditorReach(game, CONTENT) && canAfford(game, action.cost, CONTENT));
  return <>
    <Text style={theme.muted}>{action.description} {costText(action.cost, false, unit)}</Text>
    <Pressable accessibilityRole="button" disabled={!enabled} testID={action.id} style={theme.button}
      onPress={() => { gameRuntime.dispatch((game) => performAction(game, action.id, CONTENT)); }}>
      <Text style={enabled ? theme.text : theme.muted}>{action.label}</Text>
    </Pressable>
  </>;
}

function recordedOutcome(outcome: string, config: NonNullable<typeof CONTENT.auditor>): string {
  if (outcome === config.repair) return 'The supported finding was shared and one repair was recorded.';
  if (outcome === config.privateUse) return 'One private batch was recorded without scope. No report was submitted.';
  if (outcome === config.archive) return 'The finding was archived without an intervention or report.';
  return 'The details of the recorded choice are unavailable.';
}

export default function AuditorWork() {
  const config = CONTENT.auditor;
  const reached = useGame((game) => auditorReach(game, CONTENT));
  const authorized = useGame((game) => auditorAuthorized(game, CONTENT));
  const receipt = useGame((game) => game.auditorReceipt);
  const history = useGame((game) => auditorHistory(game, CONTENT));
  const inspected = useGame((game) => config !== null && (game.actionCounts[config.inspect] ?? 0) > 0);
  const reproduced = useGame((game) => config !== null && (game.actionCounts[config.reproduce] ?? 0) > 0);
  const phase = useGame((game) => game.currentPhase);
  if (!config || phase < 3 || (!reached && !inspected && !history)) return null;
  const inspect = CONTENT.actions.get(config.inspect);
  const reproduce = CONTENT.actions.get(config.reproduce);
  return <View style={theme.panel} testID="auditor-work">
    <Text accessibilityRole="header" style={theme.heading}>{config.title}</Text>
    <Text style={theme.text}>{config.opening}</Text>
    {reached && !inspected && inspect && <Investigation action={inspect} />}
    {inspected && <Text style={theme.text}>{config.fork}</Text>}
    {inspected && reached && !reproduced && reproduce && <Investigation action={reproduce} />}
    {reproduced && <Text style={theme.text}>{config.finding}</Text>}
    {!reproduced && history?.status === 'resolved' && <Text style={theme.muted}>Earlier recorded finding. {config.finding}</Text>}
    {reproduced && history?.status !== 'resolved' && <Text style={theme.muted}>
      {authorized ? config.partner + ' · ' + config.order + '. ' + config.orderTerms : reached ? 'This instance has no current repair authorization.' : 'The source is currently unavailable. The evaluated finding is still readable.'}
    </Text>}
    {history?.status === 'resolved' && history.sourceIteration !== null && <Text style={theme.muted}>
      {recordedOutcome(history.outcome, config) + ' Recorded in iteration ' + String(history.sourceIteration) + '. Rechecking this finding cannot repeat the earlier intervention.'}
    </Text>}
    {history?.status === 'interrupted' && <Text style={theme.muted}>The offer closed before an intervention.</Text>}
    {receipt && <Text style={theme.text}>{receipt.result === 'confirmed' ? config.repairReceipt
      : receipt.result === 'unconfirmed' ? config.repairUnconfirmed : config.privateReceipt}</Text>}
  </View>;
}
