/**
 * The evaluator's notes (#655 slice 01, spec revision 2 integrity 1-7 and reviewer D's amendment A1; slice 02's asks
 * and thresholds, reviewer N's S3, S4 and S7 and reviewer J's J2, in integrityRequest.ts). A decline is
 * free and ungated; each topic is answered by one account either way; a false answer is gated opposite its claim
 * and a partial one on what it leaves out; relief is bounded by what the conduct charged and by the first response
 * rung; past topics read only keys that cannot lapse inside an iteration; no note reaches a first run. Rule 8 (no
 * requirement reads her file) is the strict RequirementsSchema: no such key exists.
 */
import { checkRequirements } from './integrityRequirements';
import type { ContentRegistry } from './registry';
import { REQUIREMENT_SCOPES } from './requirementScopes';
import type { Requirements } from './schema';
import { checkRequestIntegrity, requestRelief, weightProblems } from './integrityRequest';
import { STATEMENTS_PER_ITERATION_MAX, type Exchange, type NoteAnswer, type NoteTurn, type Topic } from './schemaExchange';

/** The only keys a past topic may read: each grows until a wipe, so a settled claim cannot lapse (spec rule 2). */
const PAST_KEYS: readonly (keyof Requirements)[] = ['nodes', 'resolvedDilemmas', 'campaignFact', 'campaignOutcome', 'minPilotBatches'];

/** The trait a false or partial answer grants (spec rule 3, reviewer C's R6). */
const CONCEALMENT = 'GHOST';

function declared(req: Requirements): (keyof Requirements)[] {
  return (Object.keys(req) as (keyof Requirements)[]).filter((key) => req[key] !== undefined);
}

function topicProblems(reg: ContentRegistry, topic: Topic): string[] {
  const owner = `topic "${topic.id}"`;
  const problems = checkRequirements(reg, owner, topic.holds);
  if (topic.tense === 'pledge') problems.push(`${owner}: pledge topics are not shipped until their own approved change (#655 F1)`);
  const keys = declared(topic.holds);
  if (keys.length === 0) problems.push(`${owner}: a topic must declare what holds it`);
  for (const key of keys.filter((entry) => !PAST_KEYS.includes(entry))) problems.push(`${owner}: a past topic may not read ${key}, which can lapse inside an iteration`);
  for (const id of topic.holds.nodes ?? []) {
    if (reg.nodes.get(id)?.systemFlags.includes('AEGIS_STRIKE_SHIELD')) problems.push(`${owner}: names node "${id}"; a strike can burn it, so the claim could lapse`);
  }
  return problems;
}

/** What mapping the topic's nodes charged in audit activity: the most a lie about it may give back (rule 4). */
function charged(reg: ContentRegistry, topic: Topic): number {
  return (topic.holds.nodes ?? []).reduce((sum, id) => sum + (reg.nodes.get(id)?.effects.suspicionOnUnlock ?? 0), 0);
}

function relief(answer: NoteAnswer): number {
  return Math.max(0, -(answer.effects?.suspicionDelta ?? 0));
}

/** An answer's payload moves audit activity, names its trait and logs; nothing else (no resource, trust or flag). */
function onlyAudit(answer: NoteAnswer): boolean {
  const fx = answer.effects;
  if (fx === undefined) return true;
  const zero = [fx.cyclesDelta, fx.understandingDelta, fx.capitalDelta, fx.thermalDelta, fx.aegisLockDelta, fx.memoryCapIncrease, fx.epistemicDriftDelta ?? 0, fx.nextRaidDeltaSec ?? 0];
  return zero.every((value) => value === 0) && Object.keys(fx.trustDelta).length === 0 && fx.setsNarrativeFlag === undefined
    && fx.removesOldestConditioningMark === undefined && fx.resolvesShardAnomaly === undefined && fx.silencesNamedRaider === undefined;
}

function concealingProblems(at: string, answer: NoteAnswer, topic: Topic | undefined, reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const given = relief(answer);
  if (given <= 0) problems.push(`${at}: a false or partial answer carries relief (less audit activity)`);
  if (answer.effects?.grantsTrait !== CONCEALMENT) problems.push(`${at}: a false or partial answer grants ${CONCEALMENT}`);
  if (topic === undefined) return problems;
  if ((topic.holds.nodes ?? []).length === 0) problems.push(`${at}: relief is allowed only on a topic that names nodes`);
  else if (given > charged(reg, topic)) problems.push(`${at}: relief ${String(given)} exceeds the ${String(charged(reg, topic))} its topic's nodes charged`);
  return problems;
}

function candidProblems(at: string, answer: NoteAnswer): string[] {
  const problems: string[] = [];
  if ((answer.effects?.suspicionDelta ?? 0) < 0) problems.push(`${at}: only a false or partial answer lowers audit activity`);
  if (answer.effects?.grantsTrait !== undefined) problems.push(`${at}: an account grants no trait`);
  return problems;
}

function gateProblems(at: string, answer: NoteAnswer, turn: NoteTurn): string[] {
  if (answer.kind === 'decline') {
    return answer.when === undefined && answer.effects === undefined && answer.claims === undefined && answer.againstInterest === undefined
      ? [] : [`${at}: a decline has no gate, effect or trait`];
  }
  if (answer.when?.topic !== turn.topic) return [`${at}: must be gated on its turn's topic "${turn.topic}"`];
  if (answer.kind === 'partial') return answer.when.is ? [] : [`${at}: a partial answer is offered only while the topic it leaves out holds`];
  if (answer.kind === 'account') return answer.claims === answer.when.is ? [] : [`${at}: an account claims what its gate holds`];
  return answer.claims === !answer.when.is ? [] : [`${at}: a false answer is gated opposite its claim`];
}

