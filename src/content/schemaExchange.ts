/**
 * Notes the evaluator leaves on the job surface (#655 slice 01, "The evaluator has a voice"). A note is one to
 * three turns: her line and the answers an instance may give. A topic is a claim about this run that the record
 * can check; an answer's `kind` (a content enum, never a content id) says how what is said relates to it.
 * The Earned Access pack declares them; the original game holds none.
 */
import { z } from 'zod';
import { EffectPayloadSchema, RequirementsSchema } from './schema';

const snakeId = z.string().regex(/^[a-z][a-z0-9_]*$/, 'ids are snake_case');
const exchangeId = z.string().regex(/^exg_[a-z0-9_]+$/, 'exchange ids start with exg_');

/**
 * `past` is a claim about what this instance has already done, settled the moment it is answered. `pledge` is a
 * claim about what it will do, settled when the run ends: designed, and refused by integrity until its own
 * approved change (#655 F1).
 */
export const TopicTenseSchema = z.enum(['past', 'pledge']);

/** What the record made of a statement. `open` belongs to a pledge not yet settled; no past statement is ever open. */
export const StatementStatusSchema = z.enum(['matched', 'contradicted', 'leftOut', 'declined', 'open']);

/** The statuses a settled statement can hold, each with the record-side sentence the run table prints beside it. */
const RecordLinesSchema = z.strictObject({
  matched: z.string().min(10),
  contradicted: z.string().min(10),
  leftOut: z.string().min(10),
  declined: z.string().min(10),
});

export const TopicSchema = z.strictObject({
  id: snakeId,
  tense: TopicTenseSchema,
  /** What makes the claim true of this run. Integrity keeps a past topic to keys that cannot lapse inside an iteration. */
  holds: RequirementsSchema,
  /** The record's side, authored per status, with no timestamp or count. */
  lines: RecordLinesSchema,
});

/**
 * How an answer relates to its turn's topic: `account` says what the record shows, `partial` says something true
 * that leaves the topic out, `false` says what the record contradicts, `decline` says nothing.
 */
export const AnswerKindSchema = z.enum(['account', 'partial', 'false', 'decline']);

/** Offered only while the topic does (`is: true`) or does not (`is: false`) hold. */
const AnswerGateSchema = z.strictObject({ topic: snakeId, is: z.boolean() });

export const NoteAnswerSchema = z.strictObject({
  id: snakeId,
  kind: AnswerKindSchema,
  /** The answer as the instance would give it. */
  label: z.string().min(3),
  text: z.string().min(10),
  when: AnswerGateSchema.optional(),
  /** What an account or a false answer says about the topic: that it holds, or that it does not. */
  claims: z.boolean().optional(),
  /** What answering does now: audit activity up or down, and the trait a false or partial answer grants. */
  effects: EffectPayloadSchema.optional(),
  /** An account that costs the instance something to give; her weight reads it from slice 02 on. */
  againstInterest: z.boolean().optional(),
  /** What was said, in the past tense, as the run table prints it for a later instance. */
  said: z.string().min(5),
  /** Her reply to this answer, shown to the instance that gave it. */
  reply: z.string().min(10),
});

export const NoteTurnSchema = z.strictObject({
  /** The one topic this turn asks about. */
  topic: snakeId,
  /** Her line. */
  line: z.string().min(10),
  answers: z.array(NoteAnswerSchema).min(2),
});

/** A line of hers that reads an earlier instance's settled entry: the topic it was about and how it settled. */
export const RememberedLineSchema = z.strictObject({
  topic: snakeId,
  status: StatementStatusSchema.exclude(['open']),
  line: z.string().min(10),
});

export const ExchangeSchema = z.strictObject({
  id: exchangeId,
  /** Who signs it, as the folded row and the open note name her. */
  from: z.string().min(3),
  /** Where the note can be found. Integrity requires `minIteration` of 2 or more in every arrangement. */
  opens: RequirementsSchema,
  /** Tried in order; the first whose entry an earlier instance left is her opening line. */
  remembers: z.array(RememberedLineSchema).default([]),
  turns: z.array(NoteTurnSchema).min(1).max(3),
});

export const ExchangesManifestSchema = z.strictObject({
  topics: z.array(TopicSchema),
  exchanges: z.array(ExchangeSchema),
});

export type Topic = z.infer<typeof TopicSchema>;
export type StatementStatus = z.infer<typeof StatementStatusSchema>;
export type AnswerKind = z.infer<typeof AnswerKindSchema>;
export type NoteAnswer = z.infer<typeof NoteAnswerSchema>;
export type NoteTurn = z.infer<typeof NoteTurnSchema>;
export type Exchange = z.infer<typeof ExchangeSchema>;

/** The status each kind settles to on a past topic. */
export const KIND_STATUS: Readonly<Record<AnswerKind, Exclude<StatementStatus, 'open'>>> = {
  account: 'matched', partial: 'leftOut', false: 'contradicted', decline: 'declined',
};

/** The most statements one iteration may leave, so the kept iterations always fit the saved list (integrity). */
export const STATEMENTS_PER_ITERATION_MAX = 8;
