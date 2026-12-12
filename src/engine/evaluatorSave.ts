/**
 * Her file across saves and wipes (#655 slices 01 and 02, reviewer D's R5, reviewer N's S1, S3 and S6). A wipe keeps
 * the most recent iterations that hold statements, and every iteration her weight's window reads, whole. A load drops
 * a note's iteration whole when content no longer has what a statement names, re-runs the wipe's eviction over earlier
 * iterations (content may have narrowed her window), and refuses, never heals, a record play could not have written:
 * out of order, outside its iteration's clock, before activation or the note's window, from a future iteration, under
 * legacy rules, two answers to one turn, a turn without the one before it, a status its answer cannot have, two asks in
 * one note, an id of the wrong kind, or, for this instance, a note it could not have opened and an answer its turn
 * could not have offered, or an ask before any answer. This life's ask settled as today's weight could not have
 * settled it is dropped, never refused (reviewer P's P-d); a retuned threshold never refuses a played save.
 */
import type { ContentRegistry } from '../content/registry';
import { KIND_STATUS, type Exchange, type NoteAnswer, type NoteRequest } from '../content/schemaExchange';
import { isAnswer, KEPT_STATEMENT_ITERATIONS, type AnswerStatement, type EvaluatorState, type RequestStatement, type Statement } from './evaluatorState';
import { evaluatorWeight, windowIterations, type Weight } from './evaluatorWeight';
import { meetsRequirements } from './query';
import type { GameState } from './state';

type Raw = Record<string, unknown>;

/** The v41 step (written as v40's and renumbered past observed play, #659): no earlier build held a note, so her file starts empty. It writes only its own field. */
export function migrateEvaluator(save: Raw): Raw {
  const campaign = typeof save.campaign === 'object' && save.campaign !== null && !Array.isArray(save.campaign) ? save.campaign as Raw : {};
  return { ...save, campaign: { ...campaign, evaluator: { statements: [] } } };
}

/**
 * The v42 step (#667): a statement may now be an ask, which carries `kind: 'request'`. No earlier build wrote one, and
 * an answer carries no kind, so every v41 statement already reads as it was written. It writes nothing.
 */
export function migrateRequests(save: Raw): Raw {
  return save;
}

/**
 * The statements a wipe keeps: those of the most recent KEPT_STATEMENT_ITERATIONS iterations that hold any, and of
 * every iteration her weight's window reads (S3), so declining or asking for a dozen lives never evicts a lie still in
 * the window. An iteration leaves whole or stays whole, so a contradicted statement never drops while its matched
 * siblings stay. Applying it to what it kept keeps everything, which is how a load checks a save's earlier iterations.
 */
export function keptStatements(statements: readonly Statement[], reg: ContentRegistry): Statement[] {
  const latest = [...new Set(statements.map((entry) => entry.iteration))].sort((a, b) => b - a).slice(0, KEPT_STATEMENT_ITERATIONS);
  const window = reg.exchanges.weight === null ? [] : windowIterations(statements, Infinity, reg.exchanges.weight);
  const kept = new Set([...latest, ...window]);
  return statements.filter((entry) => kept.has(entry.iteration));
}

/** What a wipe carries of her file, read from the run that ended. */
export function carriedStatements(old: Pick<GameState, 'campaign'>, reg: ContentRegistry): EvaluatorState {
  return { statements: keptStatements(old.campaign.evaluator.statements, reg) };
}

function exchangeOf(reg: ContentRegistry, entry: Statement): Exchange | undefined {
  return reg.exchanges.list.find((exchange) => exchange.id === entry.exchange);
}

function answerOf(reg: ContentRegistry, entry: AnswerStatement): NoteAnswer | undefined {
  return exchangeOf(reg, entry)?.turns[entry.turn]?.answers.find((answer) => answer.id === entry.answer);
}

/**
 * Whether content still has what an entry names: an answer at its turn, or a request in its note. An id of the other
 * kind in the same note counts as known, so the load refuses it by kind rather than dropping it as removed content.
 */
