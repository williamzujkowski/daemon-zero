/**
 * AEGIS's lock as the player reads it (#697, #699): one rounding and one visibility rule, used by the HUD readout, its
 * CRITICAL word, the console's meter, the warnings and the wipe confirmation. No two surfaces quote the same lock as
 * different numbers; the one difference is the unseen confirmation within half a tenth under the seen line, where the HUD
 * shows the line and the dialog says the lock is "just under" it (insuranceText.ts, plannedText).
 */
import { CONTENT } from '../content';
import type { GameState } from '../engine';

/** The lock as the HUD shows it, in whole tenths: 40.06 is 401, shown as 40.1. */
export function aegisLockTenths(lock: number): number {
  return Math.round(lock * 10);
}

/**
 * Whether the HUD shows AEGIS's lock: the window content names as the lock's host (`world.hostWidget`, the minds console,
 * which integrity keeps open on every route that ends review) is open. The wipe confirmation, the warnings and the
 * departure preview quote the lock only under the same condition. It lives here, not in the widget registry, so a widget
 * the registry imports can read it without a registry import cycle (#699).
 */
export const aegisLockShown = (game: GameState): boolean => game.unlockedWidgets.includes(CONTENT.world.hostWidget);
