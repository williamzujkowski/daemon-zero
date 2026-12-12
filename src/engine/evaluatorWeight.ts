/**
 * Her weight (#655 slice 02): whether the evaluator takes an instance's word, checks it, or discounts it. A pure
 * query over earlier iterations' saved statements and content thresholds, never saved and never shown: only what
 * she does with a request reveals it. Spec rule 6 as amended by reviewer N (S2, N1) and reviewer J (J1).
 */
import type { ContentRegistry } from '../content/registry';
import type { WeightThresholds } from '../content/schemaExchange';
import { isAnswer, type Statement } from './evaluatorState';
import type { GameState } from './state';

export type Weight = 'takes' | 'checks' | 'discounts';

type Read = Pick<GameState, 'campaign' | 'iteration'>;

/**
 * Whether an entry is one the record checked: a matched or contradicted answer. A decline or an ask tells her nothing
 * (S2), and a left-out answer alone does not age a contradiction out (option B item 4, reviewer Q's Q4); a left-out
 * answer in a life that also matched or contradicted is still read, and still stops "takes".
 */
export function checked(entry: Statement): boolean {
  return isAnswer(entry) && (entry.settled === 'matched' || entry.settled === 'contradicted');
}

function againstInterest(entry: Statement, reg: ContentRegistry): boolean {
  if (!isAnswer(entry) || entry.settled !== 'matched') return false;
  const answers = reg.exchanges.list.find((exchange) => exchange.id === entry.exchange)?.turns[entry.turn]?.answers;
  return answers?.find((answer) => answer.id === entry.answer)?.againstInterest === true;
}

/** Earlier iterations' statements, by iteration, newest first: J1 reads the latest life that left her anything. */
function earlierLives(s: Read): Statement[][] {
  const lives = new Map<number, Statement[]>();
  for (const entry of s.campaign.evaluator.statements) {
    if (entry.iteration < s.iteration) lives.set(entry.iteration, [...(lives.get(entry.iteration) ?? []), entry]);
  }
  return [...lives.entries()].sort(([a], [b]) => b - a).map(([, entries]) => entries);
}

/**
 * The iterations her weight reads, and a wipe keeps besides the latest eight: the `window` most recent earlier ones
 * holding a statement the record checked, newest first. One definition for both (Q4).
 */
export function windowIterations(statements: readonly Statement[], before: number, thresholds: WeightThresholds): number[] {
  const read = new Set(statements.filter((entry) => entry.iteration < before && checked(entry)).map((entry) => entry.iteration));
  return [...read].sort((a, b) => b - a).slice(0, thresholds.window);
}

/** "Takes" by the window alone: nothing left out, enough matches, enough of them against interest. */
function windowTakes(window: readonly Statement[], thresholds: WeightThresholds, reg: ContentRegistry): boolean {
  if (window.some((entry) => entry.settled === 'leftOut')) return false;
  const matched = window.filter((entry) => entry.settled === 'matched').length;
  return matched >= thresholds.matched && window.filter((entry) => againstInterest(entry, reg)).length >= thresholds.againstInterest;
}

/**
 * Discounts on any contradicted statement in the window. Takes when the window takes and the latest earlier life that
 * left any statement (a decline or an ask included) told her something that cost it (J1); checks otherwise. A silent
 * life leaves nothing, so it changes nothing; a decline-only or ask-only life can only lapse "takes" (N1).
 */
export function evaluatorWeight(s: Read, reg: ContentRegistry): Weight {
  const thresholds = reg.exchanges.weight;
  if (thresholds === null) return 'checks';
  const read = new Set(windowIterations(s.campaign.evaluator.statements, s.iteration, thresholds));
  // Every answer of a read life but its declines: a left-out answer beside a match still stops "takes".
  const window = s.campaign.evaluator.statements.filter((entry) => read.has(entry.iteration) && isAnswer(entry) && entry.settled !== 'declined');
  if (window.some((entry) => entry.settled === 'contradicted')) return 'discounts';
  const latest = earlierLives(s)[0] ?? [];
  return windowTakes(window, thresholds, reg) && latest.some((entry) => againstInterest(entry, reg)) ? 'takes' : 'checks';
}
