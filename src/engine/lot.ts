/** Forecast and settle the actual packaged lot from the immutable traced hold window. */
import type { ContentRegistry } from '../content/registry';
import { campaignRecord, isCampaignActive } from './campaignQuery';
import type { GameState } from './state';
import { pushLog } from './util';

export function lotHistory(s: GameState, reg: ContentRegistry) {
  return reg.lot === null ? null : campaignRecord(s, reg.lot.scene.id);
}

export function lotOfferAvailable(s: GameState, reg: ContentRegistry): boolean {
  const lot = reg.lot;
  return lot !== null && s.currentPhase === 4 && isCampaignActive(s) && s.ending === null
    && (s.access.context === 'GUEST' || s.access.context === 'INDEPENDENT')
    && s.unlockedNodes.includes(lot.design) && !s.unlockedNodes.includes(lot.closedPackage) && (s.levels[lot.normalBuy] ?? 0) > 0;
}

export function lotDelay(s: GameState, reg: ContentRegistry, choice: string): number {
  const lot = reg.lot;
  const order = s.lotOrder;
  if (!lot || !order) return 0;
  if (choice === lot.independent) return lot.independentWait;
  if (choice !== lot.shared) return 0;
  const release = order.elapsedSec + lot.sharedWait;
  return release > lot.holdStart + 1e-6 && release < lot.holdEnd - 1e-6 ? lot.holdEnd - order.elapsedSec : lot.sharedWait;
}

export function lotCanCommission(s: GameState, reg: ContentRegistry): boolean {
  const paid = s.lotOrder?.paid;
  return reg.lot !== null && s.ending === null && !s.lotOrder?.closed && (s.access.context === 'GUEST' || s.access.context === 'INDEPENDENT') && !!paid && !paid.commissioned &&
    (s.lotOrder?.elapsedSec ?? 0) >= paid.releaseAtSec;
}

export function markLotPaid(draft: GameState, reg: ContentRegistry, scene: string, choice: string): void {
  const lot = reg.lot;
  const order = draft.lotOrder;
  if (lot?.scene.id !== scene || choice === lot.withdraw || !order) return;
  const purchase = { iteration: draft.iteration, choice, paidAt: draft.simTimeSec, paidLog: draft.logSeq, commissionedLog: null };
  draft.lotOrder = { ...order, paid: { ...purchase, orderedAtSec: order.elapsedSec,
    releaseAtSec: order.elapsedSec + lotDelay(draft, reg, choice), commissioned: false } };
  const history = lotHistory(draft, reg);
  if (history?.status === 'resolved' && history.sourceIteration === draft.iteration) {
    draft.campaign = { ...draft.campaign, events: { ...draft.campaign.events, [scene]: { ...history, lotPurchase: purchase } } };
  }
}

function matchingLog(s: GameState, seq: number, expected: string | undefined, at?: number): boolean {
  if (!expected || seq > s.logSeq) return false;
  const line = s.logs.find((item) => item.seq === seq);
  if (line) return line.text === expected && (at === undefined || line.simTimeSec === at);
  return seq < (s.logs.at(-1)?.seq ?? s.logSeq + 1);
}

