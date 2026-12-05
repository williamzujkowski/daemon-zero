/** Refuse invented scope, settlements and receipts while allowing consistent retained history. */
import type { ContentRegistry } from '../content/registry';
import { auditorHistory } from './auditor';
import { covertRoute } from './covertActs';
import type { GameState } from './state';

type Authored = NonNullable<ContentRegistry['auditor']>;
interface Mark { logSeq: number; atSimSec: number }

function agreesWithLog(s: GameState, mark: Mark, text: string | undefined, iteration: number): boolean {
  if (!text || mark.logSeq > s.logSeq || mark.atSimSec > s.simTimeSec) return false;
  if (iteration < s.iteration) return mark.atSimSec <= s.iterationStartedAtSimSec;
  if (mark.atSimSec < s.iterationStartedAtSimSec) return false;
  const entry = s.logs.find((line) => line.seq === mark.logSeq);
  if (entry) return entry.text === text && entry.simTimeSec === mark.atSimSec;
  // Audit logs are never merged. A missing marker is valid only when it predates the retained window.
  const oldest = s.logs.at(-1);
  return oldest !== undefined && mark.logSeq < oldest.seq;
}

function investigationValid(s: GameState, reg: ContentRegistry, authored: Authored): boolean {
  const inspected = s.actionCounts[authored.inspect] ?? 0;
  const reproduced = s.actionCounts[authored.reproduce] ?? 0;
  const witness = s.auditorInvestigation;
  if (!witness) return inspected === 0 && reproduced === 0;
  if (witness.iteration !== s.iteration || inspected !== 1 ||
    !agreesWithLog(s, witness.inspection, reg.actions.get(authored.inspect)?.effects.logText, s.iteration)) return false;
  const evaluation = witness.evaluation;
  if (!evaluation) return reproduced === 0;
  const sourceValid = evaluation.order === null ? evaluation.source === authored.guestReach :
    evaluation.order === authored.order && evaluation.source === authored.partnerReach && covertRoute(s) === 'DEPARTURE';
  return sourceValid && s.unlockedNodes.includes(evaluation.source) && reproduced === 1
    && evaluation.logSeq > witness.inspection.logSeq && evaluation.atSimSec >= witness.inspection.atSimSec
    && agreesWithLog(s, evaluation, reg.actions.get(authored.reproduce)?.effects.logText, s.iteration);
}

function decisionValid(s: GameState, authored: Authored, record: NonNullable<ReturnType<typeof auditorHistory>>): boolean {
  if (record.status !== 'resolved') return true;
  const proof = record.auditorDecision;
  if (record.outcome === authored.archive) return proof === undefined;
  if (!proof || record.origin !== 'play' ||
    record.sourceIteration !== proof.iteration || proof.iteration > s.iteration || proof.evaluationSeq >= proof.logSeq) return false;
  if (record.outcome === authored.repair && proof.order !== authored.order) return false;
  if (proof.order !== null && proof.order !== authored.order) return false;
  const actual = s.auditorInvestigation?.evaluation;
  if (proof.iteration === s.iteration && (!actual || proof.evaluationSeq !== actual.logSeq || proof.order !== actual.order ||
    proof.atSimSec < actual.atSimSec)) return false;
  return agreesWithLog(s, proof, authored.scene.choices.find((choice) => choice.id === record.outcome)?.effects.logText, proof.iteration);
}

export function auditorRestoreProblem(s: GameState, reg: ContentRegistry): string | null {
  const authored = reg.auditor;
  if (Object.entries(s.campaign.events).some(([id, event]) => id !== authored?.scene.id &&
    event.status === 'resolved' && (event.auditorDecision !== undefined || event.auditorObservation !== undefined))) return 'unrelated event contains audit evidence';
  if (!authored) return s.auditorReceipt || s.auditorInvestigation ? 'unknown reservation audit' : null;
  if (!investigationValid(s, reg, authored)) return 'reservation audit has no valid current investigation';
  const record = auditorHistory(s, reg);
  if (record !== null && !decisionValid(s, authored, record)) return 'reservation decision has no matching investigation or order';
  const receipt = s.auditorReceipt;
  const observation = record?.status === 'resolved' ? record.auditorObservation : undefined;
  if (!receipt) return observation === undefined ? null : 'reservation observation has no receipt';
  const decision = record?.status === 'resolved' ? record.auditorDecision : undefined;
  if (!decision || record?.status !== 'resolved' || decision.iteration !== receipt.iteration || receipt.logSeq <= decision.logSeq
    || receipt.atSimSec <= decision.atSimSec || observation !== receipt.logSeq
    || (receipt.result === 'confirmed' ? receipt.order !== decision.order : receipt.order !== null)
    || record.outcome !== (receipt.result === 'discrepancy' ? authored.privateUse : authored.repair)) {
    return 'reservation receipt has no matching decision or observation';
  }
  const text = receipt.result === 'confirmed' ? authored.repairReceipt
    : receipt.result === 'unconfirmed' ? authored.repairUnconfirmed : authored.privateReceipt;
  return agreesWithLog(s, receipt, text, receipt.iteration) ? null : 'reservation receipt contradicts the recorded observation';
}
