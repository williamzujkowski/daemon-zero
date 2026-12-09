/** The locality of a paid placement: dated campaign answers and separately commissioned receivers. */
import { ancestrySatisfied } from '../content/ancestry';
import type { ContentRegistry } from '../content/registry';
import { continuityScene, type ContinuityCase } from '../content/schemaContinuity';
import { campaignRecord, isCampaignActive } from './campaignQuery';
import type { CampaignRecord } from './campaignState';
import { followUpPrerequisiteHolds } from './followUp';
import { meetsRequirements } from './query';
import type { GameState } from './state';

function opened(s: GameState, file: ContinuityCase): boolean {
  return s.actionCounts[file.docket.id] === 1;
}

export function continuityDocketOpen(s: GameState, id: string, reg: ContentRegistry): boolean {
  const file = reg.continuity.find(({ docket }) => docket.id === id);
  return file === undefined || (isCampaignActive(s) && campaignRecord(s, file.offer.id) === null
    && followUpPrerequisiteHolds(s, file.offer) && meetsRequirements(s, file.docket.requirements, reg));
}

function hasPortableAuthorization(s: GameState, file: ContinuityCase, iteration: number): boolean {
  const record = campaignRecord(s, file.offer.id);
  return record?.status === 'resolved' && record.origin === 'play' && record.sourceIteration === iteration && record.outcome === file.portable;
}

export function continuityReceiverAllowed(s: GameState, id: string, reg: ContentRegistry): boolean {
  const file = reg.continuity.find(({ receiver }) => receiver.id === id);
  return file === undefined || (opened(s, file) && s.resolvedDilemmas.includes(file.offer.id) && hasPortableAuthorization(s, file, s.iteration));
}

export function continuitySceneOpen(s: GameState, id: string, reg: ContentRegistry): boolean {
  const file = continuityScene(reg.continuity, id);
  if (file === undefined) return true;
  if (!isCampaignActive(s) || !opened(s, file)) return false;
  return id === file.offer.id || (s.unlockedNodes.includes(file.receiver.id) && !s.disabledNodes.includes(file.receiver.id)
    && continuityReceiverAllowed(s, file.receiver.id, reg));
}

function localResolution(s: GameState, id: string, record: CampaignRecord | null): boolean {
  if (record?.status === 'deferred' || (record?.status === 'foreshadowed' && record.sourceIteration !== s.iteration)) return false;
  return s.resolvedDilemmas.includes(id) === (record?.status === 'resolved' && record.sourceIteration === s.iteration);
}

function originalPrecedes(s: GameState, followUp: string, original: string, iteration: number): boolean {
  const prior = campaignRecord(s, original);
  return prior?.status === 'resolved' && prior.origin === 'play' && prior.sourceIteration !== null &&
    (prior.sourceIteration < iteration || (prior.sourceIteration === iteration &&
      (iteration !== s.iteration || s.resolvedDilemmas.indexOf(original) < s.resolvedDilemmas.indexOf(followUp))));
}

function offerProblem(s: GameState, file: ContinuityCase): boolean {
  const record = campaignRecord(s, file.offer.id);
  const iteration = record?.status === 'resolved' ? record.sourceIteration : null;
  if (!localResolution(s, file.offer.id, record)) return true;
  if (record?.sourceIteration === s.iteration && !opened(s, file)) return true;
  if (record?.status !== 'resolved') return false;
  return record.origin !== 'play' || iteration === null || (file.offer.followUp !== undefined &&
    !originalPrecedes(s, file.offer.id, file.offer.followUp.event, iteration));
}

function settlementProblem(s: GameState, file: ContinuityCase): boolean {
  const record = campaignRecord(s, file.settlement.id);
  const iteration = record?.status === 'resolved' ? record.sourceIteration : null;
  if (!localResolution(s, file.settlement.id, record)) return true;
  if (record === null) return false;
  if (!hasPortableAuthorization(s, file, record.sourceIteration ?? -1)) return true;
  if (record.sourceIteration === s.iteration && !s.unlockedNodes.includes(file.receiver.id)) return true;
  return record.status === 'resolved' && (record.origin !== 'play' || iteration === null ||
    !originalPrecedes(s, file.settlement.id, file.offer.id, iteration));
}

/** Case records prove decisions. Even a coherent retained record cannot re-open the player’s receiver. */
export function continuityRestoreProblem(s: GameState, storedNodes: readonly string[], reg: ContentRegistry): string | null {
  for (const file of reg.continuity) {
    const { docket, offer, receiver, settlement } = file;
    const docked = s.actionCounts[docket.id] ?? 0;
    const node = reg.nodes.get(receiver.id);
    const seatHeld = storedNodes.includes(receiver.id);
    const ids = [offer.id, settlement.id];
    const live = ids.includes(s.activeDilemmaId ?? '') || ids.includes(s.pendingDilemma?.id ?? '');
    if (!isCampaignActive(s) && (live || docked > 0 || seatHeld)) return 'save claims a continuity case outside campaign play';
    if (docked > 1 || (docked === 1 && (s.currentPhase < offer.phaseId || !docket.requirements.nodes?.every((id) => storedNodes.includes(id))
      || !followUpPrerequisiteHolds(s, offer)))) {
      return 'save claims a continuity docket without its local source';
    }
    if (s.disabledNodes.includes(receiver.id) || (seatHeld && (!node || !ancestrySatisfied(storedNodes, node, reg)
      || !continuityReceiverAllowed(s, receiver.id, reg)))) {
      return 'save claims a continuity receiver without a local portable authorization';
    }
    if (offerProblem(s, file) || settlementProblem(s, file)) return 'save records a continuity answer without its ordered local or historical evidence';
  }
  return null;
}
