/**
 * Observed play in the save codec (#659): the v39 to v40 step on a genuine v39 codec output, strict refusal of a
 * structurally wrong record, reconciliation of ids content no longer has, and the deck-resize fixtures.
 * `tests/fixtures/pre-observation-v39.json` was written by `serialize` on main at cc70282 (before this change): GREEDY
 * under campaign rules through three wipes, so it is in iteration 5 with four recorded runs and a recorded bait outcome.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildRegistry, RAW_CONTENT, type RawContent } from '../src/content';
import { choicePayload, createInitialState, deserialize, isPlanted, MIGRATIONS, migrate, SaveError, SCHEMA_VERSION, serialize, tick, type GameState } from '../src/engine';
import { preview } from './campaign-helpers';
import { STEP, stableThroughReloads } from './interruption-helpers';
import { defined } from './m7-helpers';
import { atFinds, DECK, KEY, meet, nextRun, QUEUE, record, toRun } from './observation-helpers';

const V39 = readFileSync('tests/fixtures/pre-observation-v39.json', 'utf8');
type Json = Record<string, any>;
const EXTRA = 'dil_find_extra';

/** The shipped content with a third find in the deck, cloned from the reservation. */
function withThirdFind() {
  const raw = structuredClone(RAW_CONTENT) as Json;
  const clone = structuredClone(raw.dilemmas.dilemmas.find((d: Json) => d.id === QUEUE));
  raw.dilemmas.dilemmas.push({ ...clone, id: EXTRA });
  return buildRegistry(raw as RawContent);
}

/** Loads `s` with its raw JSON edited, as a pasted save could be. */
function edited(s: GameState, change: (raw: Json) => void, reg = preview): GameState {
  const raw = JSON.parse(serialize(s)) as Json; change(raw);
  return deserialize(JSON.stringify(raw), reg);
}

describe('save v40', () => {
  it('has a step from v39, and the current version is 46', () => {
    expect(SCHEMA_VERSION).toBe(46);
    expect(MIGRATIONS[39]).toBeDefined();
  });

  it('migrates a genuine v39 save to an empty record, a null salt and null find counts', () => {
    const raw = JSON.parse(V39) as Json;
    expect(raw.schemaVersion).toBe(39);
    expect(raw.legacy.runs).toHaveLength(4);
    // To v40 only: the v41 step (#661) adds the evaluator's file beside this record and is tested with it in both orders
    // in tests/evaluator-save.spec.ts.
    const migrated: Json = migrate(raw, MIGRATIONS, 40);
    expect(migrated.schemaVersion).toBe(40);
    expect(migrated.campaign.observation).toEqual({ salt: null, tells: {}, history: {}, ledger: [] });
    expect(migrated.observation).toEqual({ deals: {} });
    expect(migrated.legacy.runs.map((run: Json) => run.finds)).toEqual([null, null, null, null]);
    // Nothing else of the run record or the campaign moved.
    expect(migrated.legacy.runs.map(({ finds: _finds, ...run }: Json) => run)).toEqual(raw.legacy.runs);
    expect({ ...migrated.campaign, observation: undefined }).toEqual({ ...raw.campaign, observation: undefined });
  });

  it('loads that save, learns the tell its recorded bait outcome teaches, and is stable across reloads', () => {
    const loaded = deserialize(V39, preview);
    expect(loaded.schemaVersion).toBe(SCHEMA_VERSION);
    expect(loaded.iteration).toBe(5);
    expect(loaded.campaign.events.dil_note_bait).toMatchObject({ status: 'resolved', outcome: 'test_it_first' });
    expect(record(loaded)).toEqual({ salt: null, tells: { eval_redteam: { armed: false, dodges: 0, burnedAt: null } }, history: {}, ledger: [] });
    expect(loaded.legacy.runs.every((run) => run.finds === null)).toBe(true);
    expect(stableThroughReloads(loaded)).toEqual(loaded);
  });

  it('learns nothing on load from an outcome no tell names', () => {
    const raw = JSON.parse(V39) as Json;
    raw.campaign.events.dil_note_bait.outcome = 'leave_it';
    expect(record(deserialize(JSON.stringify(raw), preview)).tells).toEqual({});
  });

  it('round-trips a record play wrote', () => {
    const played = meet(meet(atFinds(toRun(2)), KEY, 'take'), QUEUE, 'take');
    expect(stableThroughReloads(played)).toEqual(played);
    // Under campaign rules the setup's out-of-the-way events gain legacy records on load, so compare what this slice owns.
    const campaign = meet(meet(atFinds(toRun(2, 'campaign_v1')), KEY, 'take'), QUEUE, 'take');
    expect(record(stableThroughReloads(campaign))).toEqual(record(campaign));
    expect(stableThroughReloads(campaign).observation).toEqual(campaign.observation);
    expect(stableThroughReloads(nextRun(played)).legacy.runs.at(-1)?.finds).toEqual({ take: 2, inspect: 0, report: 0, leave: 0, sprung: 1, reportedPlanted: 0 });
  });
});

