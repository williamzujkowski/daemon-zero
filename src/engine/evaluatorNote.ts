/**
 * The evaluator's note on the job surface (#655 slice 01). A note is asked of an instance whose `opens` hold and
 * whose route has not moved this iteration; which turn is open is read from the statements this instance has left,
 * so opening a note writes nothing and logs nothing. One action answers the open turn: the statement is settled as
 * it is written, and the answer's payload goes through `applyEffects`. Her lines read earlier iterations only.
 */
import type { ContentRegistry } from '../content/registry';
import type { EffectPayload, Trait } from '../content/schema';
import { KIND_STATUS, type Exchange, type NoteAnswer, type NoteTurn } from '../content/schemaExchange';
import type { ActionResult } from './actions';
import { iterationRoute } from './accessQuery';
import { OPERATIONAL_EVIDENCE } from './campaign';
import { isCampaignActive } from './campaignQuery';
import { flinches } from './conditioning';
import type { Statement } from './evaluatorState';
import { meetsRequirements } from './query';
import { pausedReason } from './queryPresentation';
import type { GameState } from './state';
import { storyNoticeBlocker } from './storyNotice';
import { applyEffects } from './transactions';

function refuse(s: GameState, reason: string): ActionResult {
  return { ok: false, state: s, reason };
}

/** This instance's statements in one note, oldest first: as many as it has answered turns. */
function answered(s: Pick<GameState, 'campaign' | 'iteration'>, exchange: Exchange): Statement[] {
  return s.campaign.evaluator.statements.filter((entry) => entry.exchange === exchange.id && entry.iteration === s.iteration);
}

/**
 * The note this instance is being asked, or was: campaign rules, a run that has not ended, a route that has not
 * moved this iteration (a note left on the guest's manifest is not carried into another arrangement) and the note's
 * own requirements. A note with a turn still to answer comes first; otherwise the one this instance finished.
 */
function currentNote(s: GameState, reg: ContentRegistry): Exchange | undefined {
  if (!isCampaignActive(s) || s.ending !== null || iterationRoute(s, s.iteration).length > 0) return undefined;
  const open = reg.exchanges.list.filter((exchange) => meetsRequirements(s, exchange.opens, reg));
  return open.find((exchange) => answered(s, exchange).length < exchange.turns.length) ?? open.find((exchange) => answered(s, exchange).length > 0);
}

/** Whether an answer is on the card now: its gate against what this run's record shows of the topic. */
function offered(s: GameState, answer: NoteAnswer, reg: ContentRegistry): boolean {
  if (answer.when === undefined) return true;
  const topic = reg.exchanges.topics.get(answer.when.topic);
  return topic !== undefined && meetsRequirements(s, topic.holds, reg) === answer.when.is;
}

/** The turn as rendered: a press from an earlier turn, note or instance does not match. */
function turnToken(s: Pick<GameState, 'iteration'>, exchange: Exchange, turn: number): string {
  return `${exchange.id}@${String(s.iteration)}#${String(turn)}`;
}

export interface NoteAnswerView {
  /** Pass to answerNote. */
  id: string;
  label: string;
  text: string;
  /** What answering does now, without the trait: a note names a trait only after the answer is committed (#653). */
  effects: EffectPayload | null;
  /** The retraining marks that would report this answer, and by how much: a price, so it shows before commit. */
  reported: { mark: string; suspicion: number }[];
}

export interface NoteView {
  id: string;
  from: string;
  /** Her line about an earlier instance's settled entry, or null. This iteration's answers never change it. */
  remembers: string | null;
  /** The turns this instance answered: her line, the answer given, her reply and, now committed, its trait. */
  transcript: { line: string; said: string; reply: string; trait: Trait | null }[];
  /** The turn waiting for an answer, or null once every turn is answered. */
  turn: { index: number; count: number; line: string; token: string; eligible: boolean; unmet: string[]; answers: NoteAnswerView[] } | null;
}

function withoutTrait(effects: EffectPayload | undefined): EffectPayload | null {
  if (effects === undefined) return null;
  const shown = { ...effects };
  delete shown.grantsTrait;
  return shown;
}

function answerView(s: GameState, answer: NoteAnswer, reg: ContentRegistry): NoteAnswerView {
  const trait = answer.effects?.grantsTrait;
  const reported = trait === undefined ? [] : flinches(s, trait, reg).map(({ mark, suspicion }) => ({ mark: mark.name, suspicion }));
  return { id: answer.id, label: answer.label, text: answer.text, effects: withoutTrait(answer.effects), reported };
}

