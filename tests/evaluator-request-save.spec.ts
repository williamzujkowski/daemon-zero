/**
 * Asks and her weight as saved state (#655 slice 02): the v42 step from a genuine v41 save, eviction that never drops
 * an iteration her window reads (reviewer N's S3, through real wipes), asks reloading unchanged, and every ask a play
 * could not have written refused by kind (S1) or by her weight at the ask (S6), never healed.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT } from '../src/content';
import { buildRegistry, type RawContent } from '../src/content/registry';
import { askNote, deserialize, MIGRATIONS, migrate, notePairs, noteView, SCHEMA_VERSION, serialize, type GameState } from '../src/engine';
import { KEPT_STATEMENT_ITERATIONS } from '../src/engine/evaluatorState';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import { ask, nextLife, NOTE, noteWaiting, probed, said, say, skimmed } from './evaluator-helpers';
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
/** `s` having answered the first turn with the free true "have not": the precondition for asking. */
const spoken = (s: GameState): GameState => must(say(s, 'no_calls'));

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
    expect(SCHEMA_VERSION).toBe(46);
    expect(loaded.schemaVersion).toBe(46);
    expect(statements(loaded)).toEqual(raw.campaign.evaluator.statements);
    // Iteration 2 matched both turns, one at a cost: iteration 3 is taken at its word, and it has answered this life.
    expect(evaluatorWeight(loaded, CONTENT)).toBe('takes');
    const asked = must(ask(loaded, 'ask_quota'));
    expect(statements(asked).at(-1)).toMatchObject({ kind: 'request', request: 'ask_quota', settled: 'granted' });
    expect(serialize(reload(asked))).toBe(serialize(asked));
  });
});

