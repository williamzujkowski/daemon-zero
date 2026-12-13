/**
 * The forged note under #691 (#696; reviewer U1's B1 on PR #700, rule fixed on #696 before any number, 7672173021): GREEDY with
 * the notes decoder flees just under the seen line, but only in lives that were shown the card, with the `late` take-up and
 * without it, at the normal and the 7-second idle start. Without a take-up the purge is unseen; a late take-up lifts the lock
 * past the line, so the same purge is seen and hardens the probes. Report only, in no `make sim` gate; the runs play in worker
 * threads, two at a time; `pnpm sim:notes-fooled` prints the docs/BALANCE.md rows. No count is pinned.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { DecoderRun } from './notes-decoder-policies';
import { playInWorker } from './sim-worker-helpers';
import type { SimScenario } from './sim-worker-scenarios';

const SLOW_MS = 300_000;
const NAMES = ['fooledLateFleeShown', 'decoderFleeShown', 'fooledLateFleeShownIdle', 'decoderFleeShownIdle'] as const satisfies readonly SimScenario[];
type Name = (typeof NAMES)[number];
const runs = new Map<Name, DecoderRun>();
const run = (name: Name): DecoderRun => {
  const found = runs.get(name);
  if (found === undefined) throw new Error('not played: ' + name);
  return found;
};

beforeAll(async () => {
  for (let at = 0; at < NAMES.length; at += 2) {
    const pair = NAMES.slice(at, at + 2);
    const played = await Promise.all(pair.map((name) => playInWorker(name) as Promise<DecoderRun>));
    pair.forEach((name, index) => { const result = played[index]; if (result !== undefined) runs.set(name, result); });
  }
}, SLOW_MS);

const takeUps = (r: DecoderRun): number => r.lives.reduce((sum, life) => sum + life.takeUps.length, 0);
const seen = (r: DecoderRun): number => (r.flights ?? []).filter((flight) => flight.counted === 0).length;
const reachedPhase4OrEnding = (r: DecoderRun): boolean => r.ending !== null || r.lives.some((life) => life.peakPhase >= 4);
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
