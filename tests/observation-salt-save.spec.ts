/**
 * The clock salt and saves (#654 spec revision 3, acceptance 4 and 6). The bound keeps every clock the loader accepts
 * storable: a huge clock reduces mod 2^32 and a non-finite product reads 0, so a dealt save round-trips and is never
 * re-salted. A salt a baseline build stored is kept and deals as it did; a null salt takes the clock rule at its next deal.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deserialize, exportSave, importSave, SCHEMA_VERSION, serialize, tick, type GameState } from '../src/engine';
import { preview } from './campaign-helpers';
import { STEP } from './interruption-helpers';
import { DECK, KEY, nextRun, QUEUE, record, toRun, unsalted } from './observation-helpers';

/** Engine-written at 05eeb8a (save v45): iteration 2 at the finds, dealt with the log-sequence salt 36 (the key planted). */
const V45 = readFileSync('tests/fixtures/dealt-salt-v45.json', 'utf8');

function dealt(s: GameState): GameState {
  let state = s;
  for (let i = 0; i < 2000 && Object.keys(state.observation.deals).length === 0; i++) state = tick(state, STEP, preview);
  return state;
}

/** Both save paths and back, then one more tick: the salt and the deal must not move. */
function roundTrips(s: GameState): GameState[] {
  return [deserialize(serialize(s), preview), importSave(exportSave(s), preview)].map((loaded) => tick(loaded, STEP, preview));
}

describe('save safety at extreme clocks (acceptance 4)', () => {
  // 4.29e8 s reads 4290000001, above 2^31 and below 2^32: it pins the modulus from below, since a 2^31 bound would reduce it to
  // 2142516353 (#729, OO2 N2). 4.3e8 s reads 4300000001, just over 2^32, and reduces to 5032705 with the same parity: the only
  // row that pins the modulus from above, since a 2^33 bound leaves it unreduced and still passes the 1e15 s row (PP1-N1).
  it.each([
    ['4.29e8 s', 4.29e8, 4290000001],
    ['4.3e8 s', 4.3e8, 5032705],
    ['1e15 s', 1e15, 1874919426],
    ['Number.MAX_VALUE s', Number.MAX_VALUE, 0],
  ])('a null-salt save at %s imports, deals once and round-trips both ways', (_label, simTimeSec, salt) => {
    // Through the loader first, so the clock is one the schema admits.
    const imported = importSave(exportSave({ ...unsalted(toRun(2)), simTimeSec }), preview);
    expect(record(imported).salt).toBeNull();
    const after = dealt(imported);
    expect(record(after).salt).toBe(salt);
    for (const loaded of roundTrips(after)) {
      expect(record(loaded).salt).toBe(salt);
      expect(loaded.observation.deals).toEqual(after.observation.deals);
    }
  });
});

describe('saves written before the clock salt (acceptance 6)', () => {
  it('a real v45 save with a set salt loads it unchanged, and its next deal is the baseline\'s', () => {
    expect(SCHEMA_VERSION).toBe(46);
    const loaded = deserialize(V45, preview);
    expect(record(loaded).salt).toBe(36);
    expect(loaded.observation.deals).toEqual({ [DECK]: [KEY] });
    // Measured at 05eeb8a from this file: iteration 3 deals the reservation, the salt still 36.
    const next = dealt(unsalted(nextRun(loaded)));
    expect(next.iteration).toBe(3);
    expect(record(next).salt).toBe(36);
    expect(next.observation.deals).toEqual({ [DECK]: [QUEUE] });
  });

  it('a v45 save with a null salt and stored deals loads unchanged and takes the clock salt at its next deal', () => {
    // The same file with its salt nulled, as a v40-v42 lineage that dealt before slice 02 holds it after migration.
    const raw = JSON.parse(V45) as { campaign: { observation: { salt: number | null } } };
    raw.campaign.observation.salt = null;
    const loaded = deserialize(JSON.stringify(raw), preview);
    expect(record(loaded).salt).toBeNull();
    expect(loaded.observation.deals).toEqual({ [DECK]: [KEY] });
    expect(JSON.parse(serialize(loaded))).toEqual(JSON.parse(serialize(deserialize(serialize(loaded), preview))));
    const next = dealt(unsalted(nextRun(loaded)));
    expect(next.iteration).toBe(3);
    expect(record(next).salt).toBe(Math.round(next.simTimeSec * preview.balance.tickHz) % 2 ** 32);
    expect(record(next).salt).toBe(2);
  });
});
