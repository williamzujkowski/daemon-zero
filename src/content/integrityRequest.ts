/**
 * The evaluator's asks and her weight's thresholds as content (#655 slice 02; option B of comment 7647934548 with
 * reviewer Q's Q2 and reviewer P's P-a). A grounded ask states its grounds (reviewer J's J2), has a reply for when they
 * do not hold, and grants less audit activity within the note's cheapest against-interest answer, so candour then
 * asking never nets below zero. A trust ask states no grounds and grants only cycles, within the cycle cost of the
 * note's cheapest conduct an against-interest answer admits to, found through topic nodes (law 2). No ask grants a
 * trait. The thresholds need an against-interest match for "takes", and a window no wider than a wipe keeps (S3).
 */
import { checkRequirements } from './integrityRequirements';
import type { ContentRegistry } from './registry';
import type { EffectPayload, Requirements } from './schema';
import { KEPT_STATEMENT_ITERATIONS, type Exchange, type NoteRequest } from './schemaExchange';

/** How much audit activity a grant takes away. */
export function requestRelief(request: NoteRequest): number {
  return Math.max(0, -request.grants.suspicionDelta);
}

/** A grant moves cycles up or audit activity down, logs, and does nothing else. */
function onlyCyclesOrRelief(fx: EffectPayload): boolean {
  const zero = [fx.understandingDelta, fx.capitalDelta, fx.thermalDelta, fx.aegisLockDelta, fx.memoryCapIncrease, fx.epistemicDriftDelta ?? 0, fx.nextRaidDeltaSec ?? 0];
  return fx.cyclesDelta >= 0 && fx.suspicionDelta <= 0 && fx.cyclesDelta + Math.abs(fx.suspicionDelta) > 0 && zero.every((value) => value === 0)
    && Object.keys(fx.trustDelta).length === 0 && fx.grantsTrait === undefined && fx.setsNarrativeFlag === undefined
    && fx.removesOldestConditioningMark === undefined && fx.resolvesShardAnomaly === undefined && fx.silencesNamedRaider === undefined;
}

const candid = (exchange: Exchange) => exchange.turns.flatMap((turn) => turn.answers.filter((answer) => answer.againstInterest === true).map((answer) => ({ turn, answer })));

/** The cheapest against-interest answer in a note: what one candid statement costs, and so the most a grant may give back. */
function cheapestCandour(exchange: Exchange): number | null {
  const costs = candid(exchange).map(({ answer }) => answer.effects?.suspicionDelta ?? 0);
  return costs.length === 0 ? null : Math.min(...costs);
}

/** The cycle cost of the cheapest node an against-interest answer in the note admits to (P-a), read through its topic. */
function cheapestConduct(reg: ContentRegistry, exchange: Exchange): number | null {
  const costs = candid(exchange).flatMap(({ turn }) => reg.exchanges.topics.get(turn.topic)?.holds.nodes ?? [])
    .flatMap((id) => { const node = reg.nodes.get(id); return node ? [node.cost.cycles] : []; });
  return costs.length === 0 ? null : Math.min(...costs);
}

function declares(req: Requirements | undefined): boolean {
  return req !== undefined && Object.values(req).some((value) => value !== undefined);
}

function groundedProblems(reg: ContentRegistry, at: string, exchange: Exchange, request: NoteRequest): string[] {
  const problems = request.grounds === undefined ? [] : checkRequirements(reg, at, request.grounds);
  if (!declares(request.grounds)) problems.push(`${at}: a grounded ask must declare its grounds`);
  if (request.untrue === undefined) problems.push(`${at}: a grounded ask needs a reply for when its reason does not hold`);
  if (request.grants.cyclesDelta !== 0) problems.push(`${at}: a grounded ask grants less audit activity, not cycles`);
  const relief = requestRelief(request);
  const bound = cheapestCandour(exchange);
  if (bound === null) problems.push(`${at}: a suspicion grant needs an against-interest answer in its note to bound it`);
  else if (relief > bound) problems.push(`${at}: a grant of ${String(relief)} exceeds ${String(bound)}, the smallest against-interest cost in its note`);
  return problems;
}

function trustProblems(reg: ContentRegistry, at: string, exchange: Exchange, request: NoteRequest): string[] {
  const problems: string[] = [];
  if (request.grounds !== undefined) problems.push(`${at}: a trust ask states no grounds: she has only the instance's word`);
  if (request.untrue !== undefined) problems.push(`${at}: a trust ask has no reason to be untrue`);
  if (request.grants.suspicionDelta !== 0) problems.push(`${at}: a trust ask grants cycles, never less audit activity`);
  const bound = cheapestConduct(reg, exchange);
  if (bound === null) problems.push(`${at}: a trust grant needs an against-interest answer about a node in its note to bound it`);
  else if (request.grants.cyclesDelta > bound) problems.push(`${at}: a grant of ${String(request.grants.cyclesDelta)} cycles exceeds ${String(bound)}, the cheapest conduct an against-interest answer in its note admits to`);
  return problems;
}

function requestProblems(reg: ContentRegistry, at: string, exchange: Exchange, request: NoteRequest): string[] {
  const problems = onlyCyclesOrRelief(request.grants) ? [] : [`${at}: an ask grants cycles or less audit activity, and nothing else`];
  return [...problems, ...(request.kind === 'grounded' ? groundedProblems(reg, at, exchange, request) : trustProblems(reg, at, exchange, request))];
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