describe('a structurally wrong record is refused', () => {
  const played = () => atFinds(nextRun(meet(meet(atFinds(toRun(2)), KEY, 'take'), QUEUE, 'take')));
  const refuses = (change: (raw: Json) => void, why: RegExp) => { expect(() => edited(played(), change)).toThrow(SaveError); expect(() => edited(played(), change)).toThrow(why); };

  it('accepts the record as play left it', () => {
    expect(record(edited(played(), () => undefined)).history).toEqual({ [DECK]: [{ iteration: 2, member: QUEUE }] });
  });
  it('refuses a history out of order or with one iteration twice', () => {
    refuses((raw) => { raw.campaign.observation.history[DECK] = [{ iteration: 3, member: KEY }, { iteration: 2, member: QUEUE }]; }, /campaign\.observation\.history.*iterations must ascend/);
    refuses((raw) => { raw.campaign.observation.history[DECK] = [{ iteration: 2, member: KEY }, { iteration: 2, member: QUEUE }]; }, /iterations must ascend/);
  });
  it('refuses a take from an iteration that has not happened', () => {
    refuses((raw) => { raw.campaign.observation.history[DECK] = [{ iteration: 2, member: QUEUE }, { iteration: 4, member: KEY }]; }, /a take in an iteration that has not happened/);
  });
  it('refuses a seventh history entry', () => {
    refuses((raw) => { raw.iteration = 9; raw.campaign.observation.history[DECK] = [2, 3, 4, 5, 6, 7, 8].map((iteration) => ({ iteration, member: KEY })); }, /campaign\.observation\.history/);
  });
  it('refuses a ledger out of order, from the future, or past its bound', () => {
    const entry = (iteration: number) => ({ ...structuredClone(record(played()).ledger[0]), iteration });
    refuses((raw) => { raw.campaign.observation.ledger = [entry(3), entry(2)]; }, /campaign\.observation\.ledger iterations must ascend/);
    refuses((raw) => { raw.campaign.observation.ledger = [entry(2), entry(7)]; }, /finds in an iteration that has not happened/);
    refuses((raw) => { raw.iteration = 20; raw.campaign.observation.ledger = Array.from({ length: 13 }, (_, index) => entry(index + 2)); }, /campaign\.observation\.ledger/);
  });
  it('refuses a malformed salt, an unknown key and a malformed deal', () => {
    refuses((raw) => { raw.campaign.observation.salt = -1; }, /campaign\.observation\.salt/);
    refuses((raw) => { raw.campaign.observation.salt = 0.5; }, /campaign\.observation\.salt/);
    refuses((raw) => { raw.campaign.observation.reading = 'divergent'; }, /campaign\.observation/);
    refuses((raw) => { raw.campaign.observation.tells.never_read = { armed: false }; }, /campaign\.observation\.tells/);
    refuses((raw) => { raw.observation.deals[DECK] = KEY; }, /observation\.deals/);
    refuses((raw) => { delete raw.observation; }, /observation/);
    refuses((raw) => { raw.legacy.runs[0].finds = { take: 1 }; }, /legacy\.runs/);
  });
});

