/** Track contract performance in foreground time and account for absence without spending it. */
import { transformerDelivery } from '../transformer';
import type { TickSystem } from './types';

export const advanceTransformer: TickSystem = (draft, { reg, dt, dormant }) => {
  const agreement = draft.transformer;
  const service = agreement?.service;
  const authored = reg.transformer;
  if (!authored || !agreement || !service) return;
  const delivery = transformerDelivery(draft, reg, dormant);
  const old = service.responseClock;
  const responseClock = old === null ? null : { ...old, clockAt: draft.simTimeSec,
    elapsed: old.elapsed + (dormant ? 0 : dt), away: old.away + (dormant ? dt : 0) };
  const elapsed = responseClock?.elapsed ?? 0;
  draft.transformer = { ...agreement, service: { ...service, responseClock,
    firmRemaining: Math.max(0, service.firmRemaining - (!dormant && delivery.reserve > 0 ? dt : 0)),
    productiveSec: Math.min(authored.callAfterActiveSec, service.productiveSec + (delivery.delivered > 0 ? dt : 0)),
    pausedRemaining: service.response === 'honored' && !service.terminated ? Math.max(0, authored.honorSec - elapsed) : 0,
    denialRemaining: service.response === 'refused' ? Math.max(0, authored.denialSec - elapsed) : 0,
  } };
};
