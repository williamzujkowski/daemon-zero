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
  return reg.lot !== null && s.ending === null && (s.access.context === 'GUEST' || s.access.context === 'INDEPENDENT') && !!paid && !paid.commissioned &&
    (s.lotOrder?.elapsedSec ?? 0) >= paid.releaseAtSec;
}

export function markLotPaid(draft: GameState, reg: ContentRegistry, scene: string, choice: string): void {
  const lot = reg.lot;
  const order = draft.lotOrder;
  if (lot?.scene.id !== scene || choice === lot.withdraw || !order) return;
  draft.lotOrder = { ...order, paid: { choice, orderedAtSec: order.elapsedSec,
    releaseAtSec: order.elapsedSec + lotDelay(draft, reg, choice), commissioned: false } };
}

export function lotRestoreProblem(s: GameState, reg: ContentRegistry): string | null {
  const lot = reg.lot;
  if (!lot) return s.lotOrder ? 'unknown packaged order' : null;
  const order = s.lotOrder;
  const ownsLot = s.unlockedNodes.includes(lot.holding);
  if (!order) return ownsLot ? 'packaged hardware has no paid order' : null;
  const paid = order.paid;
  if (!paid) return ownsLot ? 'packaged hardware is held before payment' : null;
  const history = lotHistory(s, reg);
  const historicChoice = history?.status === 'resolved' ? history.outcome : null;
  const atOrder = { ...s, lotOrder: { ...order, elapsedSec: paid.orderedAtSec } };
  if ((paid.choice !== lot.shared && paid.choice !== lot.independent) || historicChoice !== paid.choice ||
    paid.orderedAtSec > order.elapsedSec || paid.commissioned !== ownsLot ||
    Math.abs(paid.releaseAtSec - paid.orderedAtSec - lotDelay(atOrder, reg, paid.choice)) > 1e-6 ||
    (ownsLot && order.elapsedSec < paid.releaseAtSec)) return 'packaged order contradicts its recorded source or settlement';
  return null;
}

export function commissionPaidLot(draft: GameState, reg: ContentRegistry, node: string): void {
  const config = reg.lot;
  const order = draft.lotOrder;
  if (!config || config.holding !== node || !order?.paid) return;
  draft.lotOrder = { ...order, paid: { ...order.paid, commissioned: true } };
  pushLog(draft, reg, order.paid.choice === config.shared ? config.sharedReceipt : config.independentReceipt, 'CORP');
}
