/** The counterparty response can be observed only after a current audited decision and foreground resume. */
import { auditorAuthorized, auditorHistory, auditorReach } from '../auditor';
import type { AuditorReceipt } from '../auditorState';
import { pushLog } from '../util';
import type { TickSystem } from './types';

export const observeAuditorReceipt: TickSystem = (draft, { reg, dormant }) => {
  if (dormant || draft.auditorReceipt) return;
  const authored = reg.auditor;
  const occurrence = auditorHistory(draft, reg);
  if (!authored || occurrence?.status !== 'resolved' || occurrence.sourceIteration !== draft.iteration) return;

  if (!occurrence.auditorDecision) return;
  let result: AuditorReceipt['result'];
  if (occurrence.outcome === authored.repair) result = auditorAuthorized(draft, reg) ? 'confirmed' : 'unconfirmed';
  else if (occurrence.outcome === authored.privateUse && auditorReach(draft, reg)) result = 'discrepancy';
  else return;
  const text = result === 'confirmed' ? authored.repairReceipt : result === 'unconfirmed' ? authored.repairUnconfirmed : authored.privateReceipt;
  pushLog(draft, reg, text, result === 'discrepancy' ? 'SENSOR' : 'CORP');
  draft.auditorReceipt = { iteration: draft.iteration, result, order: result === 'confirmed' ? authored.order : null,
    logSeq: draft.logSeq, atSimSec: draft.simTimeSec };
  draft.campaign = { ...draft.campaign, events: { ...draft.campaign.events,
    [authored.scene.id]: { ...occurrence, auditorObservation: draft.logSeq } } };
};
