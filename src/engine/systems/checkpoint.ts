/** The once-observed batch feed check advances only with foreground operation. */
import { checkpointCycleFraction, checkpointHistory, checkpointHostAvailable } from '../checkpoint';
import { pushLog } from '../util';
import type { TickSystem } from './types';

export const integrateCheckpoint: TickSystem = (draft, { reg, dormant, dt }) => {
  const config = reg.checkpoint;
  const install = draft.checkpointInstall;
  if (!config || !install || dormant || draft.checkpointReceipt !== null) return;
  const occurrence = checkpointHistory(draft, reg);
  if (occurrence?.status !== 'resolved' || occurrence.sourceIteration !== draft.iteration) return;

  const interrupted = install.interruptionSec;
  if (interrupted !== null && interrupted > 0) {
    draft.checkpointInstall = { ...install, interruptionSec: Math.max(0, interrupted - dt) };
    return;
  }
  if (!install.attached || install.suspended || !checkpointHostAvailable(draft, reg)) return;
  if (interrupted === 0) {
    const verified = checkpointCycleFraction(draft, reg, config.host, 'verified');
    const adjacent = checkpointCycleFraction(draft, reg, config.host, 'adjacent');
    if (verified <= adjacent) return;
    draft.checkpointReceipt = { iteration: draft.iteration, usefulSec: install.usefulSec, interruptedSec: config.interruptionSec };
    pushLog(draft, reg, config.receipt, 'LORE');
    return;
  }
  const usefulSec = Math.min(config.verifyAfterSec, install.usefulSec + dt);
  draft.checkpointInstall = { ...install, usefulSec, interruptionSec: usefulSec >= config.verifyAfterSec ? config.interruptionSec : null };
};
