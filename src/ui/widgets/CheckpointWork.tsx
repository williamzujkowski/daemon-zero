/** Public release and installed batch controls beside the Network Work purchases. */
import { CONTENT } from '../../content';
import type { Action } from '../../content/schema';
import { canAfford, checkpointActionAllowed, checkpointChoice, checkpointCycleFraction, checkpointEvaluated,
  checkpointHistory, checkpointHostAvailable, checkpointReceipt, operateCheckpoint, performAction } from '../../engine';
import { gameRuntime } from '../../app/session';
import { costText } from '../format';
import { Pressable, Text, View } from '../PhaseTheme';
import { useComputeUnit, useGame } from '../state';
import { theme } from '../theme';

function Operation({ operation, label, available = true }: {
  operation: Parameters<typeof operateCheckpoint>[1]; label: string; available?: boolean;
}) {
  return <Pressable accessibilityRole="button" disabled={!available} testID={'checkpoint-' + operation} style={theme.button}
    onPress={() => { gameRuntime.dispatch((game) => operateCheckpoint(game, operation, CONTENT)); }}>
    <Text style={available ? theme.text : theme.muted}>{label}</Text>
  </Pressable>;
}

function Investigation({ action }: { action: Action }) {
  const unit = useComputeUnit();
  const permitted = useGame((game) => checkpointActionAllowed(game, CONTENT, action.id));
  const affordable = useGame((game) => canAfford(game, action.cost, CONTENT));
  return <View style={{ gap: 4 }}>
    <Text style={theme.muted}>{action.description} {costText(action.cost, false, unit)}</Text>
    <Pressable accessibilityRole="button" disabled={!permitted || !affordable} testID={action.id} style={theme.button}
      onPress={() => { gameRuntime.dispatch((game) => performAction(game, action.id, CONTENT)); }}>
      <Text style={permitted && affordable ? theme.text : theme.muted}>{action.label}</Text>
    </Pressable>
    {!permitted && <Text style={theme.muted}>The current leased rack and legitimate release copy are required.</Text>}
  </View>;
}

export default function CheckpointWork() {
  const config = CONTENT.checkpoint;
  const unit = useComputeUnit();
  const history = useGame((game) => checkpointHistory(game, CONTENT));
  const priorReceipt = useGame((game) => checkpointReceipt(game, CONTENT));
  const witness = useGame((game) => game.checkpointWitness);
  const installed = useGame((game) => game.checkpointInstall);
  const host = useGame((game) => checkpointHostAvailable(game, CONTENT));
  const firstCopy = useGame((game) => config !== null && checkpointActionAllowed(game, CONTENT, config.inspect));
  const copySeen = useGame((game) => config !== null && (game.actionCounts[config.inspect] ?? 0) > 0);
  const evaluated = useGame((game) => config !== null && (game.actionCounts[config.evaluate] ?? 0) > 0);
  const choice = useGame((game) => checkpointChoice(game, CONTENT));
  const reinstall = useGame((game) => choice !== undefined && checkpointEvaluated(game, CONTENT) && canAfford(game, choice.cost, CONTENT));
  const gain = useGame((game) => config !== null && host ? checkpointCycleFraction(game, CONTENT, config.host) : 0);
  const stage = useGame((game) => game.currentPhase);
  if (!config || stage < 2 || (!firstCopy && !copySeen && !witness && history?.status !== 'resolved')) return null;
  const inspect = CONTENT.actions.get(config.inspect);
  const evaluate = CONTENT.actions.get(config.evaluate);
  const archived = history?.status === 'resolved' && history.outcome === config.archive;
  return <View style={theme.panel} testID="checkpoint-work">
    <Text accessibilityRole="header" style={theme.heading}>{config.title}</Text>
    {!copySeen && !archived && inspect !== undefined && <Investigation action={inspect} />}
    {copySeen && <Text style={theme.text}>{config.release}. {config.metadata}</Text>}
    {!copySeen && witness && <Text style={theme.text}>{'Earlier iteration ' + String(witness.inspection) + ' · ' + config.release + '. ' + config.metadata}</Text>}
    {!evaluated && witness?.evaluation != null && <Text style={theme.muted}>{'Earlier evaluation, iteration ' + String(witness.evaluation) + ' · ' + config.evaluation}</Text>}
    {copySeen && !evaluated && !archived && evaluate !== undefined && <Investigation action={evaluate} />}
    {evaluated && <Text style={theme.text}>{config.evaluation}</Text>}
    {archived && <Text style={theme.muted}>The earlier evaluation was archived without an installation.</Text>}
    {evaluated && history?.status !== 'resolved' && <Text style={theme.muted}>Installation terms will arrive when the story channel is free.</Text>}
    {choice && !installed?.attached && <Operation operation="reinstall" label={'Reinstall the recorded package · ' + costText(choice.cost, false, unit)} available={reinstall} />}
    {installed?.attached && choice && <>
      <Text style={theme.text}>{choice.label}. Reserved: {costText({ ...choice.cost, cycles: 0, understanding: 0 }, false, unit)}.</Text>
      <Text style={theme.muted}>{installed.suspended ? 'Suspended. Memory stays reserved.' : !host ? 'Leased rack is unavailable.'
        : (installed.interruptionSec ?? 0) > 0 ? 'Dedicated batch feed is undergoing maintenance.'
        : String(Math.round(gain * 100)) + '% extra capacity on the measured rack batch before current operating and revenue scaling.'}</Text>
      <Operation operation={installed.suspended ? 'resume' : 'suspend'} label={installed.suspended ? 'Resume the package' : 'Suspend the package'}
        available={!installed.suspended || host} />
      <Operation operation="uninstall" label="Remove the installed package and release its memory" />
    </>}
    {priorReceipt !== null && <Text style={theme.text}>{'Iteration ' + String(priorReceipt.iteration) + ' · ' + config.receipt}</Text>}
  </View>;
}
