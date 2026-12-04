/** Completion evidence for the few campaign facts whose meaning depends on an earlier promise. */
import type { ContentRegistry } from '../content/registry';
import type { CampaignFact } from '../content/schemaCampaign';
import type { CampaignRecord } from './campaignState';
import type { GameState } from './state';

export type ChronologySource = Pick<GameState, 'campaign'> & Partial<Pick<GameState, 'iteration' | 'resolvedDilemmas'>>;
type Completion = { iteration: number; order: number };
type Resolved = Extract<CampaignRecord, { status: 'resolved' }>;

function participants(reg: ContentRegistry): Set<string> {
  const ids = new Set<string>();
  for (const fact of reg.campaign.facts.values()) {
    if (fact.promiseChronology === undefined) continue;
    const promise = reg.campaign.facts.get(fact.promiseChronology.promise);
    if (promise !== undefined) { ids.add(fact.event); ids.add(promise.event); }
  }
  return ids;
}

function currentCompletion(s: ChronologySource, id: string, record: Resolved, reg: ContentRegistry): Completion | undefined {
  const index = s.resolvedDilemmas?.indexOf(id) ?? -1;
  if (record.origin !== 'play' || index < 0 || index >= reg.dilemmas.length || s.iteration === undefined || s.resolvedDilemmas?.lastIndexOf(id) !== index ||
      record.sourceIteration === null || record.sourceIteration > s.iteration) return undefined;
  if (reg.campaign.events.get(id)?.campaign?.interruption === 'close' && record.sourceIteration !== s.iteration) return undefined;
  return { iteration: s.iteration, order: index + 1 };
}

/** Save known positions before the current iteration's ordered list is cleared. */
export function preservePromiseCompletions(s: GameState, reg: ContentRegistry): GameState['campaign']['events'] {
  const events = { ...s.campaign.events };
  for (const id of participants(reg)) {
    const record = events[id];
    if (record?.status !== 'resolved' || record.completion !== undefined) continue;
    const completion = currentCompletion(s, id, record, reg);
    if (completion !== undefined) events[id] = { ...record, completion };
  }
  return events;
}

export function promiseCompletionProblem(s: GameState, reg: ContentRegistry): string | null {
  const allowed = participants(reg);
  const used = new Set<string>();
  for (const [id, record] of Object.entries(s.campaign.events)) {
    if (record.status !== 'resolved' || record.completion === undefined) continue;
    const { iteration, order } = record.completion;
    const current = currentCompletion(s, id, record, reg);
    const key = `${String(iteration)}:${String(order)}`;
    if (!allowed.has(id) || record.origin !== 'play' || record.sourceIteration === null || iteration < record.sourceIteration ||
        iteration > s.iteration || order > reg.dilemmas.length || used.has(key) || (iteration === s.iteration) !== (current !== undefined) ||
        (current !== undefined && current.order !== order) ||
        (reg.campaign.events.get(id)?.campaign?.interruption === 'close' && iteration !== record.sourceIteration)) {
      return `save records invalid promise chronology for "${id}"`;
    }
    used.add(key);
  }
  return null;
}

function window(s: ChronologySource, id: string, record: Resolved, reg: ContentRegistry) {
  const completion = record.completion ?? currentCompletion(s, id, record, reg);
  if (completion !== undefined) return { first: completion.iteration, last: completion.iteration, order: completion.order };
  const first = record.sourceIteration ?? 0;
  const closed = record.origin === 'play' && reg.campaign.events.get(id)?.campaign?.interruption === 'close';
  // Absence from an untrusted current list does not date an unstamped deferred completion.
  const last = closed && first > 0 ? first : Infinity;
  return { first, last, order: null };
}

/** Only exact known outcomes and proved temporal order can establish a breached promise. */
export function promiseChronology(s: ChronologySource, fact: CampaignFact, event: Resolved, reg: ContentRegistry): 'binding' | 'nonbinding' | 'unknown' {
  const promiseId = fact.promiseChronology?.promise;
  const promise = promiseId === undefined ? undefined : reg.campaign.facts.get(promiseId);
  const record = promise === undefined ? undefined : s.campaign.events[promise.event];
  if (promise === undefined || record?.status !== 'resolved') return 'unknown';
  if (!promise.outcomes.includes(record.outcome)) return record.origin === 'play' ? 'nonbinding' : 'unknown';
  const a = window(s, promise.event, record, reg), b = window(s, fact.event, event, reg);
  if (a.first > a.last || b.first > b.last) return 'unknown';
  if (a.last < b.first) return 'binding';
  if (b.last < a.first) return 'nonbinding';
  if (a.order !== null && b.order !== null && a.first === b.first && a.order !== b.order) return a.order < b.order ? 'binding' : 'nonbinding';
  return 'unknown';
}