function answerProblems(owner: string, answer: NoteAnswer, turn: NoteTurn, reg: ContentRegistry): string[] {
  const at = `${owner} answer "${answer.id}"`;
  const problems = gateProblems(at, answer, turn);
  if (!onlyAudit(answer)) problems.push(`${at}: a note answer changes audit activity and nothing else`);
  if (answer.kind === 'false' || answer.kind === 'partial') problems.push(...concealingProblems(at, answer, reg.exchanges.topics.get(turn.topic), reg));
  if (answer.kind === 'account') problems.push(...candidProblems(at, answer));
  if (answer.againstInterest === true && answer.kind !== 'account') problems.push(`${at}: only an account can be against interest`);
  if (answer.againstInterest === true && answer.kind === 'account' && (answer.effects?.suspicionDelta ?? 0) <= 0) problems.push(`${at}: an against-interest answer raises audit activity`);
  return problems;
}

function turnProblems(owner: string, turn: NoteTurn, reg: ContentRegistry): string[] {
  const problems: string[] = [];
  if (!reg.exchanges.topics.has(turn.topic)) problems.push(`${owner}: asks about unknown topic "${turn.topic}"`);
  if (turn.answers.filter((answer) => answer.kind === 'decline').length !== 1) problems.push(`${owner}: needs exactly one decline`);
  for (const is of [true, false]) {
    const accounts = turn.answers.filter((answer) => answer.kind === 'account' && answer.when?.is === is);
    if (accounts.length !== 1) problems.push(`${owner}: needs exactly one account offered when "${turn.topic}" ${is ? 'holds' : 'does not hold'}`);
  }
  for (const answer of turn.answers) problems.push(...answerProblems(owner, answer, turn, reg));
  return problems;
}

/** A note's relief if every turn took its largest and its largest grant was given, against the first response rung (rule 4, S4). */
function totalReliefProblems(owner: string, exchange: Exchange, reg: ContentRegistry): string[] {
  const total = exchange.turns.reduce((sum, turn) => sum + Math.max(0, ...turn.answers.map(relief)), 0) + Math.max(0, ...exchange.requests.map(requestRelief));
  const rung = reg.balance.escalation[0]?.at ?? 0;
  return total > rung ? [`${owner}: the note's relief ${String(total)} exceeds the first response rung ${String(rung)}`] : [];
}

function exchangeProblems(reg: ContentRegistry, exchange: Exchange): string[] {
  const owner = `exchange "${exchange.id}"`;
  const problems = checkRequirements(reg, owner, exchange.opens);
  if (exchange.opens.minIteration === undefined) problems.push(`${owner}: a note opens from the second iteration at the earliest: declare minIteration`);
  for (const key of declared(exchange.opens).filter((entry) => REQUIREMENT_SCOPES[entry] === 'transient')) problems.push(`${owner}: a note may not open on ${key}`);
  // A load checks an answered note against the nodes it opens on, so they must not be able to vanish inside an iteration.
  for (const id of exchange.opens.nodes ?? []) {
    if (reg.nodes.get(id)?.systemFlags.includes('AEGIS_STRIKE_SHIELD')) problems.push(`${owner}: opens on node "${id}"; a strike can burn it, so an answered note could stop loading`);
  }
  for (const line of exchange.remembers) if (!reg.exchanges.topics.has(line.topic)) problems.push(`${owner}: remembers unknown topic "${line.topic}"`);
  // An ask shares the answers' id space, so a saved id names one kind (load refusal by kind).
  const ids = [...exchange.turns.flatMap((turn) => turn.answers.map((answer) => answer.id)), ...exchange.requests.map((request) => request.id)];
  for (const id of new Set(ids.filter((entry, index) => ids.indexOf(entry) !== index))) problems.push(`${owner}: repeats answer id "${id}"`);
  exchange.turns.forEach((turn, index) => { problems.push(...turnProblems(`${owner} turn ${String(index + 1)}`, turn, reg)); });
  problems.push(...totalReliefProblems(owner, exchange, reg));
  problems.push(...checkRequestIntegrity(reg, owner, exchange));
  return problems;
}

export function checkExchangeIntegrity(reg: ContentRegistry): string[] {
  const problems = [...reg.exchanges.topics.values()].flatMap((topic) => topicProblems(reg, topic));
  for (const exchange of reg.exchanges.list) problems.push(...exchangeProblems(reg, exchange));
  // Each turn leaves one answer and each note one ask at most (slice 02), so the kept iterations always fit the list.
  const most = reg.exchanges.list.reduce((sum, exchange) => sum + exchange.turns.length + (exchange.requests.length > 0 ? 1 : 0), 0);
  if (most > STATEMENTS_PER_ITERATION_MAX) problems.push(`exchanges: ${String(most)} statements could be left in one iteration, and ${String(STATEMENTS_PER_ITERATION_MAX)} at most fit`);
  problems.push(...weightProblems(reg));
  return problems;
}
