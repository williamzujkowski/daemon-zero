/** Allocation and released hardware belong to their actual current purchaser. */
import { z } from 'zod';

const positiveInt = z.number().int().positive();
const time = z.number().nonnegative();
const Purchase = z.strictObject({
  iteration: positiveInt, choice: z.string().min(1), paidAt: time, paidLog: positiveInt,
  orderedAtSec: time, awayAtOrder: time,
  commissionedLog: positiveInt.nullable(),
});
export const LotPurchaseSchema = Purchase;
export const LotWithdrawalSchema = z.strictObject({ iteration: positiveInt, traceLog: positiveInt, logSeq: positiveInt, atSimSec: time });
export const LotReceiptSchema = z.strictObject({ iteration: positiveInt, logSeq: positiveInt, atSimSec: time, text: z.string().min(1) });

export const LotOrderSchema = z.strictObject({
  tracedAt: time,
  traceLog: positiveInt,
  tracePodLevel: positiveInt,
  closed: z.boolean(),
  clockAt: time,
  awaySec: time,
  elapsedSec: z.number().nonnegative(),
  requestedTerms: z.boolean(),
  paid: z.strictObject({
    ...Purchase.shape,
    releaseAtSec: z.number().positive(),
    commissioned: z.boolean(),
  }).nullable(),
});
