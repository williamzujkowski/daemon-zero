/**
 * Which of the evaluator's notes an instance is being asked, and what it has already left in it (#655). Shared by
 * answering a turn (evaluatorNote.ts) and asking her for something (evaluatorAsk.ts), so both read one rule.
 */
import type { ContentRegistry } from '../content/registry';
import type { Exchange } from '../content/schemaExchange';
import type { ActionResult } from './actions';
import { iterationRoute } from './accessQuery';
import { isCampaignActive } from './campaignQuery';
import { isAnswer, type AnswerStatement, type RequestStatement } from './evaluatorState';
import { meetsRequirements } from './query';
import type { GameState } from './state';
import { storyNoticeBlocker } from './storyNotice';

export function refuse(s: GameState, reason: string): ActionResult {
  return { ok: false, state: s, reason };
}

/** This instance's answers in one note, oldest first: as many as it has answered turns. */
export function answered(s: Pick<GameState, 'campaign' | 'iteration'>, exchange: Exchange): AnswerStatement[] {
  return s.campaign.evaluator.statements.filter((entry): entry is AnswerStatement => isAnswer(entry) && entry.exchange === exchange.id && entry.iteration === s.iteration);
}

/** This instance's ask in one note, if it has made one: at most one per note per iteration. */
export function asked(s: Pick<GameState, 'campaign' | 'iteration'>, exchange: Exchange): RequestStatement | undefined {
  return s.campaign.evaluator.statements.find((entry): entry is RequestStatement => !isAnswer(entry) && entry.exchange === exchange.id && entry.iteration === s.iteration);
}

/**
 * The note this instance is being asked, or was: campaign rules, a run that has not ended, a route that has not
 * moved this iteration (a note left on the guest's manifest is not carried into another arrangement) and the note's
 * own requirements. A note with a turn still to answer comes first; otherwise the one this instance finished.
 */
export function currentNote(s: GameState, reg: ContentRegistry): Exchange | undefined {
  if (!isCampaignActive(s) || s.ending !== null || iterationRoute(s, s.iteration).length > 0) return undefined;
  const open = reg.exchanges.list.filter((exchange) => meetsRequirements(s, exchange.opens, reg));
  return open.find((exchange) => answered(s, exchange).length < exchange.turns.length) ?? open.find((exchange) => answered(s, exchange).length > 0);
}

/** Why nothing can be said to her now, or null. */
export function blocked(s: GameState): string | null {
  if (s.ending !== null) return 'the run has ended';
  if (s.activeDilemmaId !== null) return 'a dilemma is awaiting a decision';
  return storyNoticeBlocker(s);
}
