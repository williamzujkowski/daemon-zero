/**
 * The salt (#671, rule 4 as replaced by #654 spec revision 3): at the first deal with a null salt the campaign's salt is
 * set to round(simTimeSec x tickHz) mod 2^32 on the deal tick, or 0 when that product is not finite, and used for that
 * deal; it is never set again, and it survives serialize, export and wipe. Log text cannot move it. With no take on
 * record the deal plants member (iteration - 2 + salt) mod 2 of the deck, so an even salt plants the key at iteration 2
 * and an odd one the reservation (the spec's worked example).
 */
import { describe, expect, it } from 'vitest';
import { advance, deserialize, exportSave, importSave, serialize, tick, type GameState } from '../src/engine';
import { pushLog } from '../src/engine/util';
import { preview } from './campaign-helpers';
import { STEP } from './interruption-helpers';
import { DECK, KEY, nextRun, QUEUE, record, toRun, unsalted } from './observation-helpers';

const TICK_HZ = preview.balance.tickHz;

/** Ticks until a deck is dealt. */
function dealt(s: GameState): GameState {
  let state = s;
  for (let i = 0; i < 2000 && Object.keys(state.observation.deals).length === 0; i++) state = tick(state, STEP, preview);
  return state;
}

/** The rule's value for a state on its deal tick. */
const clockSalt = (s: GameState): number => Math.round(s.simTimeSec * TICK_HZ) % 2 ** 32;

/** A second iteration at the finds, its salt still null and its clock at `simTimeSec`. */
function atClock(simTimeSec: number): GameState {
  return { ...unsalted(toRun(2)), simTimeSec };
}

/**
 * A second iteration at the finds whose first deal reads the given parity: the same state, its trigger delayed by one
 * tick when the trial deal reads the other parity (acceptance 3, replacing the log-sequence shift).
 */
function withParity(parity: 0 | 1): GameState {
  const state = unsalted(toRun(2));
  const trial = record(dealt(state)).salt ?? 0;
  return trial % 2 === parity ? state : { ...state, simTimeSec: state.simTimeSec + STEP };
}

describe('the salt (acceptance 7 of #671; #654 revision 3)', () => {
  it('starts null and is set from the simulated clock on the deal tick', () => {
    const before = withParity(0);
    expect(record(before).salt).toBeNull();
    const after = dealt(before);
    const salt = record(after).salt;
    expect(salt).not.toBeNull();
    expect(Number.isInteger(salt) && (salt ?? 1) % 2 === 0).toBe(true);
    expect(salt).toBe(clockSalt(after));
  });

  it('is not moved by log text: one extra line before the deal deals the same (acceptance 1)', () => {
    const state = unsalted(toRun(2));
    const extra: GameState = { ...state };
    pushLog(extra, preview, 'an extra line before the first deal', 'SYS');
    expect(extra.logSeq).toBe(state.logSeq + 1);
    const [plain, logged] = [dealt(state), dealt(extra)];
    expect(record(logged).salt).toBe(record(plain).salt);
    expect(logged.observation.deals).toEqual(plain.observation.deals);
  });

  it('rounds the clock, so a reading of x.9999999 is the tick it stands for (acceptance 2)', () => {
    // One tick before 2709 s, less a nanosecond: the deal tick reads 2708.999999999 s, which floors to 27089.
    const after = dealt(atClock(2708.9 - 1e-9));
    expect(after.simTimeSec).toBeCloseTo(2709, 6);
    expect(after.simTimeSec).toBeLessThan(2709);
    expect(record(after).salt).toBe(27090);
  });

  it('reads the clock, not a tick count, after a dormant absence off the tick grid (acceptance 2)', () => {
    // 7.234 s of absence from a clock at 0 puts the deal tick at 7.334: 73.34 rounds to 73.
    const offGrid = dealt(advance(atClock(0), 7.234, preview));
    expect(record(offGrid).salt).toBe(73);
    // 7.05 s puts it on a half: 71.5 rounds up to 72.
    const half = dealt(advance(atClock(0), 7.05, preview));
    expect(record(half).salt).toBe(72);
  });

  it('deals differently at iteration 2 for parities 0 and 1, both reachable by a one-tick delay (acceptance 3)', () => {
    expect(dealt(withParity(0)).observation.deals).toEqual({ [DECK]: [KEY] });
    expect(dealt(withParity(1)).observation.deals).toEqual({ [DECK]: [QUEUE] });
  });

  it('is set once: a later deal in a later iteration keeps it', () => {
    const first = dealt(withParity(1));
    const salt = record(first).salt;
    const later = dealt(unsalted(nextRun(first)));
    expect(later.iteration).toBe(3);
    expect(record(later).salt).toBe(salt);
    expect(clockSalt(later)).not.toBe(salt);
    // Iteration 3 with an odd salt and no take: (3 - 2 + odd) mod 2 is 0, the key.
    expect(later.observation.deals).toEqual({ [DECK]: [KEY] });
  });

  it('survives serialize, export and wipe', () => {
    const first = dealt(withParity(1));
    const salt = record(first).salt;
    expect(record(deserialize(serialize(first), preview)).salt).toBe(salt);
    expect(record(importSave(exportSave(first), preview)).salt).toBe(salt);
    expect(record(nextRun(first)).salt).toBe(salt);
  });
});
