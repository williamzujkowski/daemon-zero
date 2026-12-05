/** The batch-fit release, eligible host, and two evaluated operating packages. */
import { z } from 'zod';

const reference = z.string().min(1);
const packageSchema = z.strictObject({
  choice: reference,
  batchGain: z.number().positive().max(1),
  runtimeOverhead: z.number().min(0).max(1),
});

export const CheckpointSchema = z.strictObject({
  title: z.string().min(1),
  release: z.string().min(1),
  metadata: z.string().min(1),
  evaluation: z.string().min(1),
  receipt: z.string().min(1),
  host: reference,
  directory: reference,
  inspect: reference,
  evaluate: reference,
  dilemma: reference,
  specialist: packageSchema,
  full: packageSchema,
  archive: reference,
  verifyAfterSec: z.number().positive(),
  interruptionSec: z.number().positive(),
});

export type Checkpoint = z.infer<typeof CheckpointSchema>;