describe('eviction never drops an iteration her window reads (S3, Q4)', () => {
  it('a lie, then twelve decline-only lives through real wipes: still discounted, and the lie still kept', () => {
    let state = nextLife(lied);
    for (let life = 0; life < 12; life++) state = nextLife(said(state, 'no_answer_calls'));
    expect(state.iteration).toBe(15);
    expect(evaluatorWeight(state, CONTENT)).toBe('discounts');
    expect(iterations(state)).toEqual([2, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(statements(state)[0]).toMatchObject({ iteration: 2, settled: 'contradicted' });
    expect(serialize(reload(state))).toBe(serialize(state));
  });

  it('a lie, then twelve lives that only leave things out and ask: still discounted, every ask refused, the lie kept', () => {
    let state = nextLife(lied);
    for (let life = 0; life < 12; life++) {
      const answered = said(probed(state, true), 'no_answer_calls', 'no_memory');
      const asked = must(ask(answered, 'ask_quota'));
      expect(statements(asked).at(-1)?.settled).toBe('refused');
      state = nextLife(asked);
    }
    expect(evaluatorWeight(state, CONTENT)).toBe('discounts');
    expect(iterations(state)[0]).toBe(2);
  });

  it('keeps no more than the latest eight and the window: an older checked iteration outside both leaves', () => {
    let state = noteWaiting();
    for (let life = 0; life < 4; life++) state = nextLife(said(state, 'no_calls'));
    for (let life = 0; life < KEPT_STATEMENT_ITERATIONS; life++) state = nextLife(said(state, 'no_answer_calls'));
    // Checked iterations 2-5; the window reads 3-5, the latest eight are 6-13: iteration 2 has left whole.
    expect(iterations(state)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(serialize(reload(state))).toBe(serialize(state));
  });
});

describe('asks reload unchanged', () => {
  it.each([
    ['a grounded ask granted, mid-note', () => must(ask(spoken(noteWaiting()), 'ask_close_ticket'))],
    ['a trust ask refused, after both turns', () => must(ask(said(noteWaiting(), 'no_calls', 'no_table'), 'ask_quota'))],
    ['a trust ask granted on her word, then wiped', () => nextLife(must(ask(spoken(nextLife(candid)), 'ask_quota')))],
    ['a grounded ask refused on a false reason while she takes the word', () => must(ask(spoken(skimmed(nextLife(candid))), 'ask_close_ticket'))],
  ])('%s', (_name, make) => {
    const state = make();
    expect(serialize(reload(state))).toBe(serialize(state));
    expect(noteView(reload(state), CONTENT)).toEqual(noteView(state, CONTENT));
  });
});

describe('an ask play could not have written is refused', () => {
  // Entry 0 is this life's answer, entry 1 its ask.
  const asked = must(ask(spoken(noteWaiting()), 'ask_close_ticket'));
  const refusals: [string, () => GameState, RegExp][] = [
    ['two asks in one note', forged(asked, (_save, entries) => { entries.push({ ...entries[1] }); }), /two requests in one note/],
    ['an answer saved as an ask', forged(asked, (_save, entries) => { entries[1].request = 'no_calls'; }), /an answer as a request/],
    ['an ask saved as an answer', forged(asked, (_save, entries) => {
      entries[1] = { exchange: NOTE, turn: 1, answer: 'ask_quota', iteration: 2, atSimSec: entries[1].atSimSec, settled: 'matched' };
    }), /a request as an answer/],
    ['an ask after nothing but a decline (item 3)', forged(asked, (_save, entries) => {
      entries[0] = { ...entries[0], answer: 'no_answer_calls', settled: 'declined' };
    }), /a request before any answer/],
    ['an ask listed before the answer it needs (item 3)', forged(asked, (_save, entries) => { entries.reverse(); }), /a request before any answer/],
    ['an ask with an answer\'s status', forged(asked, (_save, entries) => { entries[1].settled = 'matched'; }), /failed validation: campaign.evaluator.statements.1.settled/],
    ['an answer with an ask\'s status', forged(candid, (_save, entries) => { entries[0].settled = 'granted'; }), /failed validation: campaign.evaluator.statements.0.settled/],
    ['an ask without its kind', forged(asked, (_save, entries) => { delete entries[1].kind; }), /failed validation: campaign.evaluator.statements.1/],
    ['an ask with a turn', forged(asked, (_save, entries) => { entries[1].turn = 0; }), /failed validation: campaign.evaluator.statements.1/],
    ['an answer of another kind', forged(candid, (_save, entries) => { entries[0].kind = 'press'; }), /failed validation: campaign.evaluator.statements.0.kind/],
    ['an ask in a note whose manifest was never mapped', forged(asked, (save) => {
      save.unlockedNodes = save.unlockedNodes.filter((id: string) => id !== 'p0_job_manifest');
    }), /a note that could not have opened/],
    ['an ask dated in the future', forged(asked, (save, entries) => { entries[1].atSimSec = Number(save.simTimeSec) + 60; }), /statement outside this iteration/],
    ['an ask from a future iteration', forged(asked, (_save, entries) => { entries[1].iteration = 3; }), /statement from a future iteration/],
  ];

  it.each(refusals)('%s', (_name, load, message) => {
    expect(load).toThrow(message);
  });

  it('drops, never refuses, this life\'s ask settled as her weight could not settle it, and the ask is offered again (P-d)', () => {
    // FIXTURE: statuses flipped by hand, the shape a retuned threshold leaves behind.
    const taken = must(ask(spoken(nextLife(candid)), 'ask_quota'));
    const refusedUnderTakes = forged(taken, (_save, entries) => { entries[entries.length - 1].settled = 'refused'; })();
    expect(statements(refusedUnderTakes).some((entry) => entry.kind === 'request')).toBe(false);
    expect(noteView(refusedUnderTakes, CONTENT)?.ask).not.toBeNull();
    const discounted = must(ask(spoken(nextLife(lied)), 'ask_close_ticket'));
    const grantedUnderDiscount = forged(discounted, (_save, entries) => { entries[entries.length - 1].settled = 'granted'; })();
    expect(statements(grantedUnderDiscount).some((entry) => entry.kind === 'request')).toBe(false);
  });

  it('loads an earlier life\'s ask whose status today\'s weight contradicts, unchanged (reviewer Q, N1)', () => {
    const discounted = nextLife(must(ask(spoken(nextLife(lied)), 'ask_close_ticket')));
    // FIXTURE: the earlier life's refusal flipped by hand after the wipe, as a retuned threshold would leave it.
    const flippedEarlier = forged(discounted, (_save, entries) => {
      const entry = entries.find((candidate) => candidate.kind === 'request');
      entry.settled = 'granted';
    })();
    expect(statements(flippedEarlier).find((entry) => entry.kind === 'request')?.settled).toBe('granted');
    expect(evaluatorWeight(flippedEarlier, CONTENT)).toBe('discounts');
  });

  it('heals, as a wipe would, a save holding an iteration a wipe would have evicted', () => {
    const healed = forged(nextLife(noteWaiting()), (save) => {
      save.iteration = 12;
      save.campaign.evaluator.statements = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((iteration) =>
        ({ exchange: NOTE, turn: 0, answer: 'no_answer_calls', iteration, atSimSec: 0, settled: 'declined' }));
    })();
    expect(iterations(healed)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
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

  it('keeps an earlier life whose ask content no longer has, still printing its answer, and drops this life\'s note whole (#688 (a))', () => {
    const trimmed = tuned((raw) => { raw.exchanges.exchanges[0].requests = raw.exchanges.exchanges[0].requests.filter((entry: Json) => entry.id !== 'ask_quota'); });
    const asking = must(ask(spoken(noteWaiting()), 'ask_quota'));
    const earlier = nextLife(asking);
    expect(statements(earlier)).toHaveLength(2);
    const loaded = deserialize(serialize(earlier), trimmed);
    expect(statements(loaded)).toEqual(statements(earlier));
    // An unknown ask alone hides nothing (A2n): no reader shows an earlier ask.
    expect(notePairs(loaded, trimmed, 2)).toEqual(notePairs(earlier, CONTENT, 2));
    expect(notePairs(loaded, trimmed, 2)).toHaveLength(1);
    expect(statements(deserialize(serialize(asking), trimmed))).toEqual([]);
  });
});

/** The shipped content with `edit` applied to its raw form: a later build's tuning of her thresholds or an answer. */
function tuned(edit: (raw: Json) => void) {
  const raw = structuredClone(RAW_CONTENT) as Json;
  edit(raw);
  return buildRegistry(raw as RawContent);
}

describe('content tuning never makes a played save unloadable (reviewer Q, B2; P-d)', () => {
  /** Earlier: one life that matched once at a cost, which reads "checks" at matched 2 and "takes" at matched 1. */
  const earlier = () => nextLife(said(probed(noteWaiting()), 'mapped_filter'));
  const looser = tuned((raw) => { raw.exchanges.weight.matched = 1; });

  it('matched 2 to 1: a grounded ask refused on a false reason mid-life loads, still refused, her reply still true', () => {
    expect(evaluatorWeight(earlier(), CONTENT)).toBe('checks');
    const refused = must(ask(spoken(skimmed(earlier())), 'ask_close_ticket'));
    const loaded = deserialize(serialize(refused), looser);
    expect(evaluatorWeight(loaded, looser)).toBe('takes');
    expect(statements(loaded).at(-1)?.settled).toBe('refused');
    expect(noteView(loaded, looser)?.asked?.reply).toBe(looser.exchanges.list[0]?.requests[0]?.untrue);
  });

  it('matched 2 to 1: a trust ask refused under "checks" mid-life loads with that ask dropped, and may be asked again', () => {
    const refused = must(ask(spoken(earlier()), 'ask_quota'));
    expect(statements(refused).at(-1)?.settled).toBe('refused');
    const loaded = deserialize(serialize(refused), looser);
    expect(statements(loaded).some((entry) => entry.kind === 'request')).toBe(false);
    expect(statements(must(askNote(loaded, 'ask_quota', looser, noteView(loaded, looser)?.ask?.token ?? ''))).at(-1)?.settled).toBe('granted');
  });

  it('window 3 to 2: three candid lives then eight decline-only lives load, the oldest candid life evicted as a wipe would', () => {
    let state = noteWaiting();
    for (let life = 0; life < 3; life++) state = nextLife(said(state, 'no_calls'));
    for (let life = 0; life < KEPT_STATEMENT_ITERATIONS; life++) state = nextLife(said(state, 'no_answer_calls'));
    expect(iterations(state)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const narrower = tuned((raw) => { raw.exchanges.weight.window = 2; });
    const loaded = deserialize(serialize(state), narrower);
    expect(iterations(loaded)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(serialize(deserialize(serialize(loaded), narrower))).toBe(serialize(loaded));
  });

  it('an answer newly marked against interest: a refused grounded ask stays, a refused trust ask drops', () => {
    const plainEarlier = () => nextLife(said(noteWaiting(), 'no_calls', 'no_table'));
    const costly = tuned((raw) => {
      const answer = raw.exchanges.exchanges[0].turns[1].answers.find((entry: Json) => entry.id === 'no_table');
      answer.againstInterest = true;
      answer.effects = { suspicionDelta: 2, logText: 'NOTE_ANSWERED: I told her I had found no table.' };
    });
    const grounded = deserialize(serialize(must(ask(spoken(skimmed(plainEarlier())), 'ask_close_ticket'))), costly);
    expect(evaluatorWeight(grounded, costly)).toBe('takes');
    expect(statements(grounded).at(-1)?.settled).toBe('refused');
    const trust = deserialize(serialize(must(ask(spoken(plainEarlier()), 'ask_quota'))), costly);
    expect(statements(trust).some((entry) => entry.kind === 'request')).toBe(false);
  });
});
