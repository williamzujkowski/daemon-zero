/**
 * The boot log's recovery line, one per wipe (#679): the dead-drop's, a retained share's, or the residual scan's, spread
 * into the narrative schema. Each placeholder the engine fills is required here, so a line cannot drop the figure it
 * reports. It imports nothing from schema.ts, which sits at the line cap.
 */
import { z } from 'zod';

export const RecoveryLineFields = {
  /** A wipe with the dead-drop owned: the share it kept and the amount. */
  deadDropRecovered: z.string().includes('{percent}').includes('{amount}'),
  /** Without the dead-drop, a carrier (a retention tier or running escrow) kept more than the residual scan. Never "image". */
  shareRecovered: z.string().includes('{percent}').includes('{amount}'),
  /** Nothing kept more than the residual scan: the amount only. */
  residualRecovered: z.string().includes('{amount}'),
};