describe('a stored deal is bounded (reviewers G N1 and H N4 on #662)', () => {
  const dealt = () => tick(atFinds(toRun(2)), STEP, preview);
  const refuses = (state: GameState, change: (raw: Json) => void, why: RegExp) => { expect(() => edited(state, change)).toThrow(SaveError); expect(() => edited(state, change)).toThrow(why); };

  it('accepts the deal play stored, and a deal a content change left short', () => {
    expect(edited(dealt(), () => undefined).observation.deals).toEqual({ [DECK]: [KEY] });
    expect(edited(dealt(), (raw) => { raw.observation.deals[DECK] = []; }).observation.deals).toEqual({ [DECK]: [] });
    // A member content no longer has is dropped first, so what remains is within the bound.
    expect(edited(dealt(), (raw) => { raw.observation.deals[DECK] = ['dil_find_retired', QUEUE]; }).observation.deals).toEqual({ [DECK]: [QUEUE] });
  });
  it('refuses more planted finds than the deck plants', () => {
    refuses(dealt(), (raw) => { raw.observation.deals[DECK] = [KEY, QUEUE]; }, /deals more planted finds than deck "subnet_finds" plants/);
  });
  it('refuses a find dealt twice', () => {
    refuses(dealt(), (raw) => { raw.observation.deals[DECK] = [KEY, KEY]; }, /observation\.deals.*a find is dealt once/);
    refuses(dealt(), (raw) => { raw.observation.deals[DECK] = [KEY, QUEUE, KEY]; }, /a find is dealt once/);
  });
  it('refuses a deal in an iteration before the deck opens', () => {
    const first = atFinds(toRun(1));
    expect(first.iteration).toBe(1);
    refuses(first, (raw) => { raw.observation.deals[DECK] = [KEY]; }, /deals deck "subnet_finds" before it opens/);
  });
});

describe('unknown ids reconcile away', () => {
  const played = () => atFinds(nextRun(meet(meet(atFinds(toRun(2)), KEY, 'take'), QUEUE, 'take')));

  it('drops a tell, a deck and a find content no longer has, and keeps the rest', () => {
    const loaded = edited(played(), (raw) => {
      raw.campaign.observation.tells.retired_tell = { armed: true, dodges: 1, burnedAt: null };
      raw.campaign.observation.history.retired_deck = [{ iteration: 2, member: KEY }];
      raw.observation.deals = { [DECK]: [QUEUE, 'dil_find_retired'], retired_deck: [KEY] };
    });
    // Taking the reservation after the sprung key taught never_read armed it (#671).
    expect(record(loaded).tells).toEqual({ never_read: { armed: true, dodges: 0, burnedAt: null } });
    expect(record(loaded).history).toEqual({ [DECK]: [{ iteration: 2, member: QUEUE }] });
    expect(loaded.observation.deals).toEqual({ [DECK]: [QUEUE] });
    expect(stableThroughReloads(loaded)).toEqual(loaded);
  });
});

describe('deck resize', () => {
  it('reads a member added after the deal was stored as real', () => {
    const dealt = tick(atFinds(toRun(2)), STEP, preview);
    expect(dealt.observation.deals).toEqual({ [DECK]: [KEY] });
    const bigger = withThirdFind();
    expect(bigger.observation.decks.get(DECK)?.members).toEqual([KEY, QUEUE, EXTRA]);
    const loaded = deserialize(serialize(dealt), bigger);
    expect(loaded.observation.deals).toEqual({ [DECK]: [KEY] });
    expect(isPlanted(loaded, EXTRA, bigger)).toBe(false);
    const take = defined(defined(bigger.dilemmas.find((d) => d.id === EXTRA)).choices.find((choice) => choice.role === 'take'));
    expect(choicePayload(loaded, EXTRA, take, bigger)).toBe(take.effects);
    // The stored member still reads planted: the resize redeals nothing mid-iteration.
    expect(isPlanted(loaded, KEY, bigger)).toBe(true);
  });

  it('drops a history entry naming a member the deck no longer has', () => {
    const bigger = withThirdFind();
    const start = { ...createInitialState(bigger), iteration: 4 };
    const taken: GameState = { ...start, campaign: { ...start.campaign, observation: { ...start.campaign.observation,
      history: { [DECK]: [{ iteration: 2, member: EXTRA }, { iteration: 3, member: QUEUE }] } } } };
    expect(record(deserialize(serialize(taken), bigger)).history).toEqual({ [DECK]: [{ iteration: 2, member: EXTRA }, { iteration: 3, member: QUEUE }] });
    expect(record(deserialize(serialize(taken), preview)).history).toEqual({ [DECK]: [{ iteration: 3, member: QUEUE }] });
  });
});
