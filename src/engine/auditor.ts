/** Investigate a synthetic reservation within the current route; repair only under a witnessed current order. */
import type { ContentRegistry } from '../content/registry';
import { campaignRecord, isCampaignActive } from './campaignQuery';
import { covertRoute, recordCovertAct } from './covertActs';
import { nodeOutputScale } from './grantQuery';
import type { GameState } from './state';

function currentLink(s: GameState, reg: ContentRegistry, id: string): boolean {
  const link = reg.nodes.get(id);
  return link !== undefined && s.unlockedNodes.includes(id) && nodeOutputScale(s, link, reg) !== null;
}

export function auditorHistory(s: GameState, reg: ContentRegistry) {
  return reg.auditor === null ? null : campaignRecord(s, reg.auditor.scene.id);
}

function auditSource(s: GameState, reg: ContentRegistry): string | null {
  const authored = reg.auditor;
  if (!authored || s.currentPhase !== 3 || !isCampaignActive(s) || s.ending !== null) return null;
  if (covertRoute(s) === 'DEPARTURE' && currentLink(s, reg, authored.partnerReach)) return authored.partnerReach;
  return s.access.context === 'GUEST' && currentLink(s, reg, authored.guestReach) ? authored.guestReach : null;
}

export function auditorAuthorized(s: GameState, reg: ContentRegistry): boolean {
  const authored = reg.auditor;
  const witness = s.auditorInvestigation;
  return authored !== null && witness?.iteration === s.iteration && witness.evaluation?.order === authored.order
    && witness.evaluation.source === authored.partnerReach && auditSource(s, reg) === witness.evaluation.source;
}

export function auditorReach(s: GameState, reg: ContentRegistry): boolean {
  return auditSource(s, reg) !== null;
}

export function auditorActionAllowed(s: GameState, reg: ContentRegistry, id: string): boolean {
  const authored = reg.auditor;
  if (!authored || (id !== authored.inspect && id !== authored.reproduce)) return true;
  const ownCopy = id === authored.inspect || s.auditorInvestigation?.iteration === s.iteration;
  return ownCopy && auditorReach(s, reg);
}

export function recordAuditorInvestigation(draft: GameState, reg: ContentRegistry, id: string): void {
  const authored = reg.auditor;
  if (!authored || (id !== authored.inspect && id !== authored.reproduce)) return;
  const marker = { logSeq: draft.logSeq, atSimSec: draft.simTimeSec };
  if (id === authored.inspect) {
    draft.auditorInvestigation = { iteration: draft.iteration, inspection: marker, evaluation: null };
    return;
  }
  const source = auditSource(draft, reg);
  if (source && draft.auditorInvestigation) {
    draft.auditorInvestigation = { ...draft.auditorInvestigation,
      evaluation: { ...marker, source, order: source === authored.partnerReach ? authored.order : null } };
  }
}

export function auditorEvaluated(s: GameState, reg: ContentRegistry): boolean {
  const witness = s.auditorInvestigation;
  return witness?.iteration === s.iteration && witness.evaluation !== null && auditSource(s, reg) === witness.evaluation.source;
}

export function auditorChoiceAllowed(s: GameState, reg: ContentRegistry, scene: string, choice: string): boolean {
  const authored = reg.auditor;
  if (!authored || authored.scene.id !== scene || choice === authored.archive) return true;
  return auditorEvaluated(s, reg) && (choice !== authored.repair || auditorAuthorized(s, reg));
}

export function recordAuditorChoice(draft: GameState, reg: ContentRegistry, scene: string, choice: string): void {
  const authored = reg.auditor;
  if (!authored || authored.scene.id !== scene || choice === authored.archive) return;
  const event = auditorHistory(draft, reg);
  const evaluation = draft.auditorInvestigation?.evaluation;
  if (event?.status !== 'resolved' || !evaluation) return;
  const decision = { iteration: draft.iteration, logSeq: draft.logSeq, atSimSec: draft.simTimeSec,
    evaluationSeq: evaluation.logSeq, order: evaluation.order };
  draft.campaign = { ...draft.campaign, events: { ...draft.campaign.events, [scene]: { ...event, auditorDecision: decision } } };
  // The Guest's actual private use is in this resolution; no Guest promise or report existed.
  if (choice === authored.privateUse && covertRoute(draft) === 'DEPARTURE') {
    recordCovertAct(draft, { breaks: ['SEIZED_CAPACITY'], reason: 'It used another account’s spare allocation without scope.' },
      'Private reservation use', reg);
  }
}
