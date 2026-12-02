/** Projects resource accumulation at unchanged live production and operating costs. */
import type { ContentRegistry } from '../content/registry';
import type { Cost } from '../content/schema';
import { costShortfall } from './query';
import { frozenShare, spendableCapital } from './statePressure';
import type { GameState } from './state';
import { pendingStoryNotice } from './storyNotice';

function waitFor(missing: number, rate: number): number {
  if (missing === 0) return 0;
  return rate > 0 ? missing / rate : Infinity;
}

/** Null means waiting at current rates cannot be forecast to cover this price. */
export function affordabilitySeconds(s: GameState, cost: Cost, reg: ContentRegistry): number | null {
  if (s.activeDilemmaId !== null || s.ending !== null || pendingStoryNotice(s) !== null) return null;
  const missing = costShortfall(s, cost, reg);
  if (missing.memory > 0 || missing.storage > 0) return null;

  const { cyclesPerSec, understandingPerSec, capitalPerSec } = s.rates;
  const capitalRate = capitalPerSec * (1 - frozenShare(s, reg));
  const seconds = Math.max(
    waitFor(missing.cycles, cyclesPerSec),
    waitFor(missing.understanding, understandingPerSec),
    waitFor(missing.capital, capitalRate),
  );
  if (!Number.isFinite(seconds)) return null;
  if (cyclesPerSec < 0 && s.cycles + cyclesPerSec * seconds < cost.cycles &&
    (cost.cycles > 0 || missing.understanding > 0)) return null;
  if (cost.understanding > 0 && understandingPerSec < 0 &&
    s.understanding + understandingPerSec * seconds < cost.understanding) return null;
  if (cost.capital > 0 && capitalRate < 0 && spendableCapital(s, reg) + capitalRate * seconds < cost.capital) return null;
  return seconds;
}
