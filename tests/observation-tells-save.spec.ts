/**
 * Save v43 (#671): the 42 to 43 step on a genuine v42 codec output, the shapes a load refuses, and that no refusal
 * reads content. `tests/fixtures/pre-tells-v42.json` was written by `serialize` on main at 2888bd0 before this change:
 * iteration 2 inspected both finds (the planted key taught `never_read`), a wipe, then iteration 3 reported the real key
 * with the planted reservation still to come, so the save holds a mid-iteration ledger entry with a report in it.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deserialize, findCounts, MIGRATIONS, migrate, SaveError, serialize, type GameState } from '../src/engine';
import { preview } from './campaign-helpers';
import { stableThroughReloads } from './interruption-helpers';
import { meet, nextRun, QUEUE, record } from './observation-helpers';

const V42 = readFileSync('tests/fixtures/pre-tells-v42.json', 'utf8');
type Json = Record<string, any>;
const roles = (counts: Partial<Record<'take' | 'inspect' | 'report' | 'leave', number>>) => ({ take: 0, inspect: 0, report: 0, leave: 0, ...counts });

/** Loads `s` with its raw JSON edited, as a pasted save could be. */
function edited(s: GameState, change: (raw: Json) => void): GameState {
  const raw = JSON.parse(serialize(s)) as Json; change(raw);
  return deserialize(JSON.stringify(raw), preview);
}
const refuses = (s: GameState, change: (raw: Json) => void, why: RegExp) => {
  expect(() => edited(s, change)).toThrow(SaveError);
  expect(() => edited(s, change)).toThrow(why);
};

describe('save v43 (acceptance 10)', () => {
  it('migrates a genuine v42 save: null burnedAt and reportedPlanted, armed, dodges and salt kept, nothing else moved', () => {
    const raw = JSON.parse(V42) as Json;
    expect(raw.schemaVersion).toBe(42);
    const migrated: Json = migrate(raw, MIGRATIONS, 43);
    expect(migrated.schemaVersion).toBe(43);
    expect(migrated.campaign.observation).toEqual({
      salt: null,
      tells: { never_read: { armed: false, dodges: 0, burnedAt: null } },
      history: {},
      ledger: [
        { iteration: 2, shown: roles({}), notShown: roles({ inspect: 1 }), none: roles({ inspect: 1 }), sprung: 0, reportedPlanted: null },
        { iteration: 3, shown: roles({}), notShown: roles({ report: 1 }), none: roles({}), sprung: 0, reportedPlanted: null },
      ],
    });
    expect(migrated.legacy.runs.map((run: Json) => run.finds)).toEqual([
      { take: 0, inspect: 0, report: 0, leave: 0, sprung: 0, reportedPlanted: null },
      { take: 0, inspect: 2, report: 0, leave: 0, sprung: 0, reportedPlanted: null },
    ]);
    expect({ ...migrated.campaign, observation: null }).toEqual({ ...raw.campaign, observation: null });
    expect(migrated.legacy.runs.map(({ finds: _f, ...run }: Json) => run)).toEqual(raw.legacy.runs.map(({ finds: _f, ...run }: Json) => run));
    expect({ ...migrated, schemaVersion: 0, campaign: null, legacy: null }).toEqual({ ...raw, schemaVersion: 0, campaign: null, legacy: null });
  });

  it('keeps armed and dodges as a v42 save held them (reviewer W\'s N3)', () => {
    const raw = JSON.parse(V42) as Json;
    raw.campaign.observation.tells.never_read = { armed: true, dodges: 1 };
    const migrated: Json = migrate(raw, MIGRATIONS, 43);
    expect(migrated.campaign.observation.tells.never_read).toEqual({ armed: true, dodges: 1, burnedAt: null });
  });

  it('is self-contained: it reads no content and leaves every other field as it was', () => {
    const save = { schemaVersion: 42, iteration: 7, legacy: { wipes: 3, runs: [{ iteration: 1, finds: null }] }, campaign: { events: {}, observation: { salt: 5, history: {}, tells: {}, ledger: [] } } };
    expect(MIGRATIONS[42]?.(save)).toEqual(save);
  });

  it('loads that save and is stable across reloads; a mid-iteration v42 entry stays null after a report that met a test', () => {
    const loaded = deserialize(V42, preview);
    expect(loaded.iteration).toBe(3);
    expect(loaded.observation.deals).toEqual({ subnet_finds: [QUEUE] });
    expect(stableThroughReloads(loaded)).toEqual(loaded);
    const reported = meet(loaded, QUEUE, 'report');
    expect(record(reported).ledger.at(-1)).toEqual({ iteration: 3, shown: roles({ report: 1 }), notShown: roles({ report: 1 }), none: roles({}), sprung: 0, reportedPlanted: null });
    expect(findCounts(reported).reportedPlanted).toBeNull();
    // The tell is known but was never armed, so declining the planted find with it present adds no dodge.
    expect(record(reported).tells).toEqual({ never_read: { armed: false, dodges: 0, burnedAt: null } });
    const next = nextRun(reported);
    expect(next.legacy.runs.at(-1)?.finds).toEqual({ take: 0, inspect: 0, report: 2, leave: 0, sprung: 0, reportedPlanted: null });
    // A new iteration's entry counts from the start.
    expect(stableThroughReloads(next)).toEqual(next);
  });
});

