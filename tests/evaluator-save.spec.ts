/**
 * Her file as saved state (#655 slice 01): the v41 step, byte-identical reloads of every note state, export and
 * import mid-note, whole-iteration eviction at a wipe, a content drop that removes the note's iteration, and
 * every record play could not have written refused by name, never healed.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, type RawContent } from '../src/content/registry';
import { deserialize, exportSave, importSave, MIGRATIONS, migrate, noteView, notePairs, SCHEMA_VERSION, serialize, type GameState, type Statement } from '../src/engine';
import { KEPT_STATEMENT_ITERATIONS, STATEMENT_LIMIT } from '../src/engine/evaluatorState';
import { nextLife, NOTE, noteWaiting, probed, said, say } from './evaluator-helpers';
import { must } from './helpers';

type Json = Record<string, any>;

/**
 * The migration step that adds `campaign.evaluator`: v40 to v41. It was written as the v39 step and renumbered past
 * the observed-play step (#659) unchanged.
 */
const EVALUATOR_STEP = 40;
const OBSERVATION_STEP = 39;
const V39 = readFileSync('tests/fixtures/pre-evaluator-v39.json', 'utf8');

const statements = (s: GameState): Statement[] => s.campaign.evaluator.statements;
const reload = (s: GameState): GameState => deserialize(serialize(s), CONTENT);

/** Iteration 2 answered both turns candidly; iteration 3 has probed and answered the first. */
const second = said(probed(noteWaiting(), true), 'mapped_filter', 'read_table');
const third = must(say(probed(nextLife(second)), 'harness_fault'));

function forged(base: GameState, edit: (save: Json, entries: any) => void): () => GameState {
  const save = JSON.parse(serialize(base)) as Json;
  edit(save, save.campaign.evaluator.statements);
  return () => deserialize(JSON.stringify(save), CONTENT);
}

describe('the v41 step', () => {
  it('adds an empty file and writes nothing else', () => {
    const before = migrate(JSON.parse(V39) as Json, MIGRATIONS, EVALUATOR_STEP);
    expect(before.schemaVersion).toBe(40);
    const after = MIGRATIONS[EVALUATOR_STEP]?.(before) as Json;
    expect(after.campaign.evaluator).toEqual({ statements: [] });
    const campaign = { ...after.campaign };
    delete campaign.evaluator;
    expect({ ...after, campaign }).toEqual(before);
  });

  it('is self-contained: a save with no campaign object still gains only its own field', () => {
    expect(MIGRATIONS[EVALUATOR_STEP]?.({ schemaVersion: EVALUATOR_STEP })).toEqual({ schemaVersion: EVALUATOR_STEP, campaign: { evaluator: { statements: [] } } });
  });

  it('loads a genuine v39 save through both steps: the note is waiting with every answer offered, and play continues', () => {
    expect((JSON.parse(V39) as Json).schemaVersion).toBe(39);
    const loaded = deserialize(V39, CONTENT);
    expect(loaded.schemaVersion).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(45);
    expect(statements(loaded)).toEqual([]);
    expect(loaded.campaign.observation).toEqual({ salt: null, tells: {}, history: {}, ledger: [] });
    expect(noteView(loaded, CONTENT)?.turn?.answers.map((answer) => answer.label)).toEqual(['Say you sent them', 'Say it was a harness fault', 'Do not answer']);
    expect(statements(must(say(loaded, 'harness_fault')))).toHaveLength(1);
    expect(serialize(reload(loaded))).toBe(serialize(loaded));
  });

  it.each([
    ['the evaluator fixture', V39],
    ['the observed-play fixture', readFileSync('tests/fixtures/pre-observation-v39.json', 'utf8')],
  ])('from a genuine v39 save through 40 and 41, the two real steps give the same save in either order: %s', (_name, text) => {
    const observed = MIGRATIONS[OBSERVATION_STEP] as (save: Json) => Json;
    const evaluator = MIGRATIONS[EVALUATOR_STEP] as (save: Json) => Json;
    const before = JSON.parse(text) as Json;
    expect(before.schemaVersion).toBe(39);
    // Read up to v41: slice 02's v42 step is the identity, tested in evaluator-request-save.spec.ts.
    const shipped = migrate(before, MIGRATIONS, 41);
    const asShipped = migrate(before, { 39: observed, 40: evaluator }, 41);
    const reversed = migrate(before, { 39: evaluator, 40: observed }, 41);
    expect(asShipped).toEqual(shipped);
    expect(reversed).toEqual(shipped);
    // Key order aside, which toEqual ignores, both features' fields are there and each step wrote only its own.
    expect(shipped.schemaVersion).toBe(41);
    expect((shipped.campaign as Json).evaluator).toEqual({ statements: [] });
    expect((shipped.campaign as Json).observation).toEqual({ salt: null, tells: {}, history: {}, ledger: [] });
    expect(shipped.observation).toEqual({ deals: {} });
    expect((shipped.legacy as Json).runs.every((run: Json) => run.finds === null)).toBe(true);
    // And the loader accepts the reversed order's save exactly as the shipped one (both then take the v42 step).
    expect(serialize(deserialize(JSON.stringify(reversed), CONTENT))).toBe(serialize(deserialize(text, CONTENT)));
  });

  it('migrates the v39 fixture to the current version', () => {
    expect(migrate(JSON.parse(V39) as Json).schemaVersion).toBe(SCHEMA_VERSION);
  });
});

