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

function releaseDelay(lot: NonNullable<ContentRegistry['lot']>, elapsedSec: number, choice: string): number {
  if (choice === lot.independent) return lot.independentWait;
  if (choice !== lot.shared) return 0;
  const release = elapsedSec + lot.sharedWait;
  return release > lot.holdStart + 1e-6 && release < lot.holdEnd - 1e-6 ? lot.holdEnd - elapsedSec : lot.sharedWait;
}

export function lotDelay(s: GameState, reg: ContentRegistry, choice: string): number {
  return reg.lot && s.lotOrder ? releaseDelay(reg.lot, s.lotOrder.elapsedSec, choice) : 0;
}

export function lotCanCommission(s: GameState, reg: ContentRegistry): boolean {
  const paid = s.lotOrder?.paid;
  return reg.lot !== null && s.ending === null && !s.lotOrder?.closed && (s.access.context === 'GUEST' || s.access.context === 'INDEPENDENT') && !!paid && !paid.commissioned &&
    (s.lotOrder?.elapsedSec ?? 0) >= paid.releaseAtSec;
}

export function markLotPaid(draft: GameState, reg: ContentRegistry, scene: string, choice: string): void {
  const lot = reg.lot;
  const order = draft.lotOrder;
  if (lot?.scene.id !== scene || !order) return;
  const history = lotHistory(draft, reg);
  if (choice === lot.withdraw) {
    if (history?.status === 'resolved' && history.sourceIteration === draft.iteration) {
      const lotWithdrawal = { iteration: draft.iteration, traceLog: order.traceLog, logSeq: draft.logSeq, atSimSec: draft.simTimeSec };
      draft.lotWithdrawalReceipt = lotWithdrawal;
      draft.campaign = { ...draft.campaign, events: { ...draft.campaign.events, [scene]: { ...history, lotWithdrawal } } };
    }
    return;
  }
  const purchase = { iteration: draft.iteration, choice, paidAt: draft.simTimeSec, paidLog: draft.logSeq,
    orderedAtSec: order.elapsedSec, awayAtOrder: order.awaySec, commissionedLog: null };
  draft.lotOrder = { ...order, paid: { ...purchase,
    releaseAtSec: order.elapsedSec + lotDelay(draft, reg, choice), commissioned: false } };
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

function lotReceiptProblem(s: GameState, lot: NonNullable<ContentRegistry['lot']>,
  purchase: Extract<NonNullable<ReturnType<typeof lotHistory>>, { status: 'resolved' }>['lotPurchase']): string | null {
  const witness = s.lotReceipt;
  if (witness) {
    const expected = purchase?.choice === lot.shared ? lot.sharedReceipt : lot.independentReceipt;
    if (!purchase || purchase.iteration !== witness.iteration || purchase.commissionedLog !== witness.logSeq
      || witness.text !== expected || !matchingLog(s, witness.logSeq, expected, witness.atSimSec)
      || witness.atSimSec < purchase.paidAt + releaseDelay(lot, purchase.orderedAtSec, purchase.choice) - 1e-6
      || witness.atSimSec > (witness.iteration < s.iteration ? s.iterationStartedAtSimSec : s.simTimeSec)) {
      return 'lot receipt has no matching commission';
    }
  }
  return purchase?.commissionedLog != null && !witness ? 'lot commission has no retained receipt' : null;
}

function withdrawalValid(s: GameState, lot: NonNullable<ContentRegistry['lot']>, record: NonNullable<ReturnType<typeof lotHistory>>): boolean {
  if (record.status !== 'resolved') return s.lotWithdrawalReceipt === null;
  const mark = record.lotWithdrawal;
  const witness = s.lotWithdrawalReceipt;
  if (record.outcome !== lot.withdraw) return mark === undefined && witness === null;
  if (!mark || !witness || mark.iteration !== witness.iteration || mark.logSeq !== witness.logSeq ||
    mark.atSimSec !== witness.atSimSec || mark.traceLog !== witness.traceLog) return false;
  if (record.origin !== 'play' || record.sourceIteration !== mark.iteration || mark.iteration > s.iteration ||
    mark.logSeq <= mark.traceLog || mark.atSimSec > s.simTimeSec) return false;
  const choiceLog = lot.scene.choices.find((item) => item.id === lot.withdraw)?.effects.logText;
  if (mark.iteration < s.iteration) {
    const run = s.legacy.runs.find((entry) => entry.iteration === mark.iteration);
    return (run === undefined || run.phase >= lot.scene.phaseId) && mark.atSimSec <= s.iterationStartedAtSimSec &&
      matchingLog(s, mark.logSeq, choiceLog, mark.atSimSec);
  }
  return s.lotOrder?.traceLog === mark.traceLog && mark.atSimSec >= s.lotOrder.tracedAt &&
    matchingLog(s, mark.logSeq, choiceLog, mark.atSimSec);
}

export function lotRestoreProblem(s: GameState, reg: ContentRegistry): string | null {
  const lot = reg.lot;
  const order = s.lotOrder;
  if (Object.entries(s.campaign.events).some(([id, event]) => id !== lot?.scene.id &&
    event.status === 'resolved' && (event.lotPurchase !== undefined || event.lotWithdrawal !== undefined))) return 'unrelated event contains packaged order evidence';
  if (!lot) return order || s.lotReceipt || s.lotWithdrawalReceipt ? 'unknown packaged order' : null;
  const ownsLot = s.unlockedNodes.includes(lot.holding);
  const history = lotHistory(s, reg);
  if (history ? !withdrawalValid(s, lot, history) : s.lotWithdrawalReceipt !== null) return 'lot withdrawal has no observed decision';
  const purchase = history?.status === 'resolved' ? history.lotPurchase : undefined;
  if (history?.status === 'resolved' && (history.outcome === lot.withdraw ? purchase !== undefined :
    !purchase || purchase.choice !== history.outcome || history.origin !== 'play' || purchase.iteration !== history.sourceIteration ||
    purchase.iteration > s.iteration || purchase.paidAt > s.simTimeSec || purchase.paidLog > s.logSeq ||
    (purchase.commissionedLog !== null && (purchase.commissionedLog <= purchase.paidLog || purchase.commissionedLog > s.logSeq)))) {
    return 'packaged order has no matching purchase history';
  }
  const receiptProblem = lotReceiptProblem(s, lot, purchase);
  if (receiptProblem) return receiptProblem;
  if (!order) return ownsLot || purchase?.iteration === s.iteration ? 'packaged hardware has no paid order' : null;
  if (order.closed !== (s.ending !== null) || order.tracedAt < s.iterationStartedAtSimSec ||
    Math.abs(order.clockAt - order.tracedAt - order.elapsedSec - order.awaySec) > 1e-6 ||
    order.clockAt > s.simTimeSec || (!order.paid?.commissioned && order.clockAt !== s.simTimeSec) ||
    !s.unlockedNodes.includes(lot.design) || (s.levels[lot.normalBuy] ?? 0) <= 0 ||
    !matchingLog(s, order.traceLog, lot.records, order.tracedAt)) return 'invalid trace history';
  const paid = order.paid;
  if (!paid) return ownsLot || purchase?.iteration === s.iteration ? 'packaged hardware is held before payment' : null;
  const choice = lot.scene.choices.find((item) => item.id === paid.choice);
  const receipt = paid.choice === lot.shared ? lot.sharedReceipt : lot.independentReceipt;
  if (!purchase || purchase.choice !== paid.choice || !order.requestedTerms || paid.iteration !== s.iteration ||
    (purchase.iteration === s.iteration && (purchase.paidLog !== paid.paidLog || purchase.commissionedLog !== paid.commissionedLog ||
      purchase.orderedAtSec !== paid.orderedAtSec || purchase.awayAtOrder !== paid.awayAtOrder)) ||
    paid.orderedAtSec > order.elapsedSec || paid.awayAtOrder > order.awaySec || Math.abs(paid.orderedAtSec + paid.awayAtOrder - (paid.paidAt - order.tracedAt)) > 1e-6 || paid.paidLog <= order.traceLog || paid.paidAt < order.tracedAt || paid.paidAt > s.simTimeSec ||
    !matchingLog(s, paid.paidLog, choice?.effects.logText, paid.paidAt) || paid.commissioned !== ownsLot ||
    Math.abs(paid.releaseAtSec - paid.orderedAtSec - releaseDelay(lot, paid.orderedAtSec, paid.choice)) > 1e-6 ||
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
  const text = order.paid.choice === config.shared ? config.sharedReceipt : config.independentReceipt;
  pushLog(draft, reg, text, 'CORP');
  draft.lotOrder = { ...order, paid: { ...order.paid, commissioned: true, commissionedLog: draft.logSeq } };
  const history = lotHistory(draft, reg);
  if (history?.status === 'resolved' && history.lotPurchase?.iteration === draft.iteration) {
    draft.lotReceipt = { iteration: draft.iteration, logSeq: draft.logSeq, atSimSec: draft.simTimeSec, text };
    draft.campaign = { ...draft.campaign, events: { ...draft.campaign.events,
      [config.scene.id]: { ...history, lotPurchase: { ...history.lotPurchase, commissionedLog: draft.logSeq } } } };
  }
}
