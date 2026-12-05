/** Only an observed response can enter the historical reservation receipt. */
import { z } from 'zod';

export const AuditorReceiptSchema = z.strictObject({
  iteration: z.number().int().positive(),
  logSeq: z.number().int().positive(),
  atSimSec: z.number().nonnegative(),
  order: z.string().min(1).nullable(),
  result: z.enum(['confirmed', 'unconfirmed', 'discrepancy']),
});