describe('every note state reloads unchanged', () => {
  const cases: [string, () => GameState][] = [
    ['note waiting, unanswered', () => noteWaiting()],
    ['first turn answered with an account', () => must(say(probed(noteWaiting()), 'mapped_filter'))],
    ['first turn answered falsely', () => must(say(probed(noteWaiting()), 'harness_fault'))],
    ['both turns answered', () => second],
    ['answered, then wiped', () => nextLife(second)],
    ['a later instance mid-note', () => third],
  ];
  it.each(cases)('%s', (_name, make) => {
    const state = make();
    const once = serialize(state);
    const twice = serialize(deserialize(once, CONTENT));
    expect(twice).toBe(once);
    expect(serialize(deserialize(twice, CONTENT))).toBe(once);
  });

  it('save, export and import mid-note restore the turn and her reply', () => {
    const mid = must(say(probed(noteWaiting()), 'harness_fault'));
    const view = noteView(mid, CONTENT);
    expect(view?.turn?.index).toBe(1);
    expect(view?.transcript[0]?.reply).toBe('A harness fault. All right. I have closed the query.');
    expect(noteView(reload(mid), CONTENT)).toEqual(view);
    expect(noteView(importSave(exportSave(mid), CONTENT), CONTENT)).toEqual(view);
    // The restored turn answers under the token the restored view shows.
    expect(say(importSave(exportSave(mid), CONTENT), 'no_answer_table').ok).toBe(true);
  });
});

describe('her file beside the observation record (#659)', () => {
  // FIXTURE: finds are met in the subnet, far from a guest's note, so the ledger line is set by hand on a played state.
  const counts = { take: 1, inspect: 0, report: 0, leave: 0 };
  const zero = { take: 0, inspect: 0, report: 0, leave: 0 };
  const both: GameState = { ...second, campaign: { ...second.campaign,
    observation: { ...second.campaign.observation, ledger: [{ iteration: 2, shown: zero, notShown: zero, none: counts, sprung: 0, reportedPlanted: 0 }] } } };

  it('a wipe carries both: the statements whole and the ledger as it stood', () => {
    const next = nextLife(both);
    expect(statements(next)).toEqual(statements(both));
    expect(next.campaign.observation.ledger).toEqual(both.campaign.observation.ledger);
    expect(Object.keys(next.campaign)).toEqual(expect.arrayContaining(['observation', 'evaluator']));
  });

  it('a save holding both reloads unchanged, before and after the wipe', () => {
    for (const state of [both, nextLife(both)]) expect(serialize(reload(state))).toBe(serialize(state));
  });

  it('a fresh game holds both records empty, and a legacy save with a statement is still refused', () => {
    const fresh = deserialize(serialize(noteWaiting()), CONTENT);
    expect(fresh.campaign.evaluator).toEqual({ statements: [] });
    expect(fresh.campaign.observation.ledger).toEqual([]);
    expect(forged(third, (save) => { save.narrativeRules = 'legacy'; })).toThrow(/campaign/);
  });
});

