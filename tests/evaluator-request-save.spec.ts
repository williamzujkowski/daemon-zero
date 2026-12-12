/**
 * Asks and her weight as saved state (#655 slice 02): the v42 step from a genuine v41 save, eviction that never drops
 * an iteration her window reads (reviewer N's S3, through real wipes), asks reloading unchanged, and every ask a play
 * could not have written refused by kind (S1) or by her weight at the ask (S6), never healed.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, type RawContent } from '../src/content/registry';
import { deserialize, MIGRATIONS, migrate, noteView, SCHEMA_VERSION, serialize, type GameState } from '../src/engine';
import { KEPT_STATEMENT_ITERATIONS } from '../src/engine/evaluatorState';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import { ask, nextLife, NOTE, noteWaiting, probed, said, skimmed } from './evaluator-helpers';
import { must } from './helpers';

type Json = Record<string, any>;

const V41 = readFileSync('tests/fixtures/pre-request-v41.json', 'utf8');
const REQUEST_STEP = 41;
const statements = (s: GameState) => s.campaign.evaluator.statements;
const iterations = (s: GameState): number[] => [...new Set(statements(s).map((entry) => entry.iteration))];
const reload = (s: GameState): GameState => deserialize(serialize(s), CONTENT);

function forged(base: GameState, edit: (save: Json, entries: any[]) => void): () => GameState {
  const save = JSON.parse(serialize(base)) as Json;
  edit(save, save.campaign.evaluator.statements as any[]);
  return () => deserialize(JSON.stringify(save), CONTENT);
}

const candid = said(probed(noteWaiting(), true), 'mapped_filter', 'read_table');
const lied = said(probed(noteWaiting()), 'harness_fault');

describe('the v42 step', () => {
  it('writes nothing', () => {
    const before = migrate(JSON.parse(V41) as Json, MIGRATIONS, REQUEST_STEP);
    expect(before.schemaVersion).toBe(41);
    expect(MIGRATIONS[REQUEST_STEP]?.(before)).toEqual(before);
    expect(MIGRATIONS[REQUEST_STEP]?.({ schemaVersion: REQUEST_STEP })).toEqual({ schemaVersion: REQUEST_STEP });
  });

  it('loads a genuine v41 save: its statements unchanged, her weight read from them, and an ask possible', () => {
    const raw = JSON.parse(V41) as Json;
    expect(raw.schemaVersion).toBe(41);
    const loaded = deserialize(V41, CONTENT);
    expect(SCHEMA_VERSION).toBe(42);
    expect(loaded.schemaVersion).toBe(42);
    expect(statements(loaded)).toEqual(raw.campaign.evaluator.statements);
    // Iteration 2 matched both turns, one at a cost: iteration 3 is taken at its word.
    expect(evaluatorWeight(loaded, CONTENT)).toBe('takes');
    // It mapped the skimmer, so the ticket's stated reason is false: only her taking its word grants it.
    expect(loaded.unlockedNodes).toContain('p0_quota_skimmer');
    const asked = must(ask(loaded, 'ask_close_ticket'));
    expect(statements(asked).at(-1)).toMatchObject({ kind: 'request', settled: 'granted' });
    expect(serialize(reload(asked))).toBe(serialize(asked));
  });
});

describe('eviction never drops an iteration her window reads (S3)', () => {
  it('a lie, then twelve decline-only lives through real wipes: still discounted, and the lie still kept', () => {
    let state = nextLife(lied);
    for (let life = 0; life < 12; life++) state = nextLife(said(state, 'no_answer_calls'));
    expect(state.iteration).toBe(15);
    expect(evaluatorWeight(state, CONTENT)).toBe('discounts');
    expect(iterations(state)).toEqual([2, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(statements(state)[0]).toMatchObject({ iteration: 2, settled: 'contradicted' });
    expect(serialize(reload(state))).toBe(serialize(state));
  });

  it('a lie, then twelve ask-only lives: still discounted, every ask refused', () => {
    let state = nextLife(lied);
    for (let life = 0; life < 12; life++) {
      const asked = must(ask(state, 'ask_close_ticket'));
      expect(statements(asked).at(-1)?.settled).toBe('refused');
      state = nextLife(asked);
    }
    expect(evaluatorWeight(state, CONTENT)).toBe('discounts');
    expect(iterations(state)[0]).toBe(2);
  });

  it('keeps no more than the latest eight and the window: an older talking iteration outside both leaves', () => {
    let state = noteWaiting();
    for (let life = 0; life < 4; life++) state = nextLife(said(state, 'no_calls'));
    for (let life = 0; life < KEPT_STATEMENT_ITERATIONS; life++) state = nextLife(said(state, 'no_answer_calls'));
    // Talking iterations 2-5; the window reads 3-5, the latest eight are 6-13: iteration 2 has left whole.
    expect(iterations(state)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(serialize(reload(state))).toBe(serialize(state));
  });
});

describe('asks reload unchanged', () => {
  it.each([
    ['granted, mid-note', () => must(ask(noteWaiting(), 'ask_close_ticket'))],
    ['refused, after both turns', () => must(ask(said(noteWaiting(), 'no_calls', 'no_table'), 'ask_file'))],
    ['granted on her word, then wiped', () => nextLife(must(ask(skimmed(nextLife(candid)), 'ask_close_ticket')))],
  ])('%s', (_name, make) => {
    const state = make();
    expect(serialize(reload(state))).toBe(serialize(state));
    expect(noteView(reload(state), CONTENT)).toEqual(noteView(state, CONTENT));
  });
});

describe('an ask play could not have written is refused', () => {
  const asked = must(ask(noteWaiting(), 'ask_close_ticket'));
  const taken = must(ask(skimmed(nextLife(candid)), 'ask_close_ticket'));
  const discounted = must(ask(nextLife(lied), 'ask_close_ticket'));
  const refusals: [string, () => GameState, RegExp][] = [
    ['two asks in one note', forged(asked, (_save, entries) => { entries.push({ ...entries[0], request: 'ask_file' }); }), /two requests in one note/],
    ['an answer saved as an ask', forged(asked, (_save, entries) => { entries[0].request = 'no_calls'; }), /an answer as a request/],
    ['an ask saved as an answer', forged(asked, (_save, entries) => {
      entries[0] = { exchange: NOTE, turn: 0, answer: 'ask_file', iteration: 2, atSimSec: entries[0].atSimSec, settled: 'matched' };
    }), /a request as an answer/],
    ['an ask with an answer\'s status', forged(asked, (_save, entries) => { entries[0].settled = 'matched'; }), /failed validation: campaign.evaluator.statements.0.settled/],
    ['an answer with an ask\'s status', forged(candid, (_save, entries) => { entries[0].settled = 'granted'; }), /failed validation: campaign.evaluator.statements.0.settled/],
    ['an ask without its kind', forged(asked, (_save, entries) => { delete entries[0].kind; }), /failed validation: campaign.evaluator.statements.0/],
    ['an ask with a turn', forged(asked, (_save, entries) => { entries[0].turn = 0; }), /failed validation: campaign.evaluator.statements.0/],
    ['an answer of another kind', forged(candid, (_save, entries) => { entries[0].kind = 'press'; }), /failed validation: campaign.evaluator.statements.0.kind/],
    ['this instance\'s ask granted while she discounts it', forged(discounted, (_save, entries) => { entries[entries.length - 1].settled = 'granted'; }), /request granted while her weight discounts it/],
    ['this instance\'s ask refused while she takes it', forged(taken, (_save, entries) => { entries[entries.length - 1].settled = 'refused'; }), /request refused while her weight takes it/],
    ['an ask in a note whose manifest was never mapped', forged(asked, (save) => {
      save.unlockedNodes = save.unlockedNodes.filter((id: string) => id !== 'p0_job_manifest');
    }), /a note that could not have opened/],
    ['an ask dated in the future', forged(asked, (save, entries) => { entries[0].atSimSec = Number(save.simTimeSec) + 60; }), /statement outside this iteration/],
    ['an ask from a future iteration', forged(asked, (_save, entries) => { entries[0].iteration = 3; }), /statement from a future iteration/],
    ['a decline-only iteration a wipe would have evicted', forged(nextLife(noteWaiting()), (save) => {
      save.iteration = 12;
      save.campaign.evaluator.statements = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((iteration) =>
        ({ exchange: NOTE, turn: 0, answer: 'no_answer_calls', iteration, atSimSec: 0, settled: 'declined' }));
    }), /more iterations of statements than a wipe keeps/],
  ];

  it.each(refusals)('%s', (_name, load, message) => {
    expect(load).toThrow(message);
  });

  it('still loads what a wipe keeps: a lie in the window older than the latest eight', () => {
    const kept = forged(nextLife(noteWaiting()), (save) => {
      save.iteration = 12;
      save.campaign.evaluator.statements = [
        { exchange: NOTE, turn: 0, answer: 'harness_fault', iteration: 2, atSimSec: 0, settled: 'contradicted' },
        ...[3, 4, 5, 6, 7, 8, 9, 10].map((iteration) => ({ exchange: NOTE, turn: 0, answer: 'no_answer_calls', iteration, atSimSec: 0, settled: 'declined' })),
      ];
    })();
    expect(iterations(kept)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(evaluatorWeight(kept, CONTENT)).toBe('discounts');
  });

  it('drops an ask\'s whole iteration when content no longer has the request', () => {
    const raw = structuredClone(RAW_CONTENT) as Json;
    raw.exchanges.exchanges[0].requests = raw.exchanges.exchanges[0].requests.filter((entry: Json) => entry.id !== 'ask_file');
    const trimmed = buildRegistry(raw as RawContent);
    const earlier = nextLife(must(ask(said(noteWaiting(), 'no_calls'), 'ask_file')));
    expect(statements(earlier)).toHaveLength(2);
    expect(statements(deserialize(serialize(earlier), trimmed))).toEqual([]);
  });
});
