/**
 * Asking the evaluator plainly (#655 slice 02; option B of comment 7647934548 as amended by Q1-Q6 and P-a to P-d).
 * A grounded ask states a reason the record checks now: the card says whether it holds, and she grants it only while it
 * does, unless she discounts the instance's word. A trust ask states nothing she can check: she grants it only when she
 * takes the instance's word. She answers those who answer her: an instance may ask, once per note per life, only after
 * giving that note an answer other than a decline. The ask is saved frozen, granted or refused (S1); a grant goes
 * through `applyEffects`. Before the ask, nothing on the card depends on her weight.
 */
import type { ContentRegistry } from '../content/registry';
import type { EffectPayload } from '../content/schema';
import type { Exchange, NoteRequest } from '../content/schemaExchange';
import type { ActionResult } from './actions';
import { OPERATIONAL_EVIDENCE } from './campaign';
import { answered, asked, blocked, currentNote, refuse } from './evaluatorCurrent';
import type { RequestStatement } from './evaluatorState';
import { evaluatorWeight, type Weight } from './evaluatorWeight';
import { meetsRequirements } from './query';
import { pausedReason } from './queryPresentation';
import type { GameState } from './state';
import { applyEffects } from './transactions';

export interface NoteRequestView {
  /** Pass to askNote. */
  id: string;
  label: string;
  text: string;
  /** What she does now if she agrees. */
  effects: EffectPayload;
  /** Whether the stated reason holds now (a grounded ask), or null when she has only the instance's word (a trust ask). */
  reason: boolean | null;
}

export interface NoteAskView {
  token: string;
  /** False while paused, or until this life has answered the note: the card says which. */
  eligible: boolean;
  unmet: string[];
  /** Whether this life has yet to give the note an answer other than a decline (P-b): the ask waits for one. */
  needsAnswer: boolean;
  requests: NoteRequestView[];
}

export interface NoteAskedView { said: string; reply: string }

function askToken(s: Pick<GameState, 'iteration'>, exchange: Exchange): string {
  return `${exchange.id}@${String(s.iteration)}#ask`;
}

/** Whether this life has given the note an answer other than a decline: the precondition for asking (option B item 3). */
export function answeredHere(s: Pick<GameState, 'campaign' | 'iteration'>, exchange: Exchange): boolean {
  return answered(s, exchange).some((entry) => entry.settled !== 'declined');
}

/** The one rule for "the reason holds" (Q1), read by the card and by the ask: current state only, never her weight. */
export function reasonHolds(s: GameState, request: NoteRequest, reg: ContentRegistry): boolean | null {
  if (request.kind === 'trust' || request.grounds === undefined) return null;
  return meetsRequirements(s, request.grounds, reg);
}

/** The asks on the card while this instance has not asked; nothing in it reads her weight (reviewer N's S5). */
export function askView(s: GameState, exchange: Exchange, reg: ContentRegistry): NoteAskView | null {
  if (exchange.requests.length === 0 || asked(s, exchange) !== undefined) return null;
  const unmet = pausedReason(s);
  const needsAnswer = !answeredHere(s, exchange);
  return {
    token: askToken(s, exchange), eligible: unmet.length === 0 && !needsAnswer, unmet, needsAnswer,
    requests: exchange.requests.map((request) => ({ id: request.id, label: request.label, text: request.text, effects: request.grants, reason: reasonHolds(s, request, reg) })),
  };
}

/** Whether she agrees: a grounded ask on its reason holding unless she discounts the instance's word; a trust ask only when she takes it. */
export function grants(weight: Weight, request: NoteRequest, reason: boolean | null): boolean {
  return request.kind === 'trust' ? weight === 'takes' : reason === true && weight !== 'discounts';
}

/**
 * Her reply, true in every branch (Q1). Her weight is fixed for a life (it reads earlier lives only), so a refused
 * grounded ask is read back without saving why: refused while she discounts the instance's word, otherwise because
 * its reason did not hold.
 */
function reply(entry: RequestStatement, request: NoteRequest, weight: Weight): string {
  if (entry.settled === 'granted') return request.granted;
  return request.kind === 'grounded' && weight !== 'discounts' ? request.untrue ?? request.refused : request.refused;
}

/** What this instance asked and her reply. */
export function askedView(s: GameState, exchange: Exchange, reg: ContentRegistry): NoteAskedView | null {
  const entry = asked(s, exchange);
  const request = entry && exchange.requests.find((candidate) => candidate.id === entry.request);
  if (!entry || !request) return null;
  return { said: request.label, reply: reply(entry, request, evaluatorWeight(s, reg)) };
}

/**
 * Asks her `requestId` under the view's token. Refused, state unchanged, for a paused or ended run, no note, a second
 * ask in this note this life, a stale token, a request the note does not make, and a life that has not yet answered
 * the note (reviewer Q's engine-side refusal: the disabled card is not the only guard).
 */
export function askNote(s: GameState, requestId: string, reg: ContentRegistry, shownAs: string): ActionResult {
  const reason = blocked(s);
  if (reason !== null) return refuse(s, reason);
  const exchange = currentNote(s, reg);
  if (!exchange) return refuse(s, 'no note is waiting');
  if (asked(s, exchange) !== undefined) return refuse(s, 'she has already been asked in this note');
  if (shownAs !== askToken(s, exchange)) return refuse(s, 'that note is no longer current');
  const request = exchange.requests.find((candidate) => candidate.id === requestId);
  if (!request) return refuse(s, 'that request is not offered');
  if (!answeredHere(s, exchange)) return refuse(s, 'she answers those who answer her: answer one of her questions first');
  const granted = grants(evaluatorWeight(s, reg), request, reasonHolds(s, request, reg));
  const d: GameState = { ...s };
  if (granted) applyEffects(d, request.grants, reg, OPERATIONAL_EVIDENCE);
  const statement: RequestStatement = { kind: 'request', exchange: exchange.id, request: request.id, iteration: s.iteration, atSimSec: s.simTimeSec, settled: granted ? 'granted' : 'refused' };
  d.campaign = { ...d.campaign, evaluator: { statements: [...d.campaign.evaluator.statements, statement] } };
  return { ok: true, state: d };
}
