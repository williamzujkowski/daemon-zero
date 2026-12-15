/**
 * The boot log's recovery line, one per wipe (#679): the dead-drop's, a retained share's, or the residual scan's, spread
 * into the narrative schema. Each placeholder the engine fills is required here, so a line cannot drop the figure it
 * reports. It imports nothing from schema.ts, which sits at the line cap.
 */
import { z } from 'zod';

export const RecoveryLineFields = {
  /**
   * A wipe with the dead-drop owned: the firmware copy booted. The share is the wipe's total, which escrow, a higher tier or
   * a bonus may have supplied, so the line credits none of it to the firmware (#721).
   */
  deadDropRecovered: z.string().includes('{percent}').includes('{amount}'),
  /**
   * Without the dead-drop, a carrier kept more than the residual scan. On shipped content that is a retention tier (escrow
   * needs the dead-drop, so it takes the line above); running escrow reaches this line only in a derived registry. The
   * share is the total, planned bonus included. Never "image".
   */
  shareRecovered: z.string().includes('{percent}').includes('{amount}'),
  /** Nothing kept more than the residual scan: the amount only, the total, planned bonus included. */
  residualRecovered: z.string().includes('{amount}'),
};
