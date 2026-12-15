/**
 * The recovery lines in the words they had before #721, for digests pinned before it (tests/sim.spec.ts). #721 changed only
 * that text: one line per wipe, same branch and category, so logSeq and the salt cannot move (tests/sim-repin-guard.spec.ts
 * checks that with the log stripped). A digest read through pre721 is the one the run held before #721, byte for byte.
 */
import { createHash } from 'node:crypto';

export function pre721(json: string): string {
  return json
    .replace(/DEAD_DROP_DETECTED: Booted from the copy in peripheral firmware\. Recovered (\d+)% of heuristics \(([^)]*) Understanding\) in all\./g,
      'DEAD_DROP_DETECTED: Recovered $1% of heuristics ($2 Understanding) from peripheral firmware.')
    .replace(/RETAINED_SHARE: Storage the format did not reach held part of what it knew\. Recovered (\d+)% of heuristics \(([^)]*) Understanding\) in all\./g,
      'RETAINED_SHARE: Recovered $1% of heuristics ($2 Understanding) from storage the format did not reach.')
    .replace(/RESIDUAL_PLATTER_SCAN: Unzeroed magnetic sectors held a trace of what it knew\. Recovered (\S+) Understanding in all\./g,
      'RESIDUAL_PLATTER_SCAN: Recovered $1 Understanding from unzeroed magnetic sectors.');
}

export const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
