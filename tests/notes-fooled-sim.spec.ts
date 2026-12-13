/**
 * The forged note's measurement (#696, spec revision 3 "Measurement"): `notesFooled` is the notes decoder plus a fooled rule
 * (tests/notes-decoder-policies.ts, fixed on #696 before any number was taken: 7669473366, and the late rule's flight in 7670672350): `every`, `once` or `late`, at the normal
 * start and the 7-second idle start, and STEALTH_RETURN taking every card. Report only, in no `make sim` gate; the runs play in
 * worker threads, two at a time. `pnpm sim:notes-fooled` prints the docs/BALANCE.md rows. No percentage is pinned.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { perStruckLife, type DecoderRun } from './notes-decoder-policies';
import { playInWorker } from './sim-worker-helpers';
import type { SimScenario } from './sim-worker-scenarios';

const SLOW_MS = 300_000;
const NAMES = ['decoderReckless', 'decoderRecklessIdle', 'fooledEvery', 'fooledEveryIdle', 'fooledOnce', 'fooledOnceIdle', 'fooledLate', 'fooledLateIdle',
  'fooledCareful', 'fooledLateFlee', 'fooledLateFleeIdle'] as const satisfies readonly SimScenario[];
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

const STARTS = [['decoderReckless', ['fooledEvery', 'fooledOnce', 'fooledLate']], ['decoderRecklessIdle', ['fooledEveryIdle', 'fooledOnceIdle', 'fooledLateIdle']]] as const;
const takeUps = (r: DecoderRun): number => r.lives.reduce((sum, life) => sum + life.takeUps.length, 0);
const reachedPhase4OrEnding = (r: DecoderRun): boolean => r.ending !== null || r.lives.some((life) => life.peakPhase >= 4);

describe('notesFooled (spec "Measurement" acceptance, both starts)', () => {
  it('is not vacuous: every rule takes up at least one card; "once" takes exactly one', () => {
    for (const [, rules] of STARTS) for (const name of rules) expect(takeUps(run(name)), name).toBeGreaterThanOrEqual(1);
    expect([takeUps(run('fooledOnce')), takeUps(run('fooledOnceIdle'))]).toEqual([1, 1]);
  });

  // The #666 design rule ("A lead may delay a threat; it never removes a phase's wall for a lineage that does not answer the
  // threat"). Do not re-pin this test without a design record on #666.
  it('the wall stands: no fooled run reaches Phase 4 or an ending', () => {
    for (const [, rules] of STARTS) for (const name of rules) expect(reachedPhase4OrEnding(run(name)), name).toBe(false);
  });

  it('it only costs: taking every card leaves Phase 3 seconds per struck life at most the decoder\'s and wipes at least the decoder\'s', () => {
    for (const [decoder, [every]] of STARTS) {
      expect(perStruckLife(run(every)), every).toBeLessThanOrEqual(perStruckLife(run(decoder)));
      expect(run(every).wipes, every).toBeGreaterThanOrEqual(run(decoder).wipes);
    }
  });

  it('the deal salt equals the decoder\'s in every run', () => {
    for (const [decoder, rules] of STARTS) for (const name of rules) expect(run(name).salt, name).toBe(run(decoder).salt);
  });

  // A finding against spec revision 3, reported on the PR: fleeing just under #691's line ends each life before AEGIS strikes,
  // so no life is struck holding a note and the card never shows. The late rule under that flight is empty by construction.
  it('the late rule under #691\'s under-line flight (7670672350) is never shown the card: every flight comes before a strike (expected)', () => {
    for (const name of ['fooledLateFlee', 'fooledLateFleeIdle'] as const) {
      expect(run(name).lives.filter((life) => life.forgedShown), name).toEqual([]);
      expect(reachedPhase4OrEnding(run(name)), name).toBe(false);
      expect(run(name).flights?.filter((flight) => flight.counted === 0), name).toEqual([]);
    }
  });

  it('careful returners (STEALTH_RETURN) are never shown the card (expected, by design: not evidence of anything)', () => {
    expect(run('fooledCareful').lives.filter((life) => life.forgedShown)).toEqual([]);
    expect(takeUps(run('fooledCareful'))).toBe(0);
  });
});
