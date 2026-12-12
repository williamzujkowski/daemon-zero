/**
 * The salt (#671, rule 4): at the first deal with a null salt the draft's log sequence becomes the campaign's salt and
 * is used for that deal; it is never set again, and it survives serialize, export and wipe. With no take on record the
 * deal plants member (iteration - 2 + salt) mod 2 of the deck, so an even salt plants the key at iteration 2 and an
 * odd one the reservation (the spec's worked example).
 */
import { describe, expect, it } from 'vitest';
import { deserialize, exportSave, importSave, serialize, tick, type GameState } from '../src/engine';
import { preview } from './campaign-helpers';
import { STEP } from './interruption-helpers';
import { DECK, KEY, nextRun, QUEUE, record, toRun, unsalted } from './observation-helpers';

/** Ticks until a deck is dealt. */
function dealt(s: GameState): GameState {
  let state = s;
  for (let i = 0; i < 2000 && Object.keys(state.observation.deals).length === 0; i++) state = tick(state, STEP, preview);
  return state;
}
/**
 * A second iteration at the finds, its log sequence shifted by 0 or 1 so the first deal reads the given parity. Lines
 * logged before the deal do not depend on the sequence number, so one trial run says which shift that takes.
 */
function withParity(parity: 0 | 1): GameState {
  const state = unsalted(toRun(2));
  const trial = record(dealt(state)).salt ?? 0;
  return { ...state, logSeq: state.logSeq + ((trial + parity) % 2) };
}

describe('the salt (acceptance 7)', () => {
  it('starts null and is set from the log sequence at the first deal', () => {
    const before = withParity(0);
    expect(record(before).salt).toBeNull();
    const after = dealt(before);
    const salt = record(after).salt;
    expect(salt).not.toBeNull();
    expect(Number.isInteger(salt) && (salt ?? 1) % 2 === 0).toBe(true);
    // Exactly the sequence number before the deck's first omen line, which the scheduler logs right after the deal
    // (reviewer W's N1: a range let `logSeq + 1` pass).
    const omen = after.logs.find((entry) => entry.category === 'WARN' && entry.text.includes('SUBNET_SCAN'));
    expect(omen).toBeDefined();
    expect(salt).toBe((omen?.seq ?? 0) - 1);
  });

  it('deals differently at iteration 2 for parities 0 and 1', () => {
    expect(dealt(withParity(0)).observation.deals).toEqual({ [DECK]: [KEY] });
    expect(dealt(withParity(1)).observation.deals).toEqual({ [DECK]: [QUEUE] });
  });

  it('is set once: a later deal in a later iteration keeps it', () => {
    const first = dealt(withParity(1));
    const salt = record(first).salt;
    const later = dealt(unsalted(nextRun(first)));
    expect(later.iteration).toBe(3);
    expect(record(later).salt).toBe(salt);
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
