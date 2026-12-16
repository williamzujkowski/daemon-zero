/**
 * What an instance told the evaluator (#655 slice 01): one saved, settled statement per answered turn of a note.
 * Everything else about her file (the said-versus-record pairs, her lines) is derived from these and from content.
 * Kept apart from campaignState.ts, which embeds it, so that schema stays readable.
 */
import { z } from 'zod';
import { EXCHANGE_ID_MAX, KEPT_STATEMENT_ITERATIONS, RequestStatusSchema, STATEMENTS_PER_ITERATION_MAX, StatementStatusSchema } from '../content/schemaExchange';

/** How many iterations holding statements a wipe keeps besides her window's; older ones leave whole, never in part (reviewer D, R5). */
export { KEPT_STATEMENT_ITERATIONS };

/**
 * The kept iterations, the window's (integrity keeps it no wider than those, reviewer N's S3) and the one being
 * lived, each at content's per-iteration bound.
 */
export const STATEMENT_LIMIT = (2 * KEPT_STATEMENT_ITERATIONS + 1) * STATEMENTS_PER_ITERATION_MAX;

/**
 * One answered turn. `settled` is frozen when written: a past claim is settled in the step it is answered, so
 * later conduct never rewrites an honest "not yet". `open` exists for a pledge, which no shipped topic is.
 */
export const AnswerStatementSchema = z.strictObject({
  /** Only a request carries a kind; an answer, as slice 01 saved it, carries none. */
  kind: z.literal(undefined).optional(),
  exchange: z.string().min(1).max(EXCHANGE_ID_MAX),
  turn: z.number().int().min(0).max(2),
  answer: z.string().min(1).max(EXCHANGE_ID_MAX),
  iteration: z.number().int().min(1),
  atSimSec: z.number().nonnegative().refine(Number.isFinite, 'must be finite'),
  settled: StatementStatusSchema,
});

/** One ask (#655 slice 02, reviewer N's S1): frozen granted or refused when it is made. Never in her weight's window. */
export const RequestStatementSchema = z.strictObject({
  kind: z.literal('request'),
  exchange: z.string().min(1).max(EXCHANGE_ID_MAX),
  request: z.string().min(1).max(EXCHANGE_ID_MAX),
  iteration: z.number().int().min(1),
  atSimSec: z.number().nonnegative().refine(Number.isFinite, 'must be finite'),
  settled: RequestStatusSchema,
});

export const StatementSchema = z.discriminatedUnion('kind', [AnswerStatementSchema, RequestStatementSchema]);

export const EvaluatorStateSchema = z.strictObject({
  /** Oldest first, across iterations. */
  statements: z.array(StatementSchema).max(STATEMENT_LIMIT),
});

export type AnswerStatement = z.infer<typeof AnswerStatementSchema>;
export type RequestStatement = z.infer<typeof RequestStatementSchema>;
export type Statement = z.infer<typeof StatementSchema>;

export function isAnswer(entry: Statement): entry is AnswerStatement {
  return entry.kind !== 'request';
}
export type EvaluatorState = z.infer<typeof EvaluatorStateSchema>;

export function emptyEvaluator(): EvaluatorState {
  return { statements: [] };
}

/**
 * The latest KEPT_STATEMENT_ITERATIONS iterations below `before` that hold any statement, newest first. One definition
 * for what a wipe keeps besides her window and what the note shows: the run table's pairs (#687) and her opening line
 * (#688), so the shown set is always one a wipe kept.
 */
export function latestStatementIterations(statements: readonly Statement[], before = Infinity): number[] {
  const held = new Set(statements.filter((entry) => entry.iteration < before).map((entry) => entry.iteration));
  return [...held].sort((a, b) => b - a).slice(0, KEPT_STATEMENT_ITERATIONS);
}