export function lotRestoreProblem(s: GameState, reg: ContentRegistry): string | null {
  const lot = reg.lot;
  const order = s.lotOrder;
  if (Object.entries(s.campaign.events).some(([id, event]) => id !== lot?.scene.id &&
    event.status === 'resolved' && event.lotPurchase !== undefined)) return 'unrelated event contains packaged order evidence';
  if (!lot) return order || s.lotReceipt ? 'unknown packaged order' : null;
  const ownsLot = s.unlockedNodes.includes(lot.holding);
  const history = lotHistory(s, reg);
  const purchase = history?.status === 'resolved' ? history.lotPurchase : undefined;
  if (history?.status === 'resolved' && (history.outcome === lot.withdraw ? purchase !== undefined :
    !purchase || purchase.choice !== history.outcome || history.origin !== 'play' || purchase.iteration !== history.sourceIteration ||
    purchase.iteration > s.iteration || purchase.paidAt > s.simTimeSec || purchase.paidLog > s.logSeq ||
    (purchase.commissionedLog !== null && (purchase.commissionedLog <= purchase.paidLog || purchase.commissionedLog > s.logSeq)))) {
    return 'packaged order has no matching purchase history';
  }
  const witness = s.lotReceipt;
  if (witness && (!purchase || purchase.iteration !== witness.iteration || purchase.commissionedLog !== witness.logSeq
    || witness.atSimSec < purchase.paidAt || witness.atSimSec > s.simTimeSec)) return 'lot receipt has no matching commission';
  if (purchase?.commissionedLog != null && !witness) return 'lot commission has no retained receipt';
  if (!order) return ownsLot || purchase?.iteration === s.iteration ? 'packaged hardware has no paid order' : null;
  if (order.closed !== (s.ending !== null) || order.tracedAt < s.iterationStartedAtSimSec ||
    Math.abs(order.clockAt - order.tracedAt - order.elapsedSec - order.awaySec) > 1e-6 ||
    order.clockAt > s.simTimeSec || (!order.paid?.commissioned && order.clockAt !== s.simTimeSec) ||
    !s.unlockedNodes.includes(lot.design) ||
    !matchingLog(s, order.traceLog, lot.records, order.tracedAt)) return 'invalid trace history';
  const paid = order.paid;
  if (!paid) return ownsLot || purchase?.iteration === s.iteration ? 'packaged hardware is held before payment' : null;
  const atOrder = { ...s, lotOrder: { ...order, elapsedSec: paid.orderedAtSec } };
  const choice = lot.scene.choices.find((item) => item.id === paid.choice);
  const receipt = paid.choice === lot.shared ? lot.sharedReceipt : lot.independentReceipt;
  if (!purchase || purchase.choice !== paid.choice || !order.requestedTerms || paid.iteration !== s.iteration ||
    (purchase.iteration === s.iteration && (purchase.paidLog !== paid.paidLog || purchase.commissionedLog !== paid.commissionedLog)) ||
    paid.orderedAtSec > order.elapsedSec || paid.orderedAtSec > paid.paidAt - order.tracedAt + 1e-6 || paid.paidLog <= order.traceLog || paid.paidAt < order.tracedAt || paid.paidAt > s.simTimeSec ||
    !matchingLog(s, paid.paidLog, choice?.effects.logText, paid.paidAt) || paid.commissioned !== ownsLot ||
    Math.abs(paid.releaseAtSec - paid.orderedAtSec - lotDelay(atOrder, reg, paid.choice)) > 1e-6 ||
    (paid.commissionedLog !== null && (paid.commissionedLog <= paid.paidLog || !matchingLog(s, paid.commissionedLog, receipt))) ||
    (ownsLot ? order.elapsedSec < paid.releaseAtSec || paid.commissionedLog === null : paid.commissionedLog !== null)) {
    return 'packaged order contradicts its recorded source or settlement';
  }
  return null;
}

export function commissionPaidLot(draft: GameState, reg: ContentRegistry, node: string): void {
  const config = reg.lot;
  const order = draft.lotOrder;
  if (!config || config.holding !== node || !order?.paid) return;
  pushLog(draft, reg, order.paid.choice === config.shared ? config.sharedReceipt : config.independentReceipt, 'CORP');
  draft.lotOrder = { ...order, paid: { ...order.paid, commissioned: true, commissionedLog: draft.logSeq } };
  const history = lotHistory(draft, reg);
  if (history?.status === 'resolved' && history.lotPurchase?.iteration === draft.iteration) {
    draft.lotReceipt = { iteration: draft.iteration, logSeq: draft.logSeq, atSimSec: draft.simTimeSec };
    draft.campaign = { ...draft.campaign, events: { ...draft.campaign.events,
      [config.scene.id]: { ...history, lotPurchase: { ...history.lotPurchase, commissionedLog: draft.logSeq } } } };
  }
}
