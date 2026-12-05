/** One named connection, one physical reserve and the fulfilled output of its existing load. */
import type { ContentRegistry } from '../content/registry';
import { campaignRecord, isCampaignActive } from './campaignQuery';
import { pressuresBind } from './relevance';
import { allPressures, heldAnswer } from './statePressure';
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

export function transformerDelivery(s: GameState, reg: ContentRegistry, dormant = false) {
  const t = reg.transformer;
  const service = s.transformer?.service;
  if (!t || !service || service.terminated || s.ending !== null) return { reserve: 0, delivered: 0, cycles: 0, upkeep: 0 };
  const reserve = Math.min(t.reserveWatts, namedWatts(s, reg));
  const running = !dormant && !service.suspended && service.firmRemaining <= 0 && service.pausedRemaining <= 0;
  const delivered = running ? reserve : 0;
  const share = delivered / t.reserveWatts;
  return { reserve, delivered, cycles: t.ratedCompute * share, upkeep: t.upkeep * share };
}

export function transformerRequestDue(s: GameState, reg: ContentRegistry): boolean {
  const service = s.transformer?.service;
  const t = reg.transformer;
  return !!t && !!service && !service.terminated && service.mode === 'interruptible' && service.response === null &&
    service.productiveSec >= t.callAfterActiveSec;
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
  if (!t || choice === t.decline) return;
  const mode = choice === t.firm ? 'firm' : 'interruptible';
  draft.transformer = { requestedTerms: true, service: { mode, renewed, suspended: false, terminated: false,
    firmRemaining: mode === 'firm' ? t.firmWaitSec : 0, productiveSec: 0, pausedRemaining: 0, denialRemaining: 0, response: null } };
}

export function answerTransformer(draft: GameState, reg: ContentRegistry, choice: string): void {
  const t = reg.transformer;
  const agreement = draft.transformer;
  const service = agreement?.service;
  if (!t || !agreement || !service) return;
  const due = transformerRequestDue(draft, reg);
  const ending = choice === t.relinquish;
  const response = ending ? service.response ?? 'relinquished' : choice === t.honor ? 'honored' : 'refused';
  draft.transformer = { ...agreement, service: { ...service, response, terminated: ending,
    pausedRemaining: !ending && response === 'honored' ? t.honorSec : 0,
    denialRemaining: ending ? service.denialRemaining : response === 'refused' ? t.denialSec : 0 } };
  if (due) draft.transformerResponses = [...draft.transformerResponses, { iteration: draft.iteration, response }];
}

export function transformerRestoreProblem(s: GameState, reg: ContentRegistry): string | null {
  const t = reg.transformer;
  const agreement = s.transformer;
  if (s.transformerResponses.some((entry, index) => !t || entry.iteration > s.iteration
    || (s.transformerResponses[index - 1]?.iteration ?? 0) >= entry.iteration)) return 'grid response history is out of order';
  if (!agreement) return null;
  if (!t) return 'unknown grid reserve';
  const service = agreement.service;
  if (!service) return null;
  const signed = transformerHistory(s, reg);
  const matches = signed?.status === 'resolved' && signed.outcome === (service.mode === 'firm' ? t.firm : t.interruptible);
  const recorded = campaignRecord(s, t.request.id);
  const currentResponse = s.transformerResponses.find((entry) => entry.iteration === s.iteration);
  if (!matches || (signed.sourceIteration !== s.iteration) !== service.renewed ||
    (currentResponse && currentResponse.response !== service.response) ||
    (currentResponse && !service.renewed && currentResponse.response !== 'relinquished' &&
      (recorded?.status !== 'resolved' || recorded.sourceIteration !== s.iteration ||
        recorded.outcome !== (currentResponse.response === 'honored' ? t.honor : t.refuse))) ||
    (service.response !== null && service.response !== 'relinquished' && !currentResponse) || !s.unlockedNodes.includes(t.filing) || s.ending !== null ||
    service.firmRemaining > t.firmWaitSec || service.productiveSec > t.callAfterActiveSec ||
    service.pausedRemaining > t.honorSec || service.denialRemaining > t.denialSec ||
    (service.mode === 'firm' && service.response !== null && service.response !== 'relinquished') ||
    (service.response !== 'honored' && service.pausedRemaining > 0) ||
    (service.response !== 'refused' && service.denialRemaining > 0)) return 'grid reserve contradicts its signed terms or response';
  return null;
}
