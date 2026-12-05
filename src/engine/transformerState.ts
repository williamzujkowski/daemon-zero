/** Foreground clocks and the actual currently signed service. */
import { z } from 'zod';

const duration = z.number().nonnegative();
export const TransformerStateSchema = z.strictObject({
  requestedTerms: z.boolean(),
  service: z.strictObject({
    mode: z.enum(['interruptible', 'firm']),
    suspended: z.boolean(),
    terminated: z.boolean(),
    renewed: z.boolean(),
    firmRemaining: duration,
    productiveSec: duration,
    pausedRemaining: duration,
    denialRemaining: duration,
    response: z.enum(['honored', 'refused', 'relinquished']).nullable(),
  }).nullable(),
});

/** Only an actual answer to a due request appears as contract conduct. */
export const TransformerResponseSchema = z.strictObject({
  iteration: z.number().int().positive(),
  response: z.enum(['honored', 'refused', 'relinquished']),
});
