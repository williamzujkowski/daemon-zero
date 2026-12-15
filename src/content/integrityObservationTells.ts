/**
 * Observed-play rules slice 02 adds (#671, proposal 7649364664 with S4): O8, a Report or Leave says and does the same
 * whatever the deal; O9, no find choice lowers suspicion; O10, every tell retires after 1 to 5 dodges with a line saying
 * so; O11, the evaluator's file never reads a find, so a report can never become a statement she weighs.
 */
import type { ContentRegistry } from './registry';
import type { Dilemma, Requirements } from './schema';

/** Only Take and Inspect may differ between payloads: a planted find is told apart by reading it, not by answering it. */
const SAME_EITHER_WAY: readonly string[] = ['report', 'leave'];
const BURN_RANGE = { min: 1, max: 5 };

/** Structural equality of parsed JSON values, key order ignored. Content is plain data, so nothing else can occur. */
function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return Object.is(a, b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.entries(a), right = new Map(Object.entries(b));
  return left.length === right.size && left.every(([key, value]) => right.has(key) && sameValue(value, right.get(key)));
}

function checkPayloads(find: Dilemma): string[] {
  const problems: string[] = [];
  for (const choice of find.choices) {
    const at = `find "${find.id}" choice "${choice.id}"`;
    const planted = choice.plantedEffects;
    if (choice.role !== undefined && SAME_EITHER_WAY.includes(choice.role) && planted !== undefined && !sameValue(choice.effects, planted)) {
      problems.push(`${at}: ${choice.role} payloads must be identical`);
    }
    if (choice.effects.suspicionDelta < 0 || (planted?.suspicionDelta ?? 0) < 0) problems.push(`${at}: a find's choice must not lower suspicion`);
  }
  return problems;
}

function checkBurn(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const tell of reg.observation.tells.values()) {
    const burnAfter = tell.burnAfter;
    if (burnAfter === undefined || burnAfter < BURN_RANGE.min || burnAfter > BURN_RANGE.max) problems.push(`tell "${tell.id}": burnAfter must be from 1 to 5`);
    if (tell.retired === undefined) problems.push(`tell "${tell.id}": needs a retired line`);
  }
  return problems;
}

/** Every dilemma id a requirement names through the keys that read a resolution. */
function namedDilemmas(gate: Requirements | undefined): string[] {
  if (gate === undefined) return [];
  return [...(gate.resolvedDilemmas ?? []), ...(gate.forbidsResolvedDilemmas ?? []), ...(gate.campaignOutcome === undefined ? [] : [gate.campaignOutcome.event])];
}

function checkSeparation(reg: ContentRegistry): string[] {
  const finds = (gate: Requirements | undefined): string[] => namedDilemmas(gate).filter((id) => reg.observation.finds.has(id));
  const problems: string[] = [];
  for (const topic of reg.exchanges.topics.values()) for (const id of finds(topic.holds)) problems.push(`topic "${topic.id}": holds names find "${id}"`);
  for (const exchange of reg.exchanges.list) {
    for (const id of finds(exchange.opens)) problems.push(`exchange "${exchange.id}": opens names find "${id}"`);
    for (const request of exchange.requests) for (const id of finds(request.grounds)) problems.push(`request "${request.id}": grounds names find "${id}"`);
  }
  return problems;
}

export function checkObservationTellsIntegrity(reg: ContentRegistry): string[] {
  const finds = reg.dilemmas.filter((dilemma) => dilemma.observation !== undefined);
  return [...finds.flatMap(checkPayloads), ...checkBurn(reg), ...checkSeparation(reg)];
}
