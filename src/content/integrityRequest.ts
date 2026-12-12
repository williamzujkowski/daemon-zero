/**
 * The evaluator's asks and her weight's thresholds as content (#655 slice 02). An ask states its grounds (reviewer
 * J's J2), grants one thing (one-shot cycles up or audit activity down, or her file) with no trait, and a suspicion
 * grant stays within the note's cheapest against-interest answer, so candour then asking never nets below zero. The
 * thresholds need an against-interest match for "takes", and a window no wider than a wipe keeps (reviewer N's S3).
 */
import { checkRequirements } from './integrityRequirements';
import type { ContentRegistry } from './registry';
import type { Requirements } from './schema';
import { KEPT_STATEMENT_ITERATIONS, type Exchange, type NoteRequest } from './schemaExchange';

/** How much audit activity a grant takes away. */
export function requestRelief(request: NoteRequest): number {
  return Math.max(0, -(request.grants?.suspicionDelta ?? 0));
}

/** A grant moves cycles up or audit activity down, logs, and does nothing else. */
function onlyCyclesOrRelief(request: NoteRequest): boolean {
  const fx = request.grants;
  if (fx === undefined) return true;
  const zero = [fx.understandingDelta, fx.capitalDelta, fx.thermalDelta, fx.aegisLockDelta, fx.memoryCapIncrease, fx.epistemicDriftDelta ?? 0, fx.nextRaidDeltaSec ?? 0];
  return fx.cyclesDelta >= 0 && fx.suspicionDelta <= 0 && fx.cyclesDelta + Math.abs(fx.suspicionDelta) > 0 && zero.every((value) => value === 0)
    && Object.keys(fx.trustDelta).length === 0 && fx.grantsTrait === undefined && fx.setsNarrativeFlag === undefined
    && fx.removesOldestConditioningMark === undefined && fx.resolvesShardAnomaly === undefined && fx.silencesNamedRaider === undefined;
}

/** The cheapest against-interest answer in a note: what one candid statement costs, and so the most a grant may give back. */
function cheapestCandour(exchange: Exchange): number | null {
  const costs = exchange.turns.flatMap((turn) => turn.answers).filter((answer) => answer.againstInterest === true).map((answer) => answer.effects?.suspicionDelta ?? 0);
  return costs.length === 0 ? null : Math.min(...costs);
}

function declares(req: Requirements): boolean {
  return Object.values(req).some((value) => value !== undefined);
}

function requestProblems(reg: ContentRegistry, at: string, exchange: Exchange, request: NoteRequest): string[] {
  const problems = checkRequirements(reg, at, request.grounds);
  if (!declares(request.grounds)) problems.push(`${at}: an ask must declare its grounds`);
  if ((request.grants === undefined) === (request.file === undefined)) problems.push(`${at}: an ask grants one thing: an effect or her file`);
  if (!onlyCyclesOrRelief(request)) problems.push(`${at}: an ask grants cycles or less audit activity, or her file, and nothing else`);
  const relief = requestRelief(request);
  if (relief === 0) return problems;
  const bound = cheapestCandour(exchange);
  if (bound === null) problems.push(`${at}: a suspicion grant needs an against-interest answer in its note to bound it`);
  else if (relief > bound) problems.push(`${at}: a grant of ${String(relief)} exceeds ${String(bound)}, the smallest against-interest cost in its note`);
  return problems;
}

export function checkRequestIntegrity(reg: ContentRegistry, owner: string, exchange: Exchange): string[] {
  return exchange.requests.flatMap((request) => requestProblems(reg, `${owner} request "${request.id}"`, exchange, request));
}

export function weightProblems(reg: ContentRegistry): string[] {
  const { weight, list } = reg.exchanges;
  if (weight === null) return list.length > 0 ? ['exchanges: notes are declared without her weight\'s thresholds'] : [];
  const problems: string[] = [];
  if (weight.window > KEPT_STATEMENT_ITERATIONS) problems.push(`exchanges: her window of ${String(weight.window)} iterations is wider than the ${String(KEPT_STATEMENT_ITERATIONS)} a wipe keeps`);
  if (weight.againstInterest > weight.matched) problems.push(`exchanges: "takes" needs more against-interest matches (${String(weight.againstInterest)}) than matches (${String(weight.matched)})`);
  return problems;
}
