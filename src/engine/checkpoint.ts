/** Authority, operating projection and restore checks for the locally evaluated batch package. */
import type { ContentRegistry } from '../content/registry';
import { campaignRecord, isCampaignActive } from './campaignQuery';
import { occupiedMemory, type CheckpointInstall } from './checkpointState';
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
    ? hasUsableNode(s, reg, config.directory) && s.unlockedNodes.some((id) =>
      reg.nodes.get(id)?.systemFlags.includes('NETWORK_ACCESS') === true && hasUsableNode(s, reg, id))
    : (s.actionCounts[config.inspect] ?? 0) === 1;
}

export function checkpointEvaluated(s: GameState, reg: ContentRegistry): boolean {
  return reg.checkpoint !== null && (s.actionCounts[reg.checkpoint.evaluate] ?? 0) === 1
    && checkpointActionAllowed(s, reg, reg.checkpoint.evaluate);
}

export function checkpointReceipt(s: GameState, reg: ContentRegistry) {
  const record = checkpointHistory(s, reg);
  return record?.status === 'resolved' ? record.checkpointVerification ?? null : null;
}

export function checkpointChoice(s: GameState, reg: ContentRegistry) {
  const config = reg.checkpoint;
  const history = checkpointHistory(s, reg);
  if (!config || history?.status !== 'resolved' || history.outcome === config.archive) return undefined;
  return reg.dilemmas.find((event) => event.id === config.dilemma)?.choices.find((choice) => choice.id === history.outcome);
}

export function newCheckpointInstall(choice: string, reservedBytes: number): CheckpointInstall {
  return { choice, attached: true, reservedBytes, suspended: false, usefulSec: 0, interruptionSec: null };
}

/** Additional useful cycle fraction on the identified host, before its existing physical and financial scaling. */
export function checkpointCycleFraction(s: GameState, reg: ContentRegistry, host: string, batch: 'verified' | 'adjacent' = 'verified'): number {
  const install = s.checkpointInstall;
  const config = reg.checkpoint;
  if (batch !== 'verified' || !install?.attached || !config || host !== config.host || install.suspended || (install.interruptionSec ?? 0) > 0 || s.ending !== null) return 0;
  const pack = install.choice === config.specialist.choice ? config.specialist : config.full;
  return pack.batchGain - pack.runtimeOverhead;
}

function witnessProblem(s: GameState, inspected: number, evaluated: number): boolean {
  const witness = s.checkpointWitness;
  if (!witness) return inspected > 0 || evaluated > 0;
  const { inspection, evaluation, lastInspection, lastEvaluation } = witness;
  return inspection > lastInspection || lastInspection > s.iteration
    || ((lastInspection === s.iteration) !== (inspected === 1))
    || ((lastEvaluation === s.iteration) !== (evaluated === 1))
    || (evaluation === null ? lastEvaluation !== null : lastEvaluation === null ||
      evaluation < inspection || evaluation > lastEvaluation || lastEvaluation > lastInspection);
}

function verificationProblem(s: GameState, reg: ContentRegistry): boolean {
  for (const [id, record] of Object.entries(s.campaign.events)) {
    if (record.status !== 'resolved' || record.checkpointVerification === undefined) continue;
    const proof = record.checkpointVerification;
    const config = reg.checkpoint;
    const witness = s.checkpointWitness;
    const retained = witness?.completionLog;
    const log = s.logs.find((entry) => entry.seq === proof.loggedAt);
    if (!config || id !== config.dilemma || record.outcome === config.archive || record.sourceIteration !== proof.iteration ||
      proof.iteration > s.iteration ||
      witness?.evaluation == null || witness.evaluation > proof.iteration || proof.usefulSec !== config.verifyAfterSec ||
      proof.interruptedSec !== config.interruptionSec || !retained || retained.seq !== proof.loggedAt || proof.loggedAt > s.logSeq
      || retained.text !== config.receipt || retained.atSimSec > s.simTimeSec || (log && (log.text !== retained.text || log.simTimeSec !== retained.atSimSec)) ||
      (proof.iteration === s.iteration && s.ending === null && s.checkpointInstall?.interruptionSec !== 0)) return true;
  }
  return s.checkpointWitness?.completionLog != null && checkpointReceipt(s, reg) === null;
}

export function checkpointRestoreProblem(s: GameState, reg: ContentRegistry): string | null {
  if (verificationProblem(s, reg)) return 'batch receipt has no matching completed verification';
  const config = reg.checkpoint;
  if (!config) return s.checkpointInstall || s.checkpointWitness ? 'unknown batch installation' : null;
  const inspected = s.actionCounts[config.inspect] ?? 0;
  const evaluated = s.actionCounts[config.evaluate] ?? 0;
  if (inspected > 1 || evaluated > inspected || (inspected > 0 && !s.unlockedNodes.includes(config.directory)) ||
    witnessProblem(s, inspected, evaluated)) return 'batch evaluation has no valid release witness';
  if ((s.activeDilemmaId === config.dilemma || s.pendingDilemma?.id === config.dilemma)
    && (evaluated !== 1 || !s.unlockedNodes.includes(config.host))) return 'batch decision has no current rack evaluation';
  const install = s.checkpointInstall;
  if (install === null) return null;
  const choice = checkpointChoice(s, reg);
  return s.ending !== null || !choice || evaluated !== 1 || choice.id !== install.choice || !s.unlockedNodes.includes(config.host)
    || install.reservedBytes !== (install.attached ? choice.cost.memory : 0) || (install.attached && occupiedMemory(s) > s.memoryCap)
    || install.usefulSec > config.verifyAfterSec || (install.interruptionSec !== null &&
      (install.usefulSec !== config.verifyAfterSec || install.interruptionSec > config.interruptionSec))
    ? 'batch installation has no valid current evaluation, rack or reservation' : null;
}

export function recordCheckpointWitness(draft: GameState, reg: ContentRegistry, action: string): void {
  const config = reg.checkpoint;
  const witness = draft.checkpointWitness;
  if (config?.inspect === action) {
    draft.checkpointWitness = witness ? { ...witness, lastInspection: draft.iteration }
      : { inspection: draft.iteration, evaluation: null, lastInspection: draft.iteration, lastEvaluation: null, completionLog: null };
  }
  if (config?.evaluate === action && witness) {
    draft.checkpointWitness = { ...witness, evaluation: witness.evaluation ?? draft.iteration, lastEvaluation: draft.iteration };
  }
}
