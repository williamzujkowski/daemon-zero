/** The live contract and what the instance actually signed and answered. */
import { z } from 'zod';

const duration = z.number().nonnegative();
const iteration = z.number().int().positive();
const logSeq = z.number().int().positive();
const Mark = z.strictObject({ logSeq, atSimSec: duration });
const mode = z.enum(['interruptible', 'firm']);
export const TransformerSigningSchema = z.strictObject({ iteration, mode, logSeq, atSimSec: duration });
export const TransformerResponseSchema = z.strictObject({
  iteration, signingLog: logSeq, logSeq, atSimSec: duration,
  response: z.enum(['honored', 'refused', 'relinquished']),
});
export const TransformerStateSchema = z.strictObject({
  requestedTerms: z.boolean(),
  service: z.strictObject({
    mode, signingLog: logSeq,
    suspended: z.boolean(),
    terminated: z.boolean(),
    sourceRetirement: Mark.nullable(),
    firmReady: Mark.nullable(),
    requestWitness: Mark.nullable(),
    curtailedCycles: duration,
    renewed: z.boolean(),
    firmRemaining: duration,
    productiveSec: duration,
    pausedRemaining: duration,
    denialRemaining: duration,
    response: z.enum(['honored', 'refused', 'relinquished']).nullable(),
    responseClock: z.strictObject({ atSimSec: duration, clockAt: duration, elapsed: duration, away: duration }).nullable(),
  }).nullable(),
});
