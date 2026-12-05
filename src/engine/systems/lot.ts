/** Count foreground time on the traced order, regardless of the story queue. */
import type { TickSystem } from './types';

export const advanceLotOrder: TickSystem = (draft, { dormant, dt }) => {
  const order = draft.lotOrder;
  if (!dormant && order && !order.closed && !order.paid?.commissioned) draft.lotOrder = { ...order, elapsedSec: order.elapsedSec + dt };
};
