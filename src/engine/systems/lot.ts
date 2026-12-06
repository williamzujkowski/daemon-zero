/** Count foreground time on the traced order while accounting separately for simulated absence. */
import type { TickSystem } from './types';

export const advanceLotOrder: TickSystem = (draft, { dormant, dt }) => {
  const order = draft.lotOrder;
  if (!order || order.closed || order.paid?.commissioned) return;
  draft.lotOrder = { ...order, clockAt: draft.simTimeSec,
    elapsedSec: order.elapsedSec + (dormant ? 0 : dt), awaySec: order.awaySec + (dormant ? dt : 0) };
};
