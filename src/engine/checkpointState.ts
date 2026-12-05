/** Current leased-rack installation. The historical choice lives in the campaign record. */
import { z } from 'zod';

export const CheckpointInstallSchema = z.strictObject({
  choice: z.string(),
  attached: z.boolean(),
  suspended: z.boolean(),
  usefulSec: z.number().nonnegative(),
  interruptionSec: z.number().nonnegative().nullable(),
});

export type CheckpointInstall = z.infer<typeof CheckpointInstallSchema>;
