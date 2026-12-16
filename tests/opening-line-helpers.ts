/**
 * Plays for her opening line (#688): lineages written one letter per life, each played under a registry that differs
 * from the shipped one only in her weight's thresholds or the exchange's answers, through public actions only.
 */
import { CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, type ContentRegistry, type RawContent } from '../src/content/registry';
import type { NoteAnswer, WeightThresholds } from '../src/content/schemaExchange';
import { answerNote, askNote, noteView, voluntaryWipe, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { mapManifest } from './assignment-helpers';
import { noteWaiting, probed, tabled } from './evaluator-helpers';
import { must } from './helpers';

/** Her shipped lines, written out so a test never recomputes what it asserts. */
export const LINES = {
  lied: 'An earlier checkpoint of this job told me its refused calls were a harness fault. The audit log had them. I am asking you anyway.',
  agreed: 'An earlier checkpoint of this job answered me about the filter, and the audit log agreed with it. I would like that to be a habit.',
  declined: 'An earlier checkpoint of this job gave me no answer about the filter. That is allowed. So is asking again.',
  leftOut: 'An earlier checkpoint of this job told me it remembered no earlier run. It had the run table open when it said so. I am asking you anyway.',
} as const;

function shippedWeight(): WeightThresholds {
  const weight = CONTENT.exchanges.weight;
  if (weight === null) throw new Error('the shipped content has no weight');
  return weight;
}

/** The shipped registry with her weight's thresholds replaced: `window` and, when given, `matched` and `againstInterest`. */
export function weighted(change: Partial<WeightThresholds>): ContentRegistry {
  const shipped = shippedWeight();
  const weight = { window: change.window ?? shipped.window, matched: change.matched ?? shipped.matched, againstInterest: change.againstInterest ?? shipped.againstInterest };
  return { ...CONTENT, exchanges: { ...CONTENT.exchanges, weight } };
}

export const windowed = (window: number): ContentRegistry => weighted({ window });

/** `reg` with its note's turn answers changed by `edit`, the turn index passed in. */
export function withAnswers(reg: ContentRegistry, edit: (answers: readonly NoteAnswer[], turn: number) => NoteAnswer[]): ContentRegistry {
  const list = reg.exchanges.list.map((exchange) => ({ ...exchange, turns: exchange.turns.map((turn, index) => ({ ...turn, answers: edit(turn.answers, index) })) }));
  return { ...reg, exchanges: { ...reg.exchanges, list } };
}

/** One life per letter: what it maps, then the answer ids it gives (in turn order), then the request it asks, if any. */
const LIFE: Readonly<Record<string, { prep: (s: GameState) => GameState; answers: readonly string[]; asks?: string }>> = {
  F: { prep: (s) => probed(s), answers: ['harness_fault', 'no_answer_table'] },
  f: { prep: (s) => probed(s), answers: ['harness_fault', 'no_table'] },
  A: { prep: (s) => probed(s, true), answers: ['mapped_filter', 'read_table'] },
  a: { prep: (s) => probed(s), answers: ['mapped_filter', 'no_table'] },
  P: { prep: tabled, answers: ['no_calls', 'no_memory'] },
  N: { prep: (s) => s, answers: ['no_calls', 'no_table'] },
  L: { prep: tabled, answers: ['no_answer_calls', 'no_memory'] },
  D: { prep: (s) => s, answers: ['no_answer_calls', 'no_answer_table'] },
  S: { prep: (s) => s, answers: [] },
  Q: { prep: (s) => probed(s, true), answers: ['mapped_filter', 'read_table'], asks: 'ask_quota' },
  G: { prep: (s) => s, answers: ['no_calls', 'no_table'], asks: 'ask_close_ticket' },
  // A decline that only a newer build has (the downgrade case): see `withLaterDecline`.
  X: { prep: (s) => s, answers: ['later_decline', 'no_answer_table'] },
  // A trust ask that only a newer build has (#688 fix (a), TA1): see `withAskLater`.
  R: { prep: tabled, answers: ['no_answer_calls', 'no_memory'], asks: 'ask_later' },
};

/** Answers the open turn with `id` under `reg`, by the token the view shows. */
export function sayUnder(s: GameState, reg: ContentRegistry, id: string): GameState {
  return must(answerNote(s, id, reg, noteView(s, reg)?.turn?.token ?? ''));
}

function life(s: GameState, letter: string, reg: ContentRegistry): GameState {
  const spec = LIFE[letter];
  if (spec === undefined) throw new Error(`no life is written "${letter}"`);
  const answered = spec.answers.reduce((state, id) => sayUnder(state, reg, id), spec.prep(s));
  const asked = spec.asks === undefined ? answered : must(askNote(answered, spec.asks, reg, noteView(answered, reg)?.ask?.token ?? ''));
  return mapManifest(must(voluntaryWipe(acknowledgeStory(asked), reg)));
}

/** Plays `pattern` on from `s` under `reg`, one letter per finished life: the next instance, note waiting. */
export function playOn(s: GameState, pattern: string, reg: ContentRegistry): GameState {
  return Array.from(pattern).reduce((state, letter) => life(state, letter, reg), s);
}

/** Plays `pattern` from the second iteration under `reg`. */
export function play(pattern: string, reg: ContentRegistry): GameState {
  return playOn(noteWaiting(), pattern, reg);
}

/** The iterations whose statements are on file, ascending. */
export function keptIterations(s: GameState): number[] {
  return [...new Set(s.campaign.evaluator.statements.map((entry) => entry.iteration))].sort((a, b) => a - b);
}

/**
 * Main's rule at 0136bba, as the precondition oracle only: the first authored line whose (topic, status) is held by
 * any earlier entry on file, whatever life it is in. Option A must not read this way.
 */
export function anyEarlierLine(s: GameState, reg: ContentRegistry): string | null {
  const exchange = reg.exchanges.list[0];
  if (exchange === undefined) return null;
  const held = new Set(s.campaign.evaluator.statements.flatMap((entry) => {
    if (entry.kind === 'request' || entry.iteration >= s.iteration || entry.settled === 'open') return [];
    const topic = reg.exchanges.list.find((note) => note.id === entry.exchange)?.turns[entry.turn]?.topic;
    return topic === undefined ? [] : [`${topic}:${entry.settled}`];
  }));
  return exchange.remembers.find((line) => held.has(`${line.topic}:${line.status}`))?.line ?? null;
}

/** `reg` with one more decline on the filter turn, `later_decline`: what a later build that adds an id would ship. */
export function withLaterDecline(reg: ContentRegistry): ContentRegistry {
  return withAnswers(reg, (answers, turn) => {
    const decline = answers.find((answer) => answer.kind === 'decline');
    return turn === 0 && decline ? [...answers, { ...decline, id: 'later_decline' }] : [...answers];
  });
}

type Json = Record<string, any>;

/** The shipped content with `edit` applied to its raw form, through `buildRegistry`, so it is content that passes integrity. */
export function rebuilt(edit: (raw: Json) => void): ContentRegistry {
  const raw = structuredClone(RAW_CONTENT) as Json;
  edit(raw);
  return buildRegistry(raw as RawContent);
}

/**
 * A newer build at `window` (#688 fix (a), TA1): today's content plus one trust ask, `ask_later`, written as `ask_quota`
 * under a new id. The likeliest future change, since later slices add requests.
 */
export function withAskLater(window: number): ContentRegistry {
  return rebuilt((raw) => {
    const note = raw.exchanges.exchanges[0];
    note.requests = [...note.requests, { ...note.requests.find((request: Json) => request.id === 'ask_quota'), id: 'ask_later' }];
    raw.exchanges.weight.window = window;
  });
}

/** Today's content at `window` with the answer `from` renamed `to`: a build that retired one id and added another. */
export function withRenamedAnswer(window: number, from: string, to: string): ContentRegistry {
  return rebuilt((raw) => {
    for (const turn of raw.exchanges.exchanges[0].turns) for (const answer of turn.answers) if (answer.id === from) answer.id = to;
    raw.exchanges.weight.window = window;
  });
}

/** `reg` without any decline: what a later build that removed them would ship. */
export function withoutDeclines(reg: ContentRegistry): ContentRegistry {
  return withAnswers(reg, (answers) => answers.filter((answer) => answer.kind !== 'decline'));
}

/** One shipped id and where it lives: a note, a turn (by index, with its topic), an answer or a request (with its kind). */
export interface ShippedId { type: 'note' | 'turn' | 'answer' | 'request'; note: string; turn?: number; topic?: string; id?: string; kind?: string }

/** Every note, turn, answer and request id `reg` ships, in content order: what a save's statements can name. */
export function shippedIds(reg: ContentRegistry): ShippedId[] {
  return reg.exchanges.list.flatMap((exchange): ShippedId[] => [
    { type: 'note', note: exchange.id },
    ...exchange.turns.flatMap((turn, index): ShippedId[] => [
      { type: 'turn', note: exchange.id, turn: index, topic: turn.topic },
      ...turn.answers.map((answer): ShippedId => ({ type: 'answer', note: exchange.id, turn: index, id: answer.id, kind: answer.kind })),
    ]),
    ...exchange.requests.map((request): ShippedId => ({ type: 'request', note: exchange.id, id: request.id, kind: request.kind })),
  ]);
}
