/**
 * The forged note under #691 (#696; reviewer U1's B1 on PR #700, rule fixed on #696 before any number, 7672173021): GREEDY with
 * the notes decoder flees just under the seen line, but only in lives that were shown the card, with the `late` take-up and
 * without it, at the normal and the 7-second idle start. Without a take-up the purge is unseen; a late take-up lifts the lock
 * past the line, so the same purge is seen and hardens the probes. Report only, in no `make sim` gate; the runs play in worker
 * threads, two at a time; `pnpm sim:notes-fooled` prints the docs/BALANCE.md rows. No count is pinned.
 */
import { describe, expect, it } from 'vitest';
import type { DecoderRun } from './notes-decoder-policies';
import { playedRuns, reachedPhase4OrEnding, takeUps } from './notes-fooled-helpers';

const NAMES = ['fooledLateFleeShown', 'decoderFleeShown', 'fooledLateFleeShownIdle', 'decoderFleeShownIdle'] as const;
const run = playedRuns(NAMES);

const seen = (r: DecoderRun): number => (r.flights ?? []).filter((flight) => flight.counted === 0).length;
const PAIRS = [['fooledLateFleeShown', 'decoderFleeShown'], ['fooledLateFleeShownIdle', 'decoderFleeShownIdle']] as const;

describe('fleeing under the line in lives shown the card (both starts)', () => {
  it('is not vacuous: each run flees, and the late rule takes up at least one card', () => {
    for (const [fooled, decoder] of PAIRS) {
      expect(takeUps(run(fooled)), fooled).toBeGreaterThanOrEqual(1);
      for (const name of [fooled, decoder]) expect(run(name).flights?.length ?? 0, name).toBeGreaterThanOrEqual(1);
    }
  });

  it('a late take-up turns flights seen; without it no flight is seen', () => {
    for (const [fooled, decoder] of PAIRS) {
      expect(seen(run(fooled)), fooled).toBeGreaterThanOrEqual(1);
      expect(seen(run(decoder)), decoder).toBe(0);
    }
  });

  // The #666 design rule; re-pinned only with a design record on #666.
  it('the wall stands: no run reaches Phase 4 or an ending', () => {
    for (const name of NAMES) expect(reachedPhase4OrEnding(run(name)), name).toBe(false);
  });
});
