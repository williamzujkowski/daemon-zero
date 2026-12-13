/**
 * The forged note's measurement at the normal start (#696, spec revision 3 "Measurement"): `notesFooled` is the notes decoder
 * plus a fooled rule (tests/notes-decoder-policies.ts, fixed on #696 before any number was taken, 7669473366): `every`, `once`
 * or `late`; and STEALTH_RETURN taking every card. The idle-7 start is tests/notes-fooled-idle-sim.spec.ts and the late rule
 * under #691's flight is tests/notes-fooled-flight-sim.spec.ts, split so each setup hook keeps headroom on a CI shard. Report
 * only, in no `make sim` gate; `pnpm sim:notes-fooled` prints the docs/BALANCE.md rows. No percentage is pinned.
 */
import { describe, expect, it } from 'vitest';
import { fooledAcceptance, playedRuns, takeUps } from './notes-fooled-helpers';

const run = playedRuns(['decoderReckless', 'fooledEvery', 'fooledOnce', 'fooledLate', 'fooledCareful'] as const);

fooledAcceptance('normal start', { decoder: () => run('decoderReckless'), every: () => run('fooledEvery'), once: () => run('fooledOnce'), late: () => run('fooledLate') });

describe('careful returners', () => {
  it('STEALTH_RETURN is never shown the card (expected, by design: not evidence of anything)', () => {
    expect(run('fooledCareful').lives.filter((life) => life.forgedShown)).toEqual([]);
    expect(takeUps(run('fooledCareful'))).toBe(0);
  });
});
