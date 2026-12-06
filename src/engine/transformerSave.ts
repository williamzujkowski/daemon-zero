/** Validate that a dated response belongs to an actual current or preceding signed contract. */
import type { ContentRegistry } from '../content/registry';
import { campaignRecord } from './campaignQuery';
import { transformerHistory } from './transformer';
import { fmt } from './util';
import type { GameState } from './state';

type Authored = NonNullable<ContentRegistry['transformer']>;
type Signing = GameState['transformerSignings'][number];
type Response = GameState['transformerResponses'][number];
type Service = NonNullable<NonNullable<GameState['transformer']>['service']>;
type Mark = Pick<Signing, 'iteration' | 'logSeq' | 'atSimSec'>;
type TermsReview = NonNullable<NonNullable<GameState['transformer']>['termsReview']>;

function matchesLog(s: GameState, mark: Mark, text: string | undefined): boolean {
  if (!text || mark.logSeq > s.logSeq || mark.iteration > s.iteration || mark.atSimSec > s.simTimeSec) return false;
  if (mark.iteration < s.iteration ? mark.atSimSec > s.iterationStartedAtSimSec : mark.atSimSec < s.iterationStartedAtSimSec) return false;
  const log = s.logs.find((line) => line.seq === mark.logSeq);
  if (log) return log.text === text && log.simTimeSec === mark.atSimSec;
  return mark.logSeq < (s.logs.at(-1)?.seq ?? 0);
}

function matchesTermsReview(s: GameState, authored: Authored, review: TermsReview, mark: Mark): boolean {
  if (review.logSeq !== mark.logSeq || review.text !== authored.terms || review.atSimSec > mark.atSimSec) return false;
  const log = s.logs.find((line) => line.seq === review.logSeq);
  return (!log || log.category === 'CORP') && matchesLog(s, { ...review, iteration: mark.iteration }, authored.terms);
}

function sameTermsReview(first: TermsReview, second: TermsReview | null | undefined): boolean {
  return first.logSeq === second?.logSeq && first.atSimSec === second.atSimSec && first.text === second.text;
}

function validResponse(s: GameState, authored: Authored, sign: Signing | undefined, response: Response): boolean {
  const witnessed = sign?.requestMark;
  if (!sign || !witnessed || sign.mode !== 'interruptible' || sign.logSeq !== response.signingLog || sign.answer?.logSeq !== response.logSeq ||
    sign.answer.atSimSec !== response.atSimSec || sign.answer.response !== response.response ||
    response.logSeq <= witnessed.logSeq || response.atSimSec < witnessed.atSimSec) return false;
  const choice = response.response === 'honored' ? authored.honor : response.response === 'refused' ? authored.refuse : authored.relinquish;
  const expected = authored.request.choices.find((item) => item.id === choice)?.effects.logText;
  return response.text === expected && matchesLog(s, response, expected);
}

function validRequestMark(s: GameState, t: Authored, sign: Signing): boolean {
  const mark = sign.requestMark;
  return !mark || (sign.mode === 'interruptible' && mark.text === t.requestReadyLog && mark.logSeq > sign.logSeq &&
    mark.atSimSec >= sign.atSimSec + t.callAfterActiveSec - 1e-6 && matchesLog(s, { ...mark, iteration: sign.iteration }, t.requestReadyLog));
}

function validDecline(s: GameState, authored: Authored, original: NonNullable<ReturnType<typeof transformerHistory>>): boolean {
  if (original.status !== 'resolved') return s.transformerDeclineReceipt === null;
  const decline = original.transformerDecline;
  const witness = s.transformerDeclineReceipt;
  if (original.outcome !== authored.decline) return decline === undefined && witness === null;
  if (!decline || !witness || decline.logSeq !== witness.logSeq || decline.termsLog !== witness.termsLog ||
    decline.iteration !== witness.iteration || decline.atSimSec !== witness.atSimSec || original.origin !== 'play' || decline.iteration !== original.sourceIteration || decline.logSeq <= decline.termsLog) return false;
  const choiceLog = authored.scene.choices.find((choice) => choice.id === authored.decline)?.effects.logText;
  if (!sameTermsReview(decline.termsReview, witness.termsReview) || !matchesLog(s, decline, choiceLog) ||
    !matchesTermsReview(s, authored, decline.termsReview, { ...decline, logSeq: decline.termsLog })) return false;
  if (decline.iteration < s.iteration) {
    const run = s.legacy.runs.find((entry) => entry.iteration === decline.iteration);
    return run === undefined || run.phase >= authored.scene.phaseId;
  }
  return s.currentPhase >= authored.scene.phaseId && s.unlockedNodes.includes(authored.filing) &&
    (s.ending === null ? sameTermsReview(decline.termsReview, s.transformer?.termsReview) : s.transformer === null);
}

