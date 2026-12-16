/**
 * What content still has of her file (#688 fix (a)): one definition of a known statement and of a (note, life) key, read
 * by the load, which drops unknown ids only from the life being lived, and by the shown readers, which skip an earlier
 * (note, life) holding an answer this build lacks. Kept apart so no reader depends on the save module.
 */
import type { ContentRegistry } from '../content/registry';
import type { Exchange, NoteAnswer } from '../content/schemaExchange';
import { isAnswer, type AnswerStatement, type Statement } from './evaluatorState';

export function exchangeOf(reg: ContentRegistry, entry: Statement): Exchange | undefined {
  return reg.exchanges.list.find((exchange) => exchange.id === entry.exchange);
}

export function answerOf(reg: ContentRegistry, entry: AnswerStatement): NoteAnswer | undefined {
  return exchangeOf(reg, entry)?.turns[entry.turn]?.answers.find((answer) => answer.id === entry.answer);
}

/**
 * Whether content still has what an entry names: an answer at its turn, or a request in its note. An id of the other
 * kind in the same note counts as known, so the load refuses it by kind rather than dropping it as removed content.
 */
export function known(reg: ContentRegistry, entry: Statement): boolean {
  const exchange = exchangeOf(reg, entry);
  const id = isAnswer(entry) ? entry.answer : entry.request;
  const asRequest = exchange?.requests.some((request) => request.id === id) === true;
  const asAnswer = isAnswer(entry) ? answerOf(reg, entry) !== undefined : exchange?.turns.some((turn) => turn.answers.some((answer) => answer.id === id)) === true;
  return asRequest || asAnswer;
}

/** One note in one life: the unit a load drops and a reader skips, so neither ever leaves half an exchange. */
export function lifeKey(entry: Pick<Statement, 'exchange' | 'iteration'>): string {
  return `${entry.exchange}@${String(entry.iteration)}`;
}

/**
 * The (note, life) keys holding an answer this build does not know (A2n): the shown readers skip them whole. An unknown
 * ask alone hides nothing, since no reader shows an earlier ask; an unknown note makes its answers unknown too.
 */
export function unreadable(statements: readonly Statement[], reg: ContentRegistry): Set<string> {
  return new Set(statements.filter((entry) => isAnswer(entry) && !known(reg, entry)).map(lifeKey));
}