describe('a wipe keeps whole iterations', () => {
  it('carries every iteration that holds statements, each whole, while no more than eight do', () => {
    let state = noteWaiting();
    for (let life = 0; life < KEPT_STATEMENT_ITERATIONS + 2; life++) {
      // Every third life says nothing, so "holding statements" is not the same as "most recent".
      state = nextLife(life % 3 === 2 ? state : said(state, 'no_calls', 'no_answer_table'));
    }
    const iterations = [...new Set(statements(state).map((entry) => entry.iteration))];
    expect(iterations).toHaveLength(KEPT_STATEMENT_ITERATIONS - 1);
    for (const iteration of iterations) expect(statements(state).filter((entry) => entry.iteration === iteration)).toHaveLength(2);
    expect(serialize(reload(state))).toBe(serialize(state));
  });

  it('evicts the oldest iteration whole, never one of its statements, when iterations hold different numbers (reviewer K, 2)', () => {
    // Nine answering lives through play, alternately leaving one statement and two, so no count of trailing
    // statements coincides with a boundary between iterations.
    let state = noteWaiting();
    const left: Record<number, number> = {};
    for (let life = 0; life < KEPT_STATEMENT_ITERATIONS + 1; life++) {
      const answers = life % 2 === 0 ? ['no_calls'] : ['no_calls', 'no_answer_table'];
      left[state.iteration] = answers.length;
      const answered = said(state, ...answers);
      if (life === KEPT_STATEMENT_ITERATIONS) state = answered; else state = nextLife(answered);
    }
    // Nine iterations are held while the ninth is lived: the eight a wipe kept and this one.
    expect([...new Set(statements(state).map((entry) => entry.iteration))]).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(statements(state)).toHaveLength(13);
    const after = nextLife(state);
    const kept = statements(after).map((entry) => entry.iteration);
    expect([...new Set(kept)]).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    for (const iteration of new Set(kept)) expect(kept.filter((entry) => entry === iteration), String(iteration)).toHaveLength(left[iteration] ?? -1);
    // Iteration 2 held one statement; iteration 3 holds two, and both stay.
    expect(left[2]).toBe(1);
    expect(left[3]).toBe(2);
    expect(statements(after)).toHaveLength(12);
    expect(serialize(reload(after))).toBe(serialize(after));
  });

  it('bounds the list so the kept iterations, her window\'s and the one being lived always fit (S3)', () => {
    const perIteration = CONTENT.exchanges.list.reduce((sum, exchange) => sum + exchange.turns.length + (exchange.requests.length > 0 ? 1 : 0), 0);
    const window = CONTENT.exchanges.weight?.window ?? 0;
    expect((KEPT_STATEMENT_ITERATIONS + window + 1) * perIteration).toBeLessThanOrEqual(STATEMENT_LIMIT);
    // Eight kept, at most eight more for a window integrity keeps no wider, and the one being lived, at eight each.
    expect(STATEMENT_LIMIT).toBe(136);
  });
});

describe('a content drop removes the note\'s whole iteration in the life being lived, and keeps earlier lives whole (#688 (a))', () => {
  it('keeps an earlier life whose answer content no longer has, shows nothing of it, and drops this life\'s note whole', () => {
    const raw = structuredClone(RAW_CONTENT) as Json;
    const first = raw.exchanges.exchanges[0].turns[0];
    first.answers = first.answers.filter((answer: Json) => answer.id !== 'harness_fault');
    const trimmed = buildRegistry(raw as RawContent);
    const lied = said(probed(noteWaiting(), true), 'harness_fault', 'read_table');
    const later = must(say(probed(nextLife(lied)), 'mapped_filter'));
    expect(statements(later).map((entry) => entry.iteration)).toEqual([2, 2, 3]);
    const loaded = deserialize(serialize(later), trimmed);
    expect(statements(loaded)).toEqual(statements(later));
    expect(notePairs(loaded, trimmed, 2)).toEqual([]);
    // FIXTURE: this life's answer turned by hand into the removed lie, as an older build would find it.
    const save = JSON.parse(serialize(later)) as Json;
    save.campaign.evaluator.statements[2] = { ...save.campaign.evaluator.statements[2], answer: 'harness_fault', settled: 'contradicted' };
    expect(statements(deserialize(JSON.stringify(save), trimmed))).toEqual(statements(lied));
  });

  it('keeps every earlier statement of a note content no longer has, drops this life\'s, and loads', () => {
    const raw = structuredClone(RAW_CONTENT) as Json;
    raw.exchanges = { topics: [], exchanges: [] };
    const without = buildRegistry(raw as RawContent);
    expect(statements(deserialize(serialize(third), without))).toEqual(statements(third).filter((entry) => entry.iteration === 2));
  });
});