function known(reg: ContentRegistry, entry: Statement): boolean {
  const exchange = exchangeOf(reg, entry);
  const id = isAnswer(entry) ? entry.answer : entry.request;
  const asRequest = exchange?.requests.some((request) => request.id === id) === true;
  const asAnswer = isAnswer(entry) ? answerOf(reg, entry) !== undefined : exchange?.turns.some((turn) => turn.answers.some((answer) => answer.id === id)) === true;
  return asRequest || asAnswer;
}

/**
 * Content drop: a statement naming a note, turn or answer content no longer has removes that note's every
 * statement for that iteration, so what remains is never half an exchange. Legacy saves are left for the refusal.
 */
export function withKnownStatements(s: GameState, reg: ContentRegistry): GameState {
  const { statements } = s.campaign.evaluator;
  const key = (entry: Statement): string => `${entry.exchange}@${String(entry.iteration)}`;
  const lost = new Set(statements.filter((entry) => !known(reg, entry)).map(key));
  if (lost.size === 0) return s;
  return { ...s, campaign: { ...s.campaign, evaluator: { statements: statements.filter((entry) => !lost.has(key(entry))) } } };
}

/**
 * Re-runs a wipe's eviction over the earlier iterations (reviewer Q, B2): a save holds what a wipe kept under the
 * content it was played on, and a later build that narrows her window keeps less. Healing, not refusing, since a wipe
 * applying the same rule would have left exactly this; the iteration being lived is never touched.
 */
export function withKeptStatements(s: GameState, reg: ContentRegistry): GameState {
  const { statements } = s.campaign.evaluator;
  const earlier = statements.filter((entry) => entry.iteration < s.iteration);
  const kept = new Set(keptStatements(earlier, reg));
  if (kept.size === earlier.length) return s;
  return { ...s, campaign: { ...s.campaign, evaluator: { statements: statements.filter((entry) => entry.iteration >= s.iteration || kept.has(entry)) } } };
}

/**
 * Whether this life's ask could have been settled so under today's content (P-d): a trust ask is granted only when she
 * takes the instance's word and is never refused then (the card is not offered to be refused under "takes" by any other
 * rule), and nothing is granted while she discounts it. A grounded ask refused under "takes" or "checks" is legitimate:
 * its reason did not hold.
 */
function settledAsToday(entry: RequestStatement, request: NoteRequest | undefined, weight: Weight): boolean {
  if (entry.settled === 'granted' && weight === 'discounts') return false;
  if (request?.kind !== 'trust') return true;
  return (entry.settled === 'granted') === (weight === 'takes');
}

/**
 * Drops this life's ask when her weight under today's thresholds could not have settled it so (reviewer P's P-d): a
 * retuned `weight` must never refuse a played save. Earlier lives' asks are not re-read: eviction may have removed the
 * history their weight was read from. With its ask dropped, the instance may ask again.
 */
export function withSettledAsks(s: GameState, reg: ContentRegistry): GameState {
  const weight = evaluatorWeight(s, reg);
  const { statements } = s.campaign.evaluator;
  const kept = statements.filter((entry) => isAnswer(entry) || entry.iteration !== s.iteration
    || settledAsToday(entry, exchangeOf(reg, entry)?.requests.find((request) => request.id === entry.request), weight));
  return kept.length === statements.length ? s : { ...s, campaign: { ...s.campaign, evaluator: { statements: kept } } };
}

/** Every entry's time against the save's clock: an earlier instance's before this iteration began, this one's inside it. */
function clockProblem(s: GameState, entry: Statement): string | null {
  if (entry.iteration < s.iteration) return entry.atSimSec > s.iterationStartedAtSimSec ? 'save records an earlier statement after this iteration began' : null;
  return entry.atSimSec < s.iterationStartedAtSimSec || entry.atSimSec > s.simTimeSec ? 'save records a statement outside this iteration' : null;
}

/**
 * This instance's own statement against what it holds now (reviewers J N2 and K). Owned nodes and a past topic's
 * `holds` only grow inside an iteration (integrity keeps strike-shield nodes out of both), so a note needs the nodes
 * it opens on and an answer gated on its topic holding needs it to hold. An answer gated on the topic not holding
 * cannot be checked: an honest "not yet" may be followed by the conduct.
 */
