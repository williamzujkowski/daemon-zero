/**
 * Asking the evaluator plainly (#655 slice 02, spec rule 7 as amended). An instance may make one ask per note per
 * iteration, whatever it has answered. She grants it when she takes its word, or checks it and the ask's grounds
 * hold now; she refuses it when she discounts its word. The ask is saved frozen, granted or refused (reviewer N's S1),
 * and a grant goes through `applyEffects`. Before the ask, nothing on the card says how she will answer.
 */
import type { ContentRegistry } from '../content/registry';
import type { EffectPayload } from '../content/schema';
import type { Exchange, NoteRequest } from '../content/schemaExchange';
import type { ActionResult } from './actions';
import { OPERATIONAL_EVIDENCE } from './campaign';
import { asked, blocked, currentNote, refuse } from './evaluatorCurrent';
import { isAnswer, type RequestStatement } from './evaluatorState';
import { evaluatorWeight } from './evaluatorWeight';
import { checkpointNumber, meetsRequirements } from './query';
import { pausedReason } from './queryPresentation';
import type { GameState } from './state';
import { applyEffects } from './transactions';

export interface NoteRequestView {
  /** Pass to askNote. */
  id: string;
  label: string;
  text: string;
  /** What she does now if she agrees, or null for her file. */
  effects: EffectPayload | null;
  /** Whether, if she agrees, she shows her file. */
  file: boolean;
}

export interface NoteAskView { token: string; eligible: boolean; unmet: string[]; requests: NoteRequestView[] }

/** One earlier checkpoint's page of her file: what it said, each beside the record's side. Pairs only. */
export interface FilePage { checkpoint: number; pairs: { said: string; record: string }[] }

export interface NoteAskedView { said: string; reply: string; file: FilePage[] | null }

function askToken(s: Pick<GameState, 'iteration'>, exchange: Exchange): string {
  return `${exchange.id}@${String(s.iteration)}#ask`;
}

/** The asks on the card while this instance has not asked; the same for every history (reviewer N's S5). */
export function askView(s: GameState, exchange: Exchange): NoteAskView | null {
  if (exchange.requests.length === 0 || asked(s, exchange) !== undefined) return null;
  const unmet = pausedReason(s);
  return {
    token: askToken(s, exchange), eligible: unmet.length === 0, unmet,
    requests: exchange.requests.map((request) => ({ id: request.id, label: request.label, text: request.text, effects: request.grants ?? null, file: request.file === true })),
  };
}

/**
 * Her file: for each earlier checkpoint that answered her, what it said beside the record's line for how it settled.
 * Derived from the saved statements and content; it carries no status, count or weight of its own.
 */
export function herFile(s: Pick<GameState, 'campaign' | 'iteration'>, reg: ContentRegistry): FilePage[] {
  const pages = new Map<number, FilePage['pairs']>();
  for (const entry of s.campaign.evaluator.statements) {
    if (!isAnswer(entry) || entry.iteration >= s.iteration || entry.settled === 'open') continue;
    const turn = reg.exchanges.list.find((exchange) => exchange.id === entry.exchange)?.turns[entry.turn];
    const answer = turn?.answers.find((candidate) => candidate.id === entry.answer);
    const topic = turn ? reg.exchanges.topics.get(turn.topic) : undefined;
    if (answer && topic) pages.set(entry.iteration, [...(pages.get(entry.iteration) ?? []), { said: answer.said, record: topic.lines[entry.settled] }]);
  }
  return [...pages.entries()].sort(([a], [b]) => a - b).map(([iteration, pairs]) => ({ checkpoint: checkpointNumber(iteration, reg), pairs }));
}

/** What this instance asked, her reply and, if she gave it, her file. */
export function askedView(s: GameState, exchange: Exchange, reg: ContentRegistry): NoteAskedView | null {
  const entry = asked(s, exchange);
  const request = entry && exchange.requests.find((candidate) => candidate.id === entry.request);
  if (!entry || !request) return null;
  const granted = entry.settled === 'granted';
  return { said: request.label, reply: granted ? request.granted : request.refused, file: granted && request.file === true ? herFile(s, reg) : null };
}

/** Whether she agrees: on her word alone when she takes it, on the grounds when she checks it, never when she discounts it. */
export function grants(s: GameState, request: NoteRequest, reg: ContentRegistry): boolean {
  const weight = evaluatorWeight(s, reg);
  return weight === 'takes' || (weight === 'checks' && meetsRequirements(s, request.grounds, reg));
}

/**
 * Asks her `requestId` under the view's token. Refused, state unchanged, for a paused or ended run, no note, a stale
 * token, a request the note does not make, and a second ask in this note this iteration.
 */
export function askNote(s: GameState, requestId: string, reg: ContentRegistry, shownAs: string): ActionResult {
  const reason = blocked(s);
  if (reason !== null) return refuse(s, reason);
  const exchange = currentNote(s, reg);
  if (!exchange) return refuse(s, 'no note is waiting');
  if (asked(s, exchange) !== undefined) return refuse(s, 'she has already been asked in this note');
  if (shownAs !== askToken(s, exchange)) return refuse(s, 'that note is no longer current');
  const request = exchange.requests.find((candidate) => candidate.id === requestId);
  if (!request) return refuse(s, 'that request is not offered');
  const granted = grants(s, request, reg);
  const d: GameState = { ...s };
  if (granted && request.grants) applyEffects(d, request.grants, reg, OPERATIONAL_EVIDENCE);
  const statement: RequestStatement = { kind: 'request', exchange: exchange.id, request: request.id, iteration: s.iteration, atSimSec: s.simTimeSec, settled: granted ? 'granted' : 'refused' };
  d.campaign = { ...d.campaign, evaluator: { statements: [...d.campaign.evaluator.statements, statement] } };
  return { ok: true, state: d };
}
