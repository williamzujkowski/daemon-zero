/** The meter only accrues connection-aware foreground operation. */
import { transformerDelivery } from '../transformer';
import type { TickSystem } from './types';

export const advanceTransformer: TickSystem = (draft, { reg, dt, dormant }) => {
  const agreement = draft.transformer;
  const service = agreement?.service;
  const t = reg.transformer;
  if (dormant || !t || !agreement || !service) return;
  const delivery = transformerDelivery(draft, reg);
  draft.transformer = { ...agreement, service: { ...service,
    firmRemaining: Math.max(0, service.firmRemaining - (delivery.reserve > 0 ? dt : 0)),
    productiveSec: Math.min(t.callAfterActiveSec, service.productiveSec + (delivery.delivered > 0 ? dt : 0)),
    pausedRemaining: Math.max(0, service.pausedRemaining - dt),
    denialRemaining: Math.max(0, service.denialRemaining - dt),
  } };
};