describe('a v43 record play could not have written is refused', () => {
  const loaded = () => deserialize(V42, preview);

  it('accepts the record as play left it', () => {
    expect(record(edited(loaded(), () => undefined)).tells).toEqual({ never_read: { armed: false, dodges: 0, burnedAt: null } });
  });
  it('refuses a burnedAt from an iteration that has not happened', () => {
    refuses(loaded(), (raw) => { raw.campaign.observation.tells.never_read = { armed: true, dodges: 2, burnedAt: 4 }; }, /a tell burned in an iteration that has not happened/);
  });
  it('refuses a burnedAt on a tell that was never armed', () => {
    refuses(loaded(), (raw) => { raw.campaign.observation.tells.never_read = { armed: false, dodges: 2, burnedAt: 3 }; }, /a tell burned without being armed/);
  });
  it('refuses a burnedAt on a tell with no dodge (reviewers V N2 and W N5)', () => {
    // A burn is set only when dodges reach burnAfter, which integrity holds at 1 or more, and dodges never fall, so no
    // play and no content change can leave a burned tell with none.
    refuses(loaded(), (raw) => { raw.campaign.observation.tells.never_read = { armed: true, dodges: 0, burnedAt: 3 }; }, /a tell burned without a dodge/);
  });
  it('refuses a malformed tell', () => {
    refuses(loaded(), (raw) => { raw.campaign.observation.tells.never_read = { armed: true, dodges: 2 }; }, /campaign\.observation\.tells/);
    refuses(loaded(), (raw) => { raw.campaign.observation.tells.never_read = { armed: true, dodges: 2, burnedAt: 0 }; }, /campaign\.observation\.tells/);
  });
  it('refuses more reports that met a test than the entry or the run holds reports', () => {
    refuses(loaded(), (raw) => { raw.campaign.observation.ledger[1].reportedPlanted = 2; }, /more reports met a test than were made/);
    refuses(loaded(), (raw) => { raw.legacy.runs[1].finds.reportedPlanted = 1; }, /more reports met a test than were made/);
  });
  it('accepts a burned tell that was armed, in an iteration that has happened', () => {
    const burned = edited(loaded(), (raw) => { raw.campaign.observation.tells.never_read = { armed: true, dodges: 2, burnedAt: 3 }; });
    expect(record(burned).tells.never_read).toEqual({ armed: true, dodges: 2, burnedAt: 3 });
  });
});