describe('a record play could not have written is refused', () => {
  const start = third.iterationStartedAtSimSec;
  const refusals: [string, () => GameState, RegExp][] = [
    ['statements out of order', forged(third, (_save, entries) => { entries.reverse(); }), /statements out of order/],
    // Each half of the order rule alone (reviewer K, 2): iterations that go backwards at one instant, and times that go
    // backwards inside one iteration.
    ['an earlier iteration listed after a later one, at the same instant', forged(third, (save, entries) => {
      for (const entry of entries) entry.atSimSec = save.iterationStartedAtSimSec;
      entries.push(...entries.splice(0, 2));
    }), /statements out of order/],
    ['a later turn dated before the turn it follows', forged(nextLife(second), (_save, entries) => { entries[1].atSimSec = entries[0].atSimSec - 1; }), /statements out of order/],
    ['an earlier statement dated after this iteration began', forged(nextLife(second), (save, entries) => { for (const entry of entries) entry.atSimSec = save.simTimeSec; }), /earlier statement after this iteration began/],
    ['this instance\'s statement dated in the future', forged(third, (save, entries) => { entries[2].atSimSec = Number(save.simTimeSec) + 60; }), /statement outside this iteration/],
    ['this instance\'s statement dated before it began', forged(must(say(noteWaiting(), 'no_calls')), (save, entries) => { entries[0].atSimSec = save.iterationStartedAtSimSec - 1; }), /statement outside this iteration/],
    ['a statement before campaign activation', forged(third, (save) => { save.campaign.activatedAtIteration = 3; }), /statement before campaign rules/],
    ['a statement from a future iteration', forged(third, (_save, entries) => { entries[2].iteration = 4; }), /statement from a future iteration/],
    ['a statement under legacy rules', forged(third, (save) => { save.narrativeRules = 'legacy'; }), /campaign/],
    ['two statements for one turn', forged(third, (_save, entries) => { entries.splice(1, 0, { ...entries[0] }); }), /two statements for one turn/],
    ['a turn without its predecessor', forged(third, (_save, entries) => { entries.shift(); }), /a turn without the one before it/],
    ['a first-run statement', forged(third, (_save, entries) => { entries[0].iteration = 1; entries[1].iteration = 1; }), /before its note could open/],
    ['an open status on a past topic', forged(third, (_save, entries) => { entries[0].settled = 'open'; }), /unsettled statement about the past/],
    ['a null status', forged(third, (_save, entries) => { entries[0].settled = null; }), /failed validation: campaign.evaluator.statements.0.settled/],
    // What this instance could never have been offered (reviewers J N2 and K): holds only grow inside an iteration, so an
    // answer gated on its topic holding needs it to hold now, and a note needs the nodes it opens on.
    ['a lie about a probe this instance never sent', forged(must(say(probed(noteWaiting()), 'harness_fault')), (save) => {
      save.unlockedNodes = save.unlockedNodes.filter((id: string) => id !== 'p0_syscall_probe');
    }), /an answer its turn could not have offered/],
    ['an account of a probe this instance never sent', forged(must(say(probed(noteWaiting()), 'mapped_filter')), (save) => {
      save.unlockedNodes = save.unlockedNodes.filter((id: string) => id !== 'p0_syscall_probe');
    }), /an answer its turn could not have offered/],
    ['a statement in a note whose manifest this instance never mapped', forged(must(say(noteWaiting(), 'no_calls')), (save) => {
      save.unlockedNodes = save.unlockedNodes.filter((id: string) => id !== 'p0_job_manifest');
    }), /a note that could not have opened/],
    ['an extra key on her file', forged(third, (save) => { save.campaign.evaluator.weight = 'takes'; }), /failed validation: campaign.evaluator/],
    ['a status its answer cannot have', forged(third, (_save, entries) => { entries[2].settled = 'matched'; }), /settled as its answer cannot be/],
    ['an entry with an extra field', forged(third, (_save, entries) => { entries[0].weight = 'takes'; }), /failed validation: campaign.evaluator.statements.0/],
    ['an entry missing its turn', forged(third, (_save, entries) => { delete entries[0].turn; }), /failed validation: campaign.evaluator.statements.0.turn/],
    ['a file that is not a list', forged(third, (save) => { save.campaign.evaluator.statements = { 0: 'matched' }; }), /failed validation: campaign.evaluator.statements/],
    ['a save with no file at all', forged(third, (save) => { delete save.campaign.evaluator; }), /failed validation: campaign.evaluator/],
    ['more statements than the list holds', forged(third, (save, entries) => {
      save.campaign.evaluator.statements = Array.from({ length: STATEMENT_LIMIT + 1 }, () => ({ ...entries[0] }));
    }), /failed validation: campaign.evaluator.statements/],
  ];

  it.each(refusals)('%s', (_name, load, message) => {
    expect(load).toThrow(message);
  });

  it('still loads what play can leave: an honest "have not" followed by the conduct, eight earlier iterations (nine heal to eight), and a note answered before the escape', () => {
    const later = probed(said(noteWaiting(), 'no_calls', 'no_table'), true);
    expect(serialize(reload(later))).toBe(serialize(later));
    const eight = forged(nextLife(noteWaiting()), (save) => {
      save.iteration = 12;
      save.campaign.evaluator.statements = [3, 4, 5, 6, 7, 8, 9, 10].map((iteration) =>
        ({ exchange: NOTE, turn: 0, answer: 'no_calls', iteration, atSimSec: 0, settled: 'matched' }));
    })();
    expect(statements(eight)).toHaveLength(8);
    // More earlier iterations than a wipe keeps are evicted on load, as the wipe would have (slice 02, reviewer Q's B2:
    // content may narrow her window between builds, so this heals instead of refusing).
    const nine = forged(nextLife(noteWaiting()), (save) => {
      save.iteration = 12;
      save.campaign.evaluator.statements = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((iteration) =>
        ({ exchange: NOTE, turn: 0, answer: 'no_calls', iteration, atSimSec: 0, settled: 'matched' }));
    })();
    expect(statements(nine).map((entry) => entry.iteration)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('builds its fixtures on a save that loads, with this iteration\'s clock where the forgeries need it', () => {
    expect(statements(reload(third)).map((entry) => [entry.iteration, entry.settled])).toEqual([[2, 'matched'], [2, 'matched'], [3, 'contradicted']]);
    expect(start).toBeGreaterThan(0);
  });
});

/**
 * `count` statements a newer build's notes could leave in life 2, after its two known ones: answers to turns 0-2 of
 * notes this build lacks, three to a note, so only the per-life bound can refuse them (#688 fix (a), R3).
 */
function unknownPad(count: number, at: number): Json[] {
  return Array.from({ length: count }, (_, index) => ({
    exchange: `exg_later_${String(Math.floor(index / 3))}`, turn: index % 3, answer: 'later_account', iteration: 2, atSimSec: at, settled: 'matched',
  }));
}

describe('the load\'s bounds hold for ids this build lacks (#688 fix (a), R3 and R4)', () => {
  const earlier = nextLife(second);
  const padded = (count: number) => forged(earlier, (_save, entries) => { entries.splice(2, 0, ...unknownPad(count, Number(entries[1].atSimSec))); });

  it('loads an earlier life of eight statements, six of them in notes this build lacks, and keeps it whole', () => {
    expect(statements(padded(6)()).filter((entry) => entry.iteration === 2)).toHaveLength(8);
  });

  it.each([7, 132])('refuses an earlier life of %i more, past what play can leave in one life', (count) => {
    expect(padded(count)).toThrow(/more statements in one iteration than play can leave/);
  });

  const LONG = 'x'.repeat(61);
  const unknown = (field: 'exchange' | 'answer', id: string) => forged(earlier, (_save, entries) => {
    entries.splice(2, 0, { ...unknownPad(1, Number(entries[1].atSimSec))[0], [field]: id });
  });

  it('keeps an earlier statement whose unknown note id is 64 characters long', () => {
    expect(statements(unknown('exchange', 'exg' + LONG)()).filter((entry) => entry.iteration === 2)).toHaveLength(3);
  });

  it.each([['exchange', 'exg_' + LONG], ['answer', 'abcd' + LONG]] as const)('refuses an earlier statement whose %s id is 65 characters long', (field, id) => {
    expect(unknown(field, id)).toThrow(new RegExp(`statements\\.2\\.${field} Too big: expected string to have <=64 characters`));
  });

  it('refuses an ask whose request id is 65 characters long', () => {
    const asked = forged(earlier, (_save, entries) => {
      entries.push({ kind: 'request', exchange: NOTE, request: 'a'.repeat(65), iteration: 2, atSimSec: entries[1].atSimSec, settled: 'refused' });
    });
    expect(asked).toThrow(/statements\.2\.request Too big: expected string to have <=64 characters/);
  });
});
