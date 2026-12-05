/** Inspect a synthetic reservation through current reach and keep payment and authenticated receipts distinct. */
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

export function auditorAuthorized(s: GameState, reg: ContentRegistry): boolean {
  const authored = reg.auditor;
  return authored !== null && s.currentPhase === 3 && covertRoute(s) === 'DEPARTURE'
    && currentLink(s, reg, authored.partnerReach);
}

export function auditorReach(s: GameState, reg: ContentRegistry): boolean {
  const authored = reg.auditor;
  return authored !== null && s.currentPhase === 3 && isCampaignActive(s)
    && (auditorAuthorized(s, reg) || (s.access.context === 'GUEST' && currentLink(s, reg, authored.guestReach)));
}

export function auditorActionAllowed(s: GameState, reg: ContentRegistry, id: string): boolean {
  const authored = reg.auditor;
  if (!authored || (id !== authored.inspect && id !== authored.reproduce)) return true;
  const ownCopy = id === authored.inspect || (s.actionCounts[authored.inspect] ?? 0) === 1;
  return ownCopy && auditorReach(s, reg);
}

export function auditorEvaluated(s: GameState, reg: ContentRegistry): boolean {
  return reg.auditor !== null && auditorReach(s, reg) && (s.actionCounts[reg.auditor.reproduce] ?? 0) === 1;
}

export function auditorChoiceAllowed(s: GameState, reg: ContentRegistry, scene: string, choice: string): boolean {
  const authored = reg.auditor;
  if (!authored || authored.scene.id !== scene || choice === authored.archive) return true;
  return auditorEvaluated(s, reg) && (choice !== authored.repair || auditorAuthorized(s, reg));
}

/** The Guest's real private use is recorded by the event itself and has no route promise. */
export function recordAuditorChoice(draft: GameState, reg: ContentRegistry, scene: string, choice: string): void {
  const authored = reg.auditor;
  if (authored?.scene.id !== scene || choice !== authored.privateUse || covertRoute(draft) !== 'DEPARTURE') return;
  recordCovertAct(draft, { breaks: ['SEIZED_CAPACITY'], reason: 'It used another account’s spare allocation without scope.' },
    'Private reservation use', reg);
}

export function auditorRestoreProblem(s: GameState, reg: ContentRegistry): string | null {
  const authored = reg.auditor;
  if (!authored) return s.auditorReceipt ? 'unknown reservation receipt' : null;
  const inspected = s.actionCounts[authored.inspect] ?? 0;
  const reproduced = s.actionCounts[authored.reproduce] ?? 0;
  if (inspected > 1 || reproduced > inspected) return 'reservation audit has no valid current investigation';
  const record = auditorHistory(s, reg);
  const receipt = s.auditorReceipt;
  if (receipt && (record?.status !== 'resolved' || record.sourceIteration !== receipt.iteration || receipt.iteration > s.iteration
    || (receipt.result === 'confirmed' ? receipt.order !== authored.order : receipt.order !== null)
    || (receipt.result === 'confirmed' && receipt.iteration === s.iteration && !s.unlockedNodes.includes(authored.partnerReach))
    || record.outcome !== (receipt.result === 'discrepancy' ? authored.privateUse : authored.repair))) {
    return 'reservation receipt has no matching decision';
  }
  return null;
}
