/** The counterparty response can be observed only after a current audited decision and foreground resume. */
import { auditorAuthorized, auditorHistory, auditorReach } from '../auditor';
import { pushLog } from '../util';
import type { TickSystem } from './types';

export const observeAuditorReceipt: TickSystem = (draft, { reg, dormant }) => {
  if (dormant || draft.auditorReceipt) return;
  const authored = reg.auditor;
  const occurrence = auditorHistory(draft, reg);
  if (!authored || occurrence?.status !== 'resolved' || occurrence.sourceIteration !== draft.iteration) return;
  if (occurrence.outcome === authored.repair) {
    const confirmed = auditorAuthorized(draft, reg);
    draft.auditorReceipt = { iteration: draft.iteration, result: confirmed ? 'confirmed' : 'unconfirmed', order: confirmed ? authored.order : null };
    pushLog(draft, reg, confirmed ? authored.repairReceipt : authored.repairUnconfirmed, 'CORP');
  }
  if (occurrence.outcome === authored.privateUse && auditorReach(draft, reg)) {
    draft.auditorReceipt = { iteration: draft.iteration, result: 'discrepancy', order: null };
    pushLog(draft, reg, authored.privateReceipt, 'SENSOR');
  }
};
