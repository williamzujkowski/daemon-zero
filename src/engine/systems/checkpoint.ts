/** The once-observed batch feed check advances only with foreground operation. */
import { checkpointCycleFraction, checkpointHistory, checkpointHostAvailable } from '../checkpoint';
import { pushLog } from '../util';
import type { TickSystem } from './types';

export const integrateCheckpoint: TickSystem = (draft, { reg, dormant, dt }) => {
  const config = reg.checkpoint;
  const install = draft.checkpointInstall;
  if (!config || !install || dormant) return;
  const occurrence = checkpointHistory(draft, reg);
  if (occurrence?.status !== 'resolved' || occurrence.sourceIteration !== draft.iteration || occurrence.checkpointVerification) return;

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
    const witness = draft.checkpointWitness;
    if (!witness) return;
    pushLog(draft, reg, config.receipt, 'LORE');
    draft.checkpointWitness = { ...witness, completionLog: { seq: draft.logSeq, text: config.receipt, atSimSec: draft.simTimeSec } };
    const checkpointVerification = { iteration: draft.iteration, usefulSec: install.usefulSec,
      interruptedSec: config.interruptionSec, loggedAt: draft.logSeq };
    draft.campaign = { ...draft.campaign, events: { ...draft.campaign.events,
      [config.dilemma]: { ...occurrence, checkpointVerification } } };
    return;
  }
  const usefulSec = Math.min(config.verifyAfterSec, install.usefulSec + dt);
  draft.checkpointInstall = { ...install, usefulSec, interruptionSec: usefulSec >= config.verifyAfterSec ? config.interruptionSec : null };
};
