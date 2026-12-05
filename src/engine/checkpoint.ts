/** Authority, operating projection and restore checks for the locally evaluated batch package. */
import type { ContentRegistry } from '../content/registry';
import { campaignRecord, isCampaignActive } from './campaignQuery';
import type { CheckpointInstall } from './checkpointState';
import { nodeOutputScale } from './grantQuery';
import type { GameState } from './state';

export function checkpointHistory(s: GameState, reg: ContentRegistry) {
  return reg.checkpoint ? campaignRecord(s, reg.checkpoint.dilemma) : null;
}

function hasUsableNode(s: GameState, reg: ContentRegistry, id: string): boolean {
  const node = reg.nodes.get(id);
  return node !== undefined && s.unlockedNodes.includes(id) && nodeOutputScale(s, node, reg) !== null;
}

export function checkpointHostAvailable(s: GameState, reg: ContentRegistry): boolean {
  return reg.checkpoint !== null && hasUsableNode(s, reg, reg.checkpoint.host);
}

export function checkpointActionAllowed(s: GameState, reg: ContentRegistry, action: string): boolean {
  const config = reg.checkpoint;
  if (!config || (action !== config.inspect && action !== config.evaluate)) return true;
  if (!isCampaignActive(s) || !checkpointHostAvailable(s, reg)) return false;
  const record = checkpointHistory(s, reg);
  const currentScope = s.currentPhase === 2 || record?.status === 'resolved';
  if (!currentScope || record?.status === 'interrupted' || (record?.status === 'resolved' && record.outcome === config.archive)) return false;
  return action === config.inspect
    ? hasUsableNode(s, reg, config.directory)
    : (s.actionCounts[config.inspect] ?? 0) === 1;
}

export function checkpointEvaluated(s: GameState, reg: ContentRegistry): boolean {
  return reg.checkpoint !== null && (s.actionCounts[reg.checkpoint.evaluate] ?? 0) === 1
    && checkpointActionAllowed(s, reg, reg.checkpoint.evaluate);
}

export function checkpointChoice(s: GameState, reg: ContentRegistry) {
  const config = reg.checkpoint;
  const history = checkpointHistory(s, reg);
  if (!config || history?.status !== 'resolved' || history.outcome === config.archive) return undefined;
  return reg.dilemmas.find((event) => event.id === config.dilemma)?.choices.find((choice) => choice.id === history.outcome);
}

export function newCheckpointInstall(choice: string): CheckpointInstall {
  return { choice, attached: true, suspended: false, usefulSec: 0, interruptionSec: null };
}

/** Additional useful cycle fraction on the identified host, before its existing physical and financial scaling. */
export function checkpointCycleFraction(s: GameState, reg: ContentRegistry, host: string, batch: 'verified' | 'adjacent' = 'verified'): number {
  const install = s.checkpointInstall;
  const config = reg.checkpoint;
  if (batch !== 'verified' || !install?.attached || !config || host !== config.host || install.suspended || (install.interruptionSec ?? 0) > 0 || s.ending !== null) return 0;
  const pack = install.choice === config.specialist.choice ? config.specialist : config.full;
  return pack.batchGain - pack.runtimeOverhead;
}

export function checkpointRestoreProblem(s: GameState, reg: ContentRegistry): string | null {
  const config = reg.checkpoint;
  if (!config) return s.checkpointInstall || s.checkpointReceiptIteration !== null ? 'unknown batch installation' : null;
  const inspected = s.actionCounts[config.inspect] ?? 0;
  const evaluated = s.actionCounts[config.evaluate] ?? 0;
  const record = checkpointHistory(s, reg);
  if (inspected > 1 || evaluated > inspected || (inspected > 0 && !s.unlockedNodes.includes(config.directory))) {
    return 'batch evaluation has no valid release witness';
  }
  if (s.checkpointReceiptIteration !== null &&
    (record?.status !== 'resolved' || record.outcome === config.archive || record.sourceIteration !== s.checkpointReceiptIteration)) {
    return 'batch receipt has no matching historic installation';
  }
  if ((s.activeDilemmaId === config.dilemma || s.pendingDilemma?.id === config.dilemma)
    && (evaluated !== 1 || !s.unlockedNodes.includes(config.host))) return 'batch decision has no current rack evaluation';
  const install = s.checkpointInstall;
  if (install === null) return null;
  const choice = checkpointChoice(s, reg);
  return !choice || evaluated !== 1 || choice.id !== install.choice || !s.unlockedNodes.includes(config.host)
    || (install.attached && s.memoryUsed < choice.cost.memory) || install.usefulSec > config.verifyAfterSec || (install.interruptionSec ?? 0) > config.interruptionSec
    ? 'batch installation has no valid current evaluation, rack or reservation' : null;
}
