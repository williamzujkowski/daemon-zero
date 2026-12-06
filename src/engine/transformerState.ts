/** The live contract and what the instance actually signed and answered. */
import { z } from 'zod';

const duration = z.number().nonnegative();
const iteration = z.number().int().positive();
const logSeq = z.number().int().positive();
const Mark = z.strictObject({ logSeq, atSimSec: duration, text: z.string().min(1) });
const mode = z.enum(['interruptible', 'firm']);
const response = z.enum(['honored', 'refused', 'relinquished']);
export const TransformerSigningSchema = z.strictObject({ iteration, mode, logSeq, sourceEpoch: z.number().int().nonnegative(), atSimSec: duration, requestMark: Mark.nullable(), answer: z.strictObject({ logSeq, atSimSec: duration, response }).nullable() });
export const TransformerResponseSchema = z.strictObject({
  iteration, signingLog: logSeq, logSeq, atSimSec: duration, text: z.string().min(1),
  response,
});
export const TransformerDeclineSchema = z.strictObject({ iteration, termsLog: logSeq, termsReview: Mark, logSeq, atSimSec: duration });
export const TransformerStateSchema = z.strictObject({
  requestedTerms: z.boolean(),
  termsLog: logSeq.nullable(),
  termsReview: Mark.nullable(),
  service: z.strictObject({
    mode, signingLog: logSeq,
    suspended: z.boolean(),
    terminated: z.boolean(),
    sourceRetirement: Mark.nullable(),
    firmReady: Mark.nullable(),
    requestWitness: Mark.nullable(),
    curtailedCycles: duration,
    renewed: z.boolean(),
    operatingClock: z.strictObject({ clockAt: duration, firm: duration, useful: duration, idle: duration, away: duration }),
    firmRemaining: duration,
    productiveSec: duration,
    pausedRemaining: duration,
    denialRemaining: duration,
    response: response.nullable(),
    responseClock: z.strictObject({ atSimSec: duration, clockAt: duration, elapsed: duration, away: duration }).nullable(),
  }).nullable(),
});
