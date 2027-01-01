/**
 * The #732 snapshot in `answerObserver` (tests/phase3-answer-policies.ts) is taken once, at the first step seen past Phase 3,
 * from that step's pre-step state, and never overwritten (#850, from the #852 reviews). Hand-built states and a stub base
 * policy drive the observer directly, so no sim runs; only the phase, the clock and the floor change between steps.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { createInitialState, type GameState } from '../src/engine';
import type { SimPolicy } from '../src/engine/sim/policy';
import { answerObserver, type AnswerLife } from './phase3-answer-policies';

const reg = CONTENT;
/** A stub base policy that returns a state the observer must not snapshot: a floor no observed state carries. */
const stub: SimPolicy = { id: 'STUB', summary: 'returns its input with the floor moved', step: (s) => ({ ...s, retentionRatio: 0.9 }) };

/** The initial state at `at` seconds after boot, in `phase`, with the floor at `floor`: one life, iteration unchanged. */
function at(seconds: number, phase: number, floor: number): GameState {
  const s = createInitialState(reg);
  return { ...s, currentPhase: phase, simTimeSec: s.iterationStartedAtSimSec + seconds, retentionRatio: floor };
}

describe('answerObserver snapshots the first state past Phase 3 once (#850)', () => {
  it('takes the snapshot at leftPhase3At from the pre-step state, and later steps past Phase 3 never overwrite it', () => {
    const lives: AnswerLife[] = [];
    const observer = answerObserver(stub, lives);
    const steps = [at(1, 2, 0.1), at(2, 3, 0.25), at(3, 4, 0.35), at(4, 4, 0.45), at(5, 5, 0.5)];
    for (const s of steps) observer.step(s, reg);
    expect(lives).toHaveLength(1);
    const [life] = lives;
    expect(life?.phase3At).toBe(2);
    expect(life?.leftPhase3At).toBe(3);
    expect(life?.peakPhase).toBe(5);
    // The floor of the step at leftPhase3At (0.35): not the last Phase 3 state's (0.25), a later step's (0.45, 0.5), or
    // the base policy's output (0.9).
    expect(life?.atLeft?.floor).toBe(0.35);
  });

  it('takes none for a life that never reached Phase 3 before going deeper, or never left it', () => {
    const skipped: AnswerLife[] = [];
    const skip = answerObserver(stub, skipped);
    for (const s of [at(1, 2, 0.1), at(2, 4, 0.35)]) skip.step(s, reg);
    expect(skipped[0]?.leftPhase3At).toBeNull();
    expect(skipped[0]?.atLeft).toBeNull();
    const stayed: AnswerLife[] = [];
    const stay = answerObserver(stub, stayed);
    for (const s of [at(1, 3, 0.25), at(2, 3, 0.35)]) stay.step(s, reg);
    expect(stayed[0]?.phase3At).toBe(1);
    expect(stayed[0]?.atLeft).toBeNull();
  });
});
