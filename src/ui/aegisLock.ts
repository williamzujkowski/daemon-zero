/**
 * The one rounding of AEGIS's lock the player reads (#697): the HUD readout, its CRITICAL word and the wipe confirmation
 * all show the lock to the nearest tenth, so no two surfaces can quote the same lock as different numbers.
 */

/** The lock as the HUD shows it, in whole tenths: 40.06 is 401, shown as 40.1. */
export function aegisLockTenths(lock: number): number {
  return Math.round(lock * 10);
}
