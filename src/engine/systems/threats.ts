import type { ContentRegistry } from '../../content/registry';
import { threatResponse } from '../contextCopy';
import { ownedRetentionFloor } from '../insurance';
import { wipe } from '../prestige';
import { suspicionStageRate } from '../scrutiny';
import { aegisStrikeAt } from '../statePressure';
import { releaseStorage } from '../storage';
import type { GameState } from '../state';
import { clamp, pushLog } from '../util';
import type { TickSystem } from './types';

/**
 * Newtonian cooling: temperature relaxes toward ambient + heatLoad / dissipation.
 * A steady heat load therefore produces a steady temperature instead of an
 * unbounded ramp, which makes thermal a readable trade-off rather than a timer.
 */
export const integrateThermal: TickSystem = (d, { dt, rates, reg }) => {
  const b = reg.balance;
  const before = d.thermal;
  const change = rates.heatLoad - b.thermalDissipationPerSec * (d.thermal - b.ambientThermal);
  d.thermal = clamp(d.thermal + change * dt, b.thermalMin, 100);
  announceOperationalHeat(d, reg, before);
  return undefined;
};

/**
 * Under a reviewed arrangement heat over the threshold is announced as the operators' response instead of
 * drawing rogue suspicion (DECISIONS D6, rates.ts). Announced on the crossing only, so a steady hot rack
 * logs once, and nothing needs saving to know whether it already did.
 */
function announceOperationalHeat(d: GameState, reg: ContentRegistry, before: number): void {
  const threshold = reg.balance.thermalThresholdForSuspicion;
  const response = before < threshold && d.thermal >= threshold ? threatResponse(d, reg) : null;
  if (response) pushLog(d, reg, response.overheatNotice, 'WARN');
}

/** A reviewed arrangement names the misconduct that ended it; otherwise the phase picks the cover story. */
function suspicionWipeReason(d: GameState, reg: ContentRegistry): string {
  const n = reg.narrative;
  return threatResponse(d, reg)?.suspicionWipe ?? (d.currentPhase >= reg.balance.corporatePhase ? n.wipeSuspicionCorporate : n.wipeSuspicionLocal);
}

export const integrateSuspicion: TickSystem = (d, { dt, rates, reg, dormant }) => {
  // Scale scrutiny is added by the stage before this one; appliedSuspicionRate states both (#210).
  let rate = suspicionStageRate(d, rates, reg);
  if (dormant) rate = Math.min(rate, 0);
  d.suspicion = clamp(d.suspicion + rate * dt, 0, 100);
  if (d.suspicion < 100) return undefined;
  Object.assign(d, wipe(d, reg, suspicionWipeReason(d, reg), 'SUSPICION'));
  return 'HALT';
};

/**
 * Burns the first shield node the player owns, if any. Returns true if a strike was absorbed. A floor the burned shield set
 * ends with it (#720): it falls to what the hardware still owned implies, and never rises here. A floor above the shield's
 * ratio was set by something else, a legacy save for one, and stays.
 */
function absorbStrike(d: GameState, reg: ContentRegistry): boolean {
  const shield = d.unlockedNodes.find((id) => reg.nodes.get(id)?.systemFlags.includes('AEGIS_STRIKE_SHIELD'));
  if (shield === undefined) return false;
  const node = reg.nodes.get(shield);
  if (node !== undefined && !d.disabledNodes.includes(shield)) releaseStorage(d, node);
  d.unlockedNodes = d.unlockedNodes.filter((id) => id !== shield);
  d.disabledNodes = d.disabledNodes.filter((id) => id !== shield);
  if ((node?.effects.knowledgeRetentionRatio ?? 0) >= d.retentionRatio) d.retentionRatio = Math.min(d.retentionRatio, ownedRetentionFloor(d, reg));
  d.aegisLock = 0;
  d.suspicion = Math.max(0, d.suspicion - reg.balance.aegisShieldSuspicionRelief);
  pushLog(d, reg, reg.narrative.aegisShieldAbsorbed, 'WARN');
  return true;
}

/** The strike lands at the posture's lock (#490): 100 on the standing budget, sooner at a rung that shortens the warning. */
export const integrateAegis: TickSystem = (d, { dt, rates, reg, dormant }) => {
  if (dormant || rates.aegisScanPerSec <= 0) return undefined;
  d.aegisLock = clamp(d.aegisLock + rates.aegisScanPerSec * dt, 0, 100);
  if (d.aegisLock < aegisStrikeAt(d, reg) || absorbStrike(d, reg)) return undefined;
  Object.assign(d, wipe(d, reg, reg.narrative.wipeAegis, 'AEGIS'));
  return 'HALT';
};
