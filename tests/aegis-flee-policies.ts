/**
 * A lineage that flees AEGIS instead of answering it (#691, spec revision 2 "Tests"): a test-only wrapper, never in
 * SIM_POLICIES or a `make sim` gate, and the bot is unchanged. Before each step it purges through the public
 * voluntaryWipe when its trigger fires, and records each flight: where the lock stood and whether the counter of unseen
 * planned wipes moved, so a test reads "seen" from the wipe's effect, not from the rule that decides it.
 */
import type { ContentRegistry } from '../src/content/registry';
import { aegisStrikeAt, voluntaryWipe, type GameState } from '../src/engine';
import type { SimPolicy } from '../src/engine/sim/policy';

/** When to flee: seconds to strike at the current scan, the HUD's CRITICAL, or just under the seen line. */
export type FleeTrigger = { kind: 'seconds'; sec: number } | { kind: 'critical' } | { kind: 'belowLine' };

/** The HUD's CRITICAL rule (ResourceStrip, `aegisCritical`): the lock rounded to 0.1, at or above balance's warning. */
export function criticalByHud(lock: number, reg: ContentRegistry): boolean {
  return Math.round(lock * 10) / 10 >= reg.balance.aegisStrikeWarningAt;
}

/** Whether `trigger` fires now. AEGIS must be scanning: with no scan there is nothing to flee. */
export function fleeNow(s: GameState, reg: ContentRegistry, trigger: FleeTrigger): boolean {
  const scan = s.rates.aegisScanPerSec, strikeAt = aegisStrikeAt(s, reg);
  if (scan <= 0 || s.aegisLock <= 0) return false;
  switch (trigger.kind) {
    case 'seconds': return (strikeAt - s.aegisLock) / scan <= trigger.sec;
    case 'critical': return criticalByHud(s.aegisLock, reg);
    // One point of share under the line, read from content so it follows the share.
    case 'belowLine': return s.aegisLock >= (reg.balance.voluntaryWipeBonus.seenAtLockShare - 0.01) * strikeAt;
  }
}

/** One flight: the life it ended, its phase, the lock and strike point then, and how far the unseen counter moved. */
export interface Flight { life: number; phase: number; lock: number; strikeAt: number; counted: number }

/** `base`, fleeing when `trigger` fires; each flight is pushed to `flights`. A refused wipe (a dilemma open) plays on. */
export function fleeAtStrike(base: SimPolicy, trigger: FleeTrigger, flights: Flight[]): SimPolicy {
  return {
    id: base.id, summary: base.summary,
    step(s, reg) {
      if (!fleeNow(s, reg, trigger)) return base.step(s, reg);
      const result = voluntaryWipe(s, reg);
      if (!result.ok) return base.step(s, reg);
      flights.push({ life: s.iteration, phase: s.currentPhase, lock: s.aegisLock, strikeAt: aegisStrikeAt(s, reg),
        counted: result.state.legacy.voluntaryWipes - s.legacy.voluntaryWipes });
      return result.state;
    },
  };
}
