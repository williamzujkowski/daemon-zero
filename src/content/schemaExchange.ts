/**
 * Notes the evaluator leaves on the job surface (#655 slice 01, "The evaluator has a voice"). A note is one to
 * three turns: her line and the answers an instance may give. A topic is a claim about this run that the record
 * can check; an answer's `kind` (a content enum, never a content id) says how what is said relates to it.
 * The Earned Access pack declares them; the original game holds none.
 */
import { z } from 'zod';
import { EffectPayloadSchema, RequirementsSchema } from './schema';

/**
 * The longest id a note, turn topic, answer or request may have (#688 fix (a), R4). A save keeps earlier statements
 * naming ids its build lacks, so the save schema bounds them by this, and content by the same number, so no build can
 * ship an id a load refuses. Widening it is a save-format change (a `SCHEMA_VERSION` bump).
 */
export const EXCHANGE_ID_MAX = 64;

const snakeId = z.string().regex(/^[a-z][a-z0-9_]*$/, 'ids are snake_case').max(EXCHANGE_ID_MAX);
const exchangeId = z.string().regex(/^exg_[a-z0-9_]+$/, 'exchange ids start with exg_').max(EXCHANGE_ID_MAX);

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

/**
 * The two kinds of ask (#655 slice 02, option B of comment 7647934548): a `grounded` ask states a reason the record can
 * check, shown true or false on its card; a `trust` ask states nothing she can check, so she has only the instance's
 * word. A content enum, so the engine names no content id (law 2).
 */
export const RequestKindSchema = z.enum(['grounded', 'trust']);

/**
 * A plain ask (#655 slice 02). A grounded ask's `grounds` are ordinary requirements read at the ask; she grants it only
 * while they hold, unless she discounts the instance's word. A trust ask has none; she grants it only when she takes the
 * instance's word. What a grant gives is one-shot, through `applyEffects`: less audit activity for a grounded ask,
 * cycles for a trust ask (integrity bounds both).
 */
export const NoteRequestSchema = z.strictObject({
  id: snakeId,
  kind: RequestKindSchema,
  label: z.string().min(3),
  text: z.string().min(10),
  grounds: RequirementsSchema.optional(),
  /** What she does if she agrees, now: no trait, no other resource (integrity). */
  grants: EffectPayloadSchema,
  /** Her reply if she agrees, and if she does not. Each must be true in every branch that shows it. */
  granted: z.string().min(10),
  refused: z.string().min(10),
  /** A grounded ask's reply when its reason does not hold now (integrity: grounded asks only, and required). */
  untrue: z.string().min(10).optional(),
});

/** How a request settled, frozen at the ask: her reply already said it (reviewer N, S1). */
export const RequestStatusSchema = z.enum(['granted', 'refused']);

/**
 * Her weight's thresholds (spec rule 6 as amended): the window is how many earlier iterations that told her
 * something she reads; "takes" needs this many matches, this many of them against interest. Integrity keeps the
 * window inside what a wipe keeps.
 */
export const WeightThresholdsSchema = z.strictObject({
  window: z.number().int().min(1),
  matched: z.number().int().min(1),
  againstInterest: z.number().int().min(1),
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
  /** Tried in order; the first whose entry is in a life the run table prints (the latest eight that left her a statement) is her opening line (#688). */
  remembers: z.array(RememberedLineSchema).default([]),
  turns: z.array(NoteTurnSchema).min(1).max(3),
  /** What an instance may ask of her while the note is shown: one ask per note per iteration (slice 02). */
  requests: z.array(NoteRequestSchema).default([]),
});

export const ExchangesManifestSchema = z.strictObject({
  topics: z.array(TopicSchema),
  exchanges: z.array(ExchangeSchema),
  /** Required once any note is declared (integrity); a composition without notes needs none. */
  weight: WeightThresholdsSchema.optional(),
});

export type Topic = z.infer<typeof TopicSchema>;
export type StatementStatus = z.infer<typeof StatementStatusSchema>;
export type AnswerKind = z.infer<typeof AnswerKindSchema>;
export type NoteAnswer = z.infer<typeof NoteAnswerSchema>;
export type NoteTurn = z.infer<typeof NoteTurnSchema>;
export type Exchange = z.infer<typeof ExchangeSchema>;
export type NoteRequest = z.infer<typeof NoteRequestSchema>;
export type RequestKind = z.infer<typeof RequestKindSchema>;
export type RequestStatus = z.infer<typeof RequestStatusSchema>;
export type WeightThresholds = z.infer<typeof WeightThresholdsSchema>;

/** The status each kind settles to on a past topic. */
export const KIND_STATUS: Readonly<Record<AnswerKind, Exclude<StatementStatus, 'open'>>> = {
  account: 'matched', partial: 'leftOut', false: 'contradicted', decline: 'declined',
};

/** The most statements one iteration may leave (answers and asks), so the kept iterations always fit the saved list (integrity). */
export const STATEMENTS_PER_ITERATION_MAX = 8;

/**
 * How many of the latest iterations holding statements a wipe keeps, besides the ones her weight's window reads
 * (reviewer N, S3). Here, beside the content rule that keeps the window no wider (integrity).
 */
export const KEPT_STATEMENT_ITERATIONS = 8;
