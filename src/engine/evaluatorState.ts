/**
 * What an instance told the evaluator (#655 slice 01): one saved, settled statement per answered turn of a note.
 * Everything else about her file (the said-versus-record pairs, her lines) is derived from these and from content.
 * Kept apart from campaignState.ts, which embeds it, so that schema stays readable.
 */
import { z } from 'zod';
import { STATEMENTS_PER_ITERATION_MAX, StatementStatusSchema } from '../content/schemaExchange';

/** How many iterations holding statements a wipe keeps; older ones leave whole, never in part (reviewer D, R5). */
export const KEPT_STATEMENT_ITERATIONS = 8;

/** The kept iterations plus the one being lived, each at content's per-iteration bound. */
export const STATEMENT_LIMIT = (KEPT_STATEMENT_ITERATIONS + 1) * STATEMENTS_PER_ITERATION_MAX;

/**
 * One answered turn. `settled` is frozen when written: a past claim is settled in the step it is answered, so
 * later conduct never rewrites an honest "not yet". `open` exists for a pledge, which no shipped topic is.
 */
export const StatementSchema = z.strictObject({
  exchange: z.string().min(1),
  turn: z.number().int().min(0).max(2),
  answer: z.string().min(1),
  iteration: z.number().int().min(1),
  atSimSec: z.number().nonnegative().refine(Number.isFinite, 'must be finite'),
  settled: StatementStatusSchema,
});

export const EvaluatorStateSchema = z.strictObject({
  /** Oldest first, across iterations. */
  statements: z.array(StatementSchema).max(STATEMENT_LIMIT),
});

export type Statement = z.infer<typeof StatementSchema>;
export type EvaluatorState = z.infer<typeof EvaluatorStateSchema>;

export function emptyEvaluator(): EvaluatorState {
  return { statements: [] };
}
