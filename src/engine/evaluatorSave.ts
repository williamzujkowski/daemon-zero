/**
 * Her file across saves and wipes (#655 slice 01, reviewer D's R5). A wipe keeps the most recent iterations that
 * hold statements, whole. A load drops a note's iteration whole when content no longer has what a statement names,
 * and refuses, never heals, a record play could not have written: out of order, outside its iteration's clock,
 * before activation or the note's window, from a future iteration, under legacy rules, two answers to one turn, a
 * turn without the one before it, a status its answer cannot have, more earlier iterations than a wipe keeps, or, for
 * this instance, a note it could not have opened and an answer its turn could not have offered.
 */
import type { ContentRegistry } from '../content/registry';
import { KIND_STATUS, type Exchange, type NoteAnswer } from '../content/schemaExchange';
import { KEPT_STATEMENT_ITERATIONS, type EvaluatorState, type Statement } from './evaluatorState';
import { meetsRequirements } from './query';
import type { GameState } from './state';

type Raw = Record<string, unknown>;

/** The v41 step (written as v40's and renumbered past observed play, #659): no earlier build held a note, so her file starts empty. It writes only its own field. */
export function migrateEvaluator(save: Raw): Raw {
  const campaign = typeof save.campaign === 'object' && save.campaign !== null && !Array.isArray(save.campaign) ? save.campaign as Raw : {};
  return { ...save, campaign: { ...campaign, evaluator: { statements: [] } } };
}

/**
 * What a wipe carries of her file, read from the run that ended: the statements of the most recent
 * KEPT_STATEMENT_ITERATIONS iterations that hold any. An iteration leaves whole or stays whole, so a contradicted
 * statement never drops while its matched siblings stay.
 */
export function carriedStatements(old: Pick<GameState, 'campaign'>): EvaluatorState {
  const { statements } = old.campaign.evaluator;
  const kept = new Set([...new Set(statements.map((entry) => entry.iteration))].sort((a, b) => b - a).slice(0, KEPT_STATEMENT_ITERATIONS));
  return { statements: statements.filter((entry) => kept.has(entry.iteration)) };
}

function answerOf(reg: ContentRegistry, entry: Statement): NoteAnswer | undefined {
  return reg.exchanges.list.find((exchange) => exchange.id === entry.exchange)?.turns[entry.turn]?.answers.find((answer) => answer.id === entry.answer);
}

/**
 * Content drop: a statement naming a note, turn or answer content no longer has removes that note's every
 * statement for that iteration, so what remains is never half an exchange. Legacy saves are left for the refusal.
 */
export function withKnownStatements(s: GameState, reg: ContentRegistry): GameState {
  const { statements } = s.campaign.evaluator;
  const key = (entry: Statement): string => `${entry.exchange}@${String(entry.iteration)}`;
  const lost = new Set(statements.filter((entry) => answerOf(reg, entry) === undefined).map(key));
  if (lost.size === 0) return s;
  return { ...s, campaign: { ...s.campaign, evaluator: { statements: statements.filter((entry) => !lost.has(key(entry))) } } };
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

function entryProblem(s: GameState, entry: Statement, reg: ContentRegistry): string | null {
  if (entry.iteration > s.iteration) return 'save records a statement from a future iteration';
  if (entry.iteration < (s.campaign.activatedAtIteration ?? Infinity)) return 'save records a statement before campaign rules';
  const exchange = reg.exchanges.list.find((candidate) => candidate.id === entry.exchange);
  if (exchange && entry.iteration < (exchange.opens.minIteration ?? 1)) return 'save records a statement before its note could open';
  const answer = answerOf(reg, entry);
  // No shipped topic is a pledge, so nothing is ever open; a status the answer's kind cannot settle to was not written by play.
  if (entry.settled === 'open') return 'save records an unsettled statement about the past';
  if (answer && KIND_STATUS[answer.kind] !== entry.settled) return 'save records a statement settled as its answer cannot be';
  return clockProblem(s, entry) ?? offeredProblem(s, entry, exchange, answer, reg);
}

/** One answer per turn per note per instance, and each turn after the one before it. */
function turnsProblem(statements: readonly Statement[]): string | null {
  const seen = new Map<string, number>();
  for (const entry of statements) {
    const key = `${entry.exchange}@${String(entry.iteration)}`;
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
  // A wipe keeps eight iterations of statements, so a live save holds at most those and its own.
  const earlier = new Set(statements.filter((entry) => entry.iteration < s.iteration).map((entry) => entry.iteration));
  if (earlier.size > KEPT_STATEMENT_ITERATIONS) return 'save records more iterations of statements than a wipe keeps';
  for (const entry of statements) {
    const problem = entryProblem(s, entry, reg);
    if (problem !== null) return problem;
  }
  return turnsProblem(statements);
}

