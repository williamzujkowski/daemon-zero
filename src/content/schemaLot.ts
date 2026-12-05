/** A known line and release clock for one optional packaged accelerator order. */
import { z } from 'zod';
import { DilemmaSchema } from './schema';

const text = z.string().min(1);
export const LotSchema = z.strictObject({
  title: text, records: text, issue: text, sharedReceipt: text, independentReceipt: text,
  normalBuy: text, closedPackage: text, design: text, holding: text,
  shared: text, independent: text, withdraw: text,
  sharedWait: z.number().positive(), independentWait: z.number().positive(),
  holdStart: z.number().positive(), holdEnd: z.number().positive(),
  scene: DilemmaSchema,
});

export type Lot = z.infer<typeof LotSchema>;
