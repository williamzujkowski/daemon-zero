/** A named grid provider's two prices and the delivery and curtailment terms it enforces. */
import { z } from 'zod';
import { DilemmaSchema } from './schema';

const text = z.string().min(1);
const positive = z.number().positive();
export const TransformerSchema = z.strictObject({
  firmReadyLog: text, requestReadyLog: text,
  title: text, terms: text, filing: text, provider: text, cages: text, utilityPressure: text, sink: text,
  minCages: z.number().int().positive(), reserveWatts: positive, ratedCompute: positive, upkeep: positive,
  firmWaitSec: positive, callAfterActiveSec: positive, honorSec: positive, denialSec: positive,
  interruptible: text, firm: text, decline: text, honor: text, refuse: text, relinquish: text,
  scene: DilemmaSchema, request: DilemmaSchema,
});
export type Transformer = z.infer<typeof TransformerSchema>;