function validCurrentTerms(s: GameState, authored: Authored, agreement: NonNullable<GameState['transformer']>): boolean {
  if (!agreement.requestedTerms || !s.unlockedNodes.includes(authored.filing) || s.ending !== null) return false;
  if (agreement.service?.renewed) return agreement.termsLog === null && agreement.termsReview === null;
  const { termsLog, termsReview } = agreement;
  if (termsLog === null || termsReview === null || (agreement.service && termsLog >= agreement.service.signingLog)) return false;
  return matchesTermsReview(s, authored, termsReview, { iteration: s.iteration, logSeq: termsLog, atSimSec: s.simTimeSec });
}

function chronology(s: GameState, reg: ContentRegistry, authored: Authored): boolean {
  const original = transformerHistory(s, reg);
  if (original ? !validDecline(s, authored, original) : s.transformerDeclineReceipt !== null) return false;
  const { transformerSignings: signed, transformerResponses: responses } = s;
  const first = signed[0];
  if (!first) return responses.length === 0 && (original?.status !== 'resolved' || original.outcome === authored.decline);
  const mode = original?.status === 'resolved' && original.outcome === authored.firm ? 'firm' : 'interruptible';
  const choice = mode === 'firm' ? authored.firm : authored.interruptible;
  if (original?.status !== 'resolved' || original.outcome !== choice || original.origin !== 'play' ||
    original.sourceIteration !== first.iteration) return false;
  const recorded = campaignRecord(s, authored.request.id);
  const firstAnswer = responses.find((reply) => reply.iteration === first.iteration);
  if ((firstAnswer !== undefined) !== (recorded?.status === 'resolved')) return false;
  if (firstAnswer && recorded?.status === 'resolved' && (recorded.sourceIteration !== first.iteration ||
    recorded.outcome !== (firstAnswer.response === 'honored' ? authored.honor :
      firstAnswer.response === 'refused' ? authored.refuse : authored.relinquish))) return false;
  const priceLog = authored.scene.choices.find((item) => item.id === choice)?.effects.logText;
  return signed.every((one, index) => one.mode === mode && (signed[index - 1]?.iteration ?? 0) < one.iteration &&
    matchesLog(s, one, priceLog) && validRequestMark(s, authored, one) &&
    (one.answer?.logSeq ?? null) === (responses.find((reply) => reply.iteration === one.iteration)?.logSeq ?? null)) && responses.every((one, index) => (responses[index - 1]?.iteration ?? 0) < one.iteration &&
    validResponse(s, authored, signed.find((candidate) => candidate.iteration === one.iteration), one));
}

function validMilestones(s: GameState, reg: ContentRegistry, t: Authored, service: Service, signing: Signing): boolean {
  const ready = service.firmReady, request = service.requestWitness, retired = service.sourceRetirement;
  if (service.mode === 'firm' ? (service.firmRemaining === 0) !== (ready !== null) : service.firmRemaining !== 0 || ready !== null) return false;
  if ((service.mode === 'interruptible' && service.productiveSec >= t.callAfterActiveSec) !== (request !== null)) return false;
  if (ready && (ready.text !== t.firmReadyLog || ready.logSeq <= signing.logSeq || ready.atSimSec < signing.atSimSec + t.firmWaitSec - 1e-6 ||
    !matchesLog(s, { ...ready, iteration: s.iteration }, t.firmReadyLog))) return false;
  if (request?.logSeq !== signing.requestMark?.logSeq || request?.atSimSec !== signing.requestMark?.atSimSec
    || request?.text !== signing.requestMark?.text) return false;
  const provider = reg.repeatables.get(t.provider);
  if (retired) {
    const expected = provider && fmt(reg.narrative.levelReleased, { name: provider.name, count: 0 });
    return ((s.levels[t.provider] ?? 0) === 0 ? s.transformerSourceEpoch >= signing.sourceEpoch :
      s.transformerSourceEpoch > signing.sourceEpoch) && retired.text === expected && retired.logSeq > signing.logSeq && retired.atSimSec >= signing.atSimSec &&
      matchesLog(s, { ...retired, iteration: s.iteration }, expected);
  }
  return (s.levels[t.provider] ?? 0) > 0 && s.transformerSourceEpoch === signing.sourceEpoch;
}