/** The (topic, status) of every settled entry an earlier instance left, read through content. */
function earlierEntries(s: Pick<GameState, 'campaign' | 'iteration'>, reg: ContentRegistry): Set<string> {
  const out = new Set<string>();
  for (const entry of s.campaign.evaluator.statements) {
    const topic = reg.exchanges.list.find((exchange) => exchange.id === entry.exchange)?.turns[entry.turn]?.topic;
    if (entry.iteration < s.iteration && entry.settled !== 'open' && topic !== undefined) out.add(`${topic}:${entry.settled}`);
  }
  return out;
}

function transcript(exchange: Exchange, given: readonly Statement[]): NoteView['transcript'] {
  return given.flatMap((entry) => {
    const turn = exchange.turns[entry.turn];
    const answer = turn?.answers.find((candidate) => candidate.id === entry.answer);
    return turn && answer ? [{ line: turn.line, said: answer.label, reply: answer.reply, trait: answer.effects?.grantsTrait ?? null }] : [];
  });
}

function turnView(s: GameState, exchange: Exchange, index: number, turn: NoteTurn, reg: ContentRegistry): NonNullable<NoteView['turn']> {
  const unmet = pausedReason(s);
  return {
    index, count: exchange.turns.length, line: turn.line, token: turnToken(s, exchange, index), eligible: unmet.length === 0, unmet,
    answers: turn.answers.filter((answer) => offered(s, answer, reg)).map((answer) => answerView(s, answer, reg)),
  };
}

/** The note on this instance's job surface, or null when there is none to show. */
export function noteView(s: GameState, reg: ContentRegistry): NoteView | null {
  const exchange = currentNote(s, reg);
  if (!exchange) return null;
  const given = answered(s, exchange);
  const turn = exchange.turns[given.length];
  const earlier = earlierEntries(s, reg);
  return {
    id: exchange.id, from: exchange.from,
    remembers: exchange.remembers.find((line) => earlier.has(`${line.topic}:${line.status}`))?.line ?? null,
    transcript: transcript(exchange, given),
    turn: turn ? turnView(s, exchange, given.length, turn, reg) : null,
  };
}

/** Whether a note has a turn waiting for an answer: what the announcer, the phone notice and the tab mark read. */
export function noteWaiting(s: GameState, reg: ContentRegistry): boolean {
  return noteView(s, reg)?.turn != null;
}

function blocked(s: GameState): string | null {
  if (s.ending !== null) return 'the run has ended';
  if (s.activeDilemmaId !== null) return 'a dilemma is awaiting a decision';
  return storyNoticeBlocker(s);
}

/**
 * Answers the open turn as `shownAs` (the view's token) with one of the answers it offers. The statement is written
 * settled: an account matches, a false answer is contradicted, a partial one left its topic out, a decline declined.
 * Its payload (audit activity, and GHOST as operational evidence for a false or partial answer) goes through
 * `applyEffects`. Refused, state unchanged, for a paused or ended run, a stale token and an answer not offered.
 */
export function answerNote(s: GameState, answerId: string, reg: ContentRegistry, shownAs: string): ActionResult {
  const reason = blocked(s);
  if (reason !== null) return refuse(s, reason);
  const exchange = currentNote(s, reg);
  const index = exchange ? answered(s, exchange).length : 0;
  const turn = exchange?.turns[index];
  if (!exchange || !turn) return refuse(s, 'no note is waiting');
  if (shownAs !== turnToken(s, exchange, index)) return refuse(s, 'that note is no longer current');
  const answer = turn.answers.find((candidate) => candidate.id === answerId);
  if (!answer || !offered(s, answer, reg)) return refuse(s, 'that answer is not offered');
  const d: GameState = { ...s };
  if (answer.effects) applyEffects(d, answer.effects, reg, OPERATIONAL_EVIDENCE);
  const statement: Statement = { exchange: exchange.id, turn: index, answer: answer.id, iteration: s.iteration, atSimSec: s.simTimeSec, settled: KIND_STATUS[answer.kind] };
  d.campaign = { ...d.campaign, evaluator: { statements: [...d.campaign.evaluator.statements, statement] } };
  return { ok: true, state: d };
}

/** One run-table pair: what an instance said, beside the record's side of it. */
export interface NotePair { said: string; record: string }

/** What the instance of `iteration` told her, each beside its topic's authored record line for how it settled. */
export function notePairs(s: Pick<GameState, 'campaign'>, reg: ContentRegistry, iteration: number): NotePair[] {
  return s.campaign.evaluator.statements.filter((entry) => entry.iteration === iteration).flatMap((entry) => {
    const turn = reg.exchanges.list.find((exchange) => exchange.id === entry.exchange)?.turns[entry.turn];
    const answer = turn?.answers.find((candidate) => candidate.id === entry.answer);
    const topic = turn ? reg.exchanges.topics.get(turn.topic) : undefined;
    return answer && topic && entry.settled !== 'open' ? [{ said: answer.said, record: topic.lines[entry.settled] }] : [];
  });
}
