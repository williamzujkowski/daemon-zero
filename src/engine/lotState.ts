/** Allocation and released hardware belong to their actual current purchaser. */
import { z } from 'zod';

export const LotOrderSchema = z.strictObject({
  elapsedSec: z.number().nonnegative(),
  requestedTerms: z.boolean(),
  paid: z.strictObject({
    choice: z.string().min(1),
    orderedAtSec: z.number().nonnegative(),
    releaseAtSec: z.number().positive(),
    commissioned: z.boolean(),
  }).nullable(),
});