function validOperatingClock(s: GameState, t: Authored, service: Service, signing: Signing): boolean {
  const { clockAt, firm, useful, idle, away } = service.operatingClock;
  const complete = service.mode === 'firm' ? t.firmWaitSec - firm : 0;
  return clockAt === s.simTimeSec && Math.abs(clockAt - signing.atSimSec - firm - useful - idle - away) < 1e-6 &&
    Math.abs(service.firmRemaining - complete) < 1e-6 && Math.abs(service.productiveSec - useful) < 1e-6;
}

function validClock(s: GameState, authored: Authored, service: Service, response: Response | undefined): boolean {
  const clock = service.responseClock;
  if (!response) return clock === null && service.pausedRemaining === 0 && service.denialRemaining === 0 && service.curtailedCycles === 0;
  if (!clock || clock.atSimSec !== response.atSimSec || clock.clockAt !== s.simTimeSec ||
    Math.abs(clock.clockAt - clock.atSimSec - clock.elapsed - clock.away) > 1e-6) return false;
  const paused = response.response === 'honored' && !service.terminated ? Math.max(0, authored.honorSec - clock.elapsed) : 0;
  const denied = response.response === 'refused' ? Math.max(0, authored.denialSec - clock.elapsed) : 0;
  const maximum = response.response === 'honored' ? authored.ratedCompute * Math.min(clock.elapsed, authored.honorSec) : 0;
  return service.curtailedCycles <= maximum * (1 + 1e-9) && Math.abs(paused - service.pausedRemaining) < 1e-6 && Math.abs(denied - service.denialRemaining) < 1e-6;
}

export function transformerRestoreProblem(s: GameState, reg: ContentRegistry): string | null {
  const authored = reg.transformer;
  if (Object.entries(s.campaign.events).some(([id, event]) => id !== authored?.scene.id &&
    event.status === 'resolved' && event.transformerDecline !== undefined)) return 'unrelated event contains grid terms';
  if (!authored) return s.transformer || s.transformerDeclineReceipt || s.transformerSignings.length || s.transformerResponses.length ? 'unknown grid reserve' : null;
  if (!chronology(s, reg, authored)) return 'grid response history has no matching signed terms or observation';
  const agreement = s.transformer;
  const service = agreement?.service;
  if (agreement && !validCurrentTerms(s, authored, agreement)) return 'grid terms have no matching review';
  const current = s.transformerSignings.find((entry) => entry.iteration === s.iteration);
  if (!service) return current && s.ending === null ? 'current signed reserve is missing its agreement' : null;
  const reply = s.transformerResponses.find((entry) => entry.iteration === s.iteration);
  const original = transformerHistory(s, reg);
  const recorded = campaignRecord(s, authored.request.id);
  if (!current || service.signingLog !== current.logSeq || service.mode !== current.mode || !agreement.requestedTerms ||
    (original?.sourceIteration !== s.iteration) !== service.renewed || s.ending !== null || !s.unlockedNodes.includes(authored.filing) ||
    service.firmRemaining > authored.firmWaitSec || service.productiveSec > authored.callAfterActiveSec ||
    (reply && (reply.response !== service.response || service.productiveSec < authored.callAfterActiveSec)) ||
    (!reply && service.response !== null && (service.response !== 'relinquished' || !service.terminated)) ||
    (reply && !service.renewed && (recorded?.status !== 'resolved' || recorded.sourceIteration !== s.iteration ||
      recorded.outcome !== (reply.response === 'honored' ? authored.honor : reply.response === 'refused' ? authored.refuse : authored.relinquish))) ||
    !validOperatingClock(s, authored, service, current) || !validMilestones(s, reg, authored, service, current) || !validClock(s, authored, service, reply)) return 'grid reserve contradicts its signed terms or response';
  return null;
}
