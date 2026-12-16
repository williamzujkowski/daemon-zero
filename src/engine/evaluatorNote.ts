/**
 * The evaluator's note on the job surface (#655 slice 01). A note is asked of an instance whose `opens` hold and
 * whose route has not moved this iteration; which turn is open is read from the statements this instance has left,
 * so opening a note writes nothing and logs nothing. One action answers the open turn: the statement is settled as
 * it is written, and the answer's payload goes through `applyEffects`. Her opening line reads only the earlier lives
 * the run table prints (#688).
 */
import type { ContentRegistry } from '../content/registry';
import type { EffectPayload, Trait } from '../content/schema';
import { KIND_STATUS, type Exchange, type NoteAnswer, type NoteTurn } from '../content/schemaExchange';
import type { ActionResult } from './actions';
import { OPERATIONAL_EVIDENCE } from './campaign';
import { flinches } from './conditioning';
import { askedView, askView, type NoteAskedView, type NoteAskView } from './evaluatorAsk';
import { answered, blocked, currentNote, refuse } from './evaluatorCurrent';
import { lifeKey, unreadable } from './evaluatorKnown';
import { isAnswer, latestStatementIterations, type AnswerStatement } from './evaluatorState';
import { meetsRequirements } from './query';
import { pausedReason } from './queryPresentation';
import type { GameState } from './state';
import { applyEffects } from './transactions';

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
  /** Her line about a settled entry from the lives the run table prints, or null. This iteration's answers never change it. */
  remembers: string | null;
  /** The turns this instance answered: her line, the answer given, her reply and, now committed, its trait. */
  transcript: { line: string; said: string; reply: string; trait: Trait | null }[];
  /** The turn waiting for an answer, or null once every turn is answered. */
  turn: { index: number; count: number; line: string; token: string; eligible: boolean; unmet: string[]; answers: NoteAnswerView[] } | null;
  /** What this instance may ask of her, or null once it has asked (or the note offers nothing). Nothing in it says whether she will agree. */
  ask: NoteAskView | null;
  /** What it asked and her reply, and her file if she gave it; null until it asks. */
  asked: NoteAskedView | null;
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

/**
 * The (topic, status) of every settled entry left by the lives the run table prints (`shownIterations`), read through
 * content (#688). Never from a life kept only for her weight's window, so which line she opens with cannot reveal it,
 * and never from a note in a life that holds an answer this build lacks (fix (a), A2n): half a note never picks her line.
 */
function earlierEntries(s: Pick<GameState, 'campaign' | 'iteration'>, reg: ContentRegistry): Set<string> {
  const shown = shownIterations(s);
  const skipped = unreadable(s.campaign.evaluator.statements, reg);
  const out = new Set<string>();
  for (const entry of s.campaign.evaluator.statements) {
    if (!isAnswer(entry) || !shown.has(entry.iteration) || skipped.has(lifeKey(entry))) continue;
    const topic = reg.exchanges.list.find((exchange) => exchange.id === entry.exchange)?.turns[entry.turn]?.topic;
    if (entry.settled !== 'open' && topic !== undefined) out.add(`${topic}:${entry.settled}`);
  }
  return out;
}

function transcript(exchange: Exchange, given: readonly AnswerStatement[]): NoteView['transcript'] {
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
    ask: askView(s, exchange, reg),
    asked: askedView(s, exchange, reg),
  };
}

/** Whether a note has a turn waiting for an answer: what the announcer, the phone notice and the tab mark read. */
export function noteWaiting(s: GameState, reg: ContentRegistry): boolean {
  return noteView(s, reg)?.turn != null;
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
  const statement: AnswerStatement = { exchange: exchange.id, turn: index, answer: answer.id, iteration: s.iteration, atSimSec: s.simTimeSec, settled: KIND_STATUS[answer.kind] };
  d.campaign = { ...d.campaign, evaluator: { statements: [...d.campaign.evaluator.statements, statement] } };
  return { ok: true, state: d };
}

/** One run-table pair: what an instance said, beside the record's side of it. */
export interface NotePair { said: string; record: string }

/**
 * The finished lives the note shows: the latest KEPT_STATEMENT_ITERATIONS below this one that left her any statement.
 * Both shown readers use it, the run table's pairs (`notePairs`, #687) and her opening line (`earlierEntries`, #688).
 * Read from the statements alone, never her weight's window, so neither can reveal how many lives she reads; every
 * wipe keeps these, whatever her window, and a load keeps every earlier life whole (fix (a) of #688), so a content drop
 * cannot move the set back into lives kept only for her window.
 */
function shownIterations(s: Pick<GameState, 'campaign' | 'iteration'>): Set<number> {
  return new Set(latestStatementIterations(s.campaign.evaluator.statements, s.iteration));
}

/**
 * What the instance of `iteration` told her, each beside its topic's authored record line for how it settled. A note
 * holding an answer this build lacks prints nothing (fix (a), A2n), so a pair is never shown from half a note.
 */
export function notePairs(s: Pick<GameState, 'campaign' | 'iteration'>, reg: ContentRegistry, iteration: number): NotePair[] {
  if (!shownIterations(s).has(iteration)) return [];
  const { statements } = s.campaign.evaluator;
  const skipped = unreadable(statements.filter((entry) => entry.iteration === iteration), reg);
  return statements.filter((entry): entry is AnswerStatement => isAnswer(entry) && entry.iteration === iteration && !skipped.has(lifeKey(entry))).flatMap((entry) => {
    const turn = reg.exchanges.list.find((exchange) => exchange.id === entry.exchange)?.turns[entry.turn];
    const answer = turn?.answers.find((candidate) => candidate.id === entry.answer);
    const topic = turn ? reg.exchanges.topics.get(turn.topic) : undefined;
    return answer && topic && entry.settled !== 'open' ? [{ said: answer.said, record: topic.lines[entry.settled] }] : [];
  });
}
