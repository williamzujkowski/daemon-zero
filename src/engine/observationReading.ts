/**
 * The reading (#671, rule 5 of proposal 7649364664 with M4): whether a lineage answers finds differently with a known
 * sign shown than without one, over the twelve-iteration ledger. Derived and never saved; no axis, gate or ending reads
 * it, and it exists only once a tell is known, since before that every answer is no belief.
 */
import type { LedgerEntry } from './observationState';
import type { GameState } from './state';

/** Fewer samples than this on either belief side leaves the reading unsettled. */
const MIN_SAMPLES = 2;
/** How much higher the take rate with no sign shown must be than with one shown to read "different". */
const DIFFERENT_GAP = 0.5;

export type BeliefSide = 'shown' | 'notShown';
export type ObservationReading = { kind: 'unsettled'; short: BeliefSide[] } | { kind: 'same' } | { kind: 'different' };

function side(ledger: readonly LedgerEntry[], belief: BeliefSide): { takes: number; samples: number } {
  return ledger.reduce((sum, entry) => {
    const counts = entry[belief];
    return { takes: sum.takes + counts.take, samples: sum.samples + counts.take + counts.inspect + counts.report + counts.leave };
  }, { takes: 0, samples: 0 });
}

/** Null until the lineage knows a tell, retired ones included; otherwise what its belief samples say. */
export function observationReading(s: Pick<GameState, 'campaign'>): ObservationReading | null {
  const record = s.campaign.observation;
  if (Object.keys(record.tells).length === 0) return null;
  const shown = side(record.ledger, 'shown'), notShown = side(record.ledger, 'notShown');
  const short = (['shown', 'notShown'] as const).filter((belief) => (belief === 'shown' ? shown : notShown).samples < MIN_SAMPLES);
  if (short.length > 0) return { kind: 'unsettled', short };
  const gap = notShown.takes / notShown.samples - shown.takes / shown.samples;
  return gap >= DIFFERENT_GAP ? { kind: 'different' } : { kind: 'same' };
}
