/** Track contract performance in foreground time and account for absence without spending it. */
import { transformerDelivery, transformerHoused } from '../transformer';
import { pushLog } from '../util';
import type { TickSystem } from './types';

export const advanceTransformer: TickSystem = (draft, { reg, dt, dormant }) => {
  const agreement = draft.transformer;
  const service = agreement?.service;
  const authored = reg.transformer;
  if (!authored || !agreement || !service) return;
  const delivery = transformerDelivery(draft, reg, dormant);
  const old = service.responseClock;
  const live = dormant ? 0 : dt;
  const responseClock = old === null ? null : { ...old, clockAt: draft.simTimeSec,
    elapsed: old.elapsed + live, away: old.away + (dormant ? dt : 0) };
  const elapsed = responseClock?.elapsed ?? 0;
  const firm = delivery.reserve > 0 ? Math.min(service.firmRemaining, live) : 0;
  const useful = service.mode === 'interruptible' && delivery.delivered > 0
    ? Math.min(Math.max(0, authored.callAfterActiveSec - service.productiveSec), live) : 0;
  const previousProgress = service.operatingClock;
  const operatingClock = { clockAt: draft.simTimeSec, firm: previousProgress.firm + firm, useful: previousProgress.useful + useful,
    idle: previousProgress.idle + Math.max(0, live - firm - useful), away: previousProgress.away + (dormant ? dt : 0) };
  const firmRemaining = Math.max(0, service.firmRemaining - firm);
  const productiveSec = Math.min(authored.callAfterActiveSec, service.productiveSec + useful);
  let { firmReady, requestWitness, curtailedCycles } = service;
  if (service.mode === 'firm' && service.firmRemaining > 0 && firmRemaining === 0) {
    pushLog(draft, reg, authored.firmReadyLog, 'CORP');
    firmReady = { logSeq: draft.logSeq, atSimSec: draft.simTimeSec, text: authored.firmReadyLog };
  }
  if (service.mode === 'interruptible' && !requestWitness && productiveSec >= authored.callAfterActiveSec) {
    pushLog(draft, reg, authored.requestReadyLog, 'CORP');
    requestWitness = { logSeq: draft.logSeq, atSimSec: draft.simTimeSec, text: authored.requestReadyLog };
    draft.transformerSignings = draft.transformerSignings.map((signed) =>
      signed.iteration === draft.iteration ? { ...signed, requestMark: requestWitness } : signed);
  }
  if (service.pausedRemaining > 0 && !service.suspended && transformerHoused(draft, authored)) {
    curtailedCycles += authored.ratedCompute * (delivery.reserve / authored.reserveWatts) * Math.min(live, service.pausedRemaining);
  }
  draft.transformer = { ...agreement, service: { ...service, responseClock, operatingClock, firmReady, requestWitness, curtailedCycles,
    firmRemaining, productiveSec,
    pausedRemaining: service.response === 'honored' && !service.terminated ? Math.max(0, authored.honorSec - elapsed) : 0,
    denialRemaining: service.response === 'refused' ? Math.max(0, authored.denialSec - elapsed) : 0,
  } };
};
