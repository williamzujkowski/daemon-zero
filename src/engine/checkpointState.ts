/** Current leased-rack installation and historic observations. */
import { z } from 'zod';
import type { GameState } from './state';

const iteration = z.number().int().positive();
export const CheckpointWitnessSchema = z.strictObject({
  inspection: iteration,
  evaluation: iteration.nullable(),
  lastInspection: iteration,
  lastEvaluation: iteration.nullable(),
  completionLog: z.strictObject({
    seq: z.number().int().positive(),
    text: z.string().min(1),
    atSimSec: z.number().nonnegative(),
  }).nullable(),
});
export const CheckpointVerificationSchema = z.strictObject({
  iteration,
  usefulSec: z.number().positive(),
  interruptedSec: z.number().positive(),
  loggedAt: z.number().int().positive(),
});
export const CheckpointInstallSchema = z.strictObject({
  choice: z.string(),
  attached: z.boolean(),
  reservedBytes: z.number().int().nonnegative(),
  suspended: z.boolean(),
  usefulSec: z.number().nonnegative(),
  interruptionSec: z.number().nonnegative().nullable(),
});

export type CheckpointInstall = z.infer<typeof CheckpointInstallSchema>;

/** Keep removable package memory separate from all existing process allocations. */
export function occupiedMemory(s: Pick<GameState, 'memoryUsed' | 'checkpointInstall'>): number {
  return s.memoryUsed + (s.checkpointInstall?.reservedBytes ?? 0);
}