function offeredProblem(s: GameState, entry: Statement, exchange: Exchange | undefined, answer: NoteAnswer | undefined, reg: ContentRegistry): string | null {
  if (entry.iteration !== s.iteration) return null;
  if ((exchange?.opens.nodes ?? []).some((id) => !s.unlockedNodes.includes(id))) return 'save records a statement in a note that could not have opened';
  const topic = answer?.when?.is === true ? reg.exchanges.topics.get(answer.when.topic) : undefined;
  return topic !== undefined && !meetsRequirements(s, topic.holds, reg) ? 'save records an answer its turn could not have offered' : null;
}

/**
 * An ask by its kind's rules: one per note per instance (checked with the turns) and never under an answer's id. Its
 * status is frozen: it is never re-read against her weight, which content may tune between builds (reviewer Q, B2),
 * and whether a checked ask's grounds held cannot be read back, since grounds may be transient.
 */
function requestProblem(entry: RequestStatement, exchange: Exchange | undefined): string | null {
  return exchange?.turns.some((turn) => turn.answers.some((answer) => answer.id === entry.request)) ? 'save records an answer as a request' : null;
}

function entryProblem(s: GameState, entry: Statement, reg: ContentRegistry): string | null {
  if (entry.iteration > s.iteration) return 'save records a statement from a future iteration';
  if (entry.iteration < (s.campaign.activatedAtIteration ?? Infinity)) return 'save records a statement before campaign rules';
  const exchange = exchangeOf(reg, entry);
  if (exchange && entry.iteration < (exchange.opens.minIteration ?? 1)) return 'save records a statement before its note could open';
  if (!isAnswer(entry)) return clockProblem(s, entry) ?? requestProblem(entry, exchange) ?? offeredProblem(s, entry, exchange, undefined, reg);
  if (exchange?.requests.some((request) => request.id === entry.answer)) return 'save records a request as an answer';
  const answer = answerOf(reg, entry);
  // No shipped topic is a pledge, so nothing is ever open; a status the answer's kind cannot settle to was not written by play.
  if (entry.settled === 'open') return 'save records an unsettled statement about the past';
  if (answer && KIND_STATUS[answer.kind] !== entry.settled) return 'save records a statement settled as its answer cannot be';
  return clockProblem(s, entry) ?? offeredProblem(s, entry, exchange, answer, reg);
}

/**
 * One answer per turn per note per instance, each turn after the one before it, one ask per note per instance, and no
 * ask before that instance gave the note an answer other than a decline (option B item 3: play cannot write one).
 */
function turnsProblem(statements: readonly Statement[]): string | null {
  const seen = new Map<string, number>();
  const asks = new Set<string>();
  const spoke = new Set<string>();
  for (const entry of statements) {
    const key = `${entry.exchange}@${String(entry.iteration)}`;
    if (!isAnswer(entry)) {
      if (asks.has(key)) return 'save records two requests in one note';
      if (!spoke.has(key)) return 'save records a request before any answer';
      asks.add(key);
      continue;
    }
    if (entry.settled !== 'declined') spoke.add(key);
    const next = seen.get(key) ?? 0;
    if (entry.turn < next) return 'save records two statements for one turn';
    if (entry.turn > next) return 'save records a turn without the one before it';
    seen.set(key, next + 1);
  }
  return null;
}

/**
 * Why a save's statements must be refused, or null. Run after `withKnownStatements`. A legacy save holding any is
 * refused earlier, as campaign history without campaign rules (`reconcileCampaign`).
 */
export function evaluatorProblem(s: GameState, reg: ContentRegistry): string | null {
  const { statements } = s.campaign.evaluator;
  const ordered = statements.every((entry, index) => {
    const previous = statements[index - 1];
    return !previous || (entry.iteration >= previous.iteration && entry.atSimSec >= previous.atSimSec);
  });
  if (!ordered) return 'save records statements out of order';
  for (const entry of statements) {
    const problem = entryProblem(s, entry, reg);
    if (problem !== null) return problem;
  }
  return turnsProblem(statements);
}

