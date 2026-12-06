/** One named connection, one physical reserve and the fulfilled output of its existing load. */
import type { ContentRegistry } from '../content/registry';
import { campaignRecord, isCampaignActive } from './campaignQuery';
import { pressuresBind } from './relevance';
import { allPressures, heldAnswer } from './statePressure';
import { pushLog } from './util';
import type { GameState } from './state';

export function transformerHistory(s: GameState, reg: ContentRegistry) {
  return reg.transformer === null ? null : campaignRecord(s, reg.transformer.scene.id);
}

export function transformerOffer(s: GameState, reg: ContentRegistry): boolean {
  const t = reg.transformer;
  return t !== null && s.currentPhase === 4 && isCampaignActive(s) && s.ending === null &&
    (s.access.context === 'GUEST' || s.access.context === 'INDEPENDENT') &&
    s.unlockedNodes.includes(t.filing) && (s.levels[t.provider] ?? 0) > 0 && (s.levels[t.cages] ?? 0) >= t.minCages;
}

function namedWatts(s: GameState, reg: ContentRegistry): number {
  const t = reg.transformer;
  if (!t || (s.levels[t.provider] ?? 0) <= 0) return 0;
  return Math.max(0, reg.repeatables.get(t.provider)?.perLevel.wattsDelta ?? 0);
}

export function transformerHoused(s: GameState, authored: NonNullable<ContentRegistry['transformer']>): boolean {
  return (s.levels[authored.cages] ?? 0) >= authored.minCages;
}

export function transformerDelivery(s: GameState, reg: ContentRegistry, dormant = false) {
  const t = reg.transformer;
  const service = s.transformer?.service;
  if (!t || !service || service.terminated || s.ending !== null) return { reserve: 0, delivered: 0, cycles: 0, upkeep: 0 };
  const reserve = service.sourceRetirement !== null ? 0 : Math.min(t.reserveWatts, namedWatts(s, reg));
  const housed = transformerHoused(s, t);
  const running = housed && !dormant && !service.suspended && service.firmRemaining <= 0 && service.pausedRemaining <= 0;
  const delivered = running ? reserve : 0;
  const share = delivered / t.reserveWatts;
  return { reserve, delivered, cycles: t.ratedCompute * share, upkeep: delivered > 0 ? t.upkeep : 0 };
}

export function transformerRequestDue(s: GameState, reg: ContentRegistry): boolean {
  const service = s.transformer?.service;
  const t = reg.transformer;
  return !!t && !!service && !service.terminated && service.mode === 'interruptible' && service.response === null &&
    service.requestWitness !== null && service.productiveSec >= t.callAfterActiveSec;
}

export function transformerChoiceAllowed(s: GameState, reg: ContentRegistry, scene: string, choice: string): boolean {
  const t = reg.transformer;
  if (!t) return true;
  if (t.scene.id === scene) return choice === t.decline || (s.transformer?.requestedTerms === true && transformerOffer(s, reg));
  if (t.request.id === scene) return transformerRequestDue(s, reg);
  return true;
}

/** The refusal consequence uses the same jurisdiction and exemption as ordinary new filings. */
export function transformerRefusalEnforcement(s: GameState, reg: ContentRegistry): 'binding' | 'exempt' | 'out_of_reach' {
  const pressure = allPressures(reg).find((entry) => entry.pressure.id === reg.transformer?.utilityPressure)?.pressure;
  if (!pressure?.phases.includes(s.currentPhase) || !pressuresBind(s, reg)) return 'out_of_reach';
  return heldAnswer(s, pressure) ? 'exempt' : 'binding';
}

export function signTransformer(draft: GameState, reg: ContentRegistry, choice: string, renewed: boolean): void {
  const t = reg.transformer;
  if (!t) return;
  if (choice === t.decline) {
    const agreement = draft.transformer;
    const original = transformerHistory(draft, reg);
    if (original?.status === 'resolved' && agreement?.termsLog != null && agreement.termsReview) {
      const transformerDecline = { iteration: draft.iteration, termsLog: agreement.termsLog, termsReview: agreement.termsReview,
        logSeq: draft.logSeq, atSimSec: draft.simTimeSec };
      draft.transformerDeclineReceipt = transformerDecline;
      draft.campaign = { ...draft.campaign, events: { ...draft.campaign.events, [t.scene.id]: { ...original, transformerDecline } } };
    }
    return;
  }
  const mode = choice === t.firm ? 'firm' : 'interruptible';
  draft.transformerSignings = [...draft.transformerSignings, { iteration: draft.iteration, mode,
    logSeq: draft.logSeq, sourceEpoch: draft.transformerSourceEpoch, atSimSec: draft.simTimeSec, requestMark: null, answer: null }];
  draft.transformer = { requestedTerms: true, termsLog: draft.transformer?.termsLog ?? null, termsReview: draft.transformer?.termsReview ?? null,
    service: { mode, renewed, signingLog: draft.logSeq, sourceRetirement: null, firmReady: null, requestWitness: null, curtailedCycles: 0,
    operatingClock: { clockAt: draft.simTimeSec, firm: 0, useful: 0, idle: 0, away: 0 },
    suspended: false, terminated: false, firmRemaining: mode === 'firm' ? t.firmWaitSec : 0,
    productiveSec: 0, pausedRemaining: 0, denialRemaining: 0, response: null, responseClock: null } };
}

export function retireTransformerProvider(draft: GameState, reg: ContentRegistry, id: string): void {
  const agreement = draft.transformer;
  if (id === reg.transformer?.provider && (draft.levels[id] ?? 0) === 0 && agreement?.service && !agreement.service.sourceRetirement) {
    const text = draft.logs[0]?.text;
    if (!text) return;
    const sourceRetirement = { logSeq: draft.logSeq, atSimSec: draft.simTimeSec, text };
    draft.transformer = { ...agreement, service: { ...agreement.service, sourceRetirement } };
  }
}

export function answerTransformer(draft: GameState, reg: ContentRegistry, choice: string, witnessed = true): void {
  const t = reg.transformer;
  const agreement = draft.transformer;
  const service = agreement?.service;
  if (!t || !agreement || !service) return;
  const due = witnessed && transformerRequestDue(draft, reg);
  const ending = choice === t.relinquish;
  const response = ending ? service.response ?? 'relinquished' : choice === t.honor ? 'honored' : 'refused';
  const atSimSec = draft.simTimeSec;
  if (due) {
    const effects = t.request.choices.find((entry) => entry.id === choice)?.effects;
    // The modal already wrote this same response before this helper ran.
    if (effects) {
      if (draft.logs[0]?.text !== effects.logText) pushLog(draft, reg, effects.logText, effects.logCategory);
      draft.transformerSignings = draft.transformerSignings.map((signed) =>
        signed.iteration === draft.iteration ? { ...signed, answer: { logSeq: draft.logSeq, atSimSec, response } } : signed);
      draft.transformerResponses = [...draft.transformerResponses, { iteration: draft.iteration, response,
        signingLog: service.signingLog, logSeq: draft.logSeq, atSimSec, text: effects.logText }];
    }
  }
  draft.transformer = { ...agreement, service: { ...service, response, terminated: ending,
    pausedRemaining: !ending && response === 'honored' ? t.honorSec : 0,
    denialRemaining: ending ? service.denialRemaining : response === 'refused' ? t.denialSec : 0,
    responseClock: due ? { atSimSec, clockAt: atSimSec, elapsed: 0, away: 0 } : service.responseClock } };
}
