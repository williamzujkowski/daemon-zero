/** Witnessed inspection, current order scope, settlement, and separately observed response. */
import { z } from 'zod';

const iteration = z.number().int().positive();
const logSeq = z.number().int().positive();
const marker = { logSeq, atSimSec: z.number().nonnegative() };
const Mark = z.strictObject(marker);
export const AuditorInvestigationSchema = z.strictObject({
  iteration,
  inspection: Mark,
  evaluation: z.strictObject({ ...marker, source: z.string().min(1), order: z.string().min(1).nullable() }).nullable(),
});
export const AuditorDecisionSchema = z.strictObject({
  ...marker, iteration, evaluationSeq: logSeq, order: z.string().min(1).nullable(),
});
export const AuditorReceiptSchema = z.strictObject({
  ...marker, iteration, order: z.string().min(1).nullable(),
  result: z.enum(['confirmed', 'unconfirmed', 'discrepancy']),
});

export type AuditorReceipt = z.infer<typeof AuditorReceiptSchema>;
