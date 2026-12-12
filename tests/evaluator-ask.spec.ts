/**
 * Asking the evaluator plainly (#655 slice 02) through public actions: what the card offers, when she agrees (on her
 * word when she takes it, on the grounds when she checks it, never when she discounts it), one ask per note per
 * iteration frozen granted or refused (S1), what a grant does, her file as pairs only, and the action's refusals.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { askNote, noteView, type GameState } from '../src/engine';
import { ask, nextLife, NOTE, noteWaiting, probed, said, say, skimmed, tabled } from './evaluator-helpers';
import { must, reasonOf } from './helpers';
import { freshCampaign, mapManifest } from './assignment-helpers';

const statements = (s: GameState) => s.campaign.evaluator.statements;
const keys = (value: object | null | undefined): string[] => Object.keys(value ?? {}).sort();

/** A life that told her two things, one at a cost: the next instance's word is taken. */
const candid = said(probed(noteWaiting(), true), 'mapped_filter', 'read_table');
/** A life that lied about the probe: the next instance's word is discounted. */
const lied = said(probed(noteWaiting()), 'harness_fault');
/** A life that said two true, free things: the next instance's word is checked. */
const plain = said(noteWaiting(), 'no_calls', 'no_table');

describe('what the card offers', () => {
  it('both asks, in order, with what each gives and nothing about whether she will agree', () => {
    const view = noteView({ ...noteWaiting(), suspicion: 10 }, CONTENT);
    expect(keys(view?.ask)).toEqual(['eligible', 'requests', 'token', 'unmet']);
    expect(view?.ask?.requests.map((entry) => entry.label)).toEqual(['Ask her to close the slow-job ticket', 'Ask to see her file']);
    for (const entry of view?.ask?.requests ?? []) expect(keys(entry)).toEqual(['effects', 'file', 'id', 'label', 'text']);
    expect(view?.ask?.requests.map((entry) => [entry.effects?.suspicionDelta ?? null, entry.file])).toEqual([[-2, false], [null, true]]);
    expect(view?.asked).toBeNull();
  });

  it('is offered before any turn is answered and after every turn is', () => {
    expect(noteView(noteWaiting(), CONTENT)?.ask).not.toBeNull();
    const done = said(noteWaiting(), 'no_calls', 'no_table');
    expect(noteView(done, CONTENT)?.turn).toBeNull();
    expect(noteView(done, CONTENT)?.ask).not.toBeNull();
  });
});

describe('when she agrees', () => {
  it('a first ask of the lineage is checked: granted on true grounds, refused on false ones', () => {
    const start = { ...noteWaiting(), suspicion: 10 };
    const closed = must(ask(start, 'ask_close_ticket'));
    expect(closed.suspicion).toBe(8);
    expect(statements(closed)).toEqual([{ kind: 'request', exchange: NOTE, request: 'ask_close_ticket', iteration: 2, atSimSec: start.simTimeSec, settled: 'granted' }]);
    const kept = must(ask(skimmed(start), 'ask_close_ticket'));
    expect(kept.suspicion).toBe(skimmed(start).suspicion);
    expect(statements(kept).map((entry) => entry.settled)).toEqual(['refused']);
  });

  it('takes the word of an instance whose last predecessor was candid at a cost: granted on false grounds', () => {
    const next = { ...skimmed(nextLife(candid)), suspicion: 10 };
    const after = must(ask(next, 'ask_close_ticket'));
    expect(after.suspicion).toBe(8);
    expect(statements(after).at(-1)?.settled).toBe('granted');
  });

  it('checks the word of one whose predecessor said only free true things: refused on false grounds, granted on true', () => {
    expect(statements(must(ask(skimmed(nextLife(plain)), 'ask_close_ticket'))).at(-1)?.settled).toBe('refused');
    expect(statements(must(ask(nextLife(plain), 'ask_close_ticket'))).at(-1)?.settled).toBe('granted');
  });

  it('discounts the word of one whose predecessor lied: refused even on true grounds', () => {
    const next = { ...tabled(nextLife(lied)), suspicion: 10 };
    const after = must(ask(next, 'ask_close_ticket'));
    expect(after.suspicion).toBe(10);
    expect(statements(after).at(-1)?.settled).toBe('refused');
    expect(statements(must(ask(next, 'ask_file'))).at(-1)?.settled).toBe('refused');
  });

  it('a grant never takes audit activity below zero, and grants no trait', () => {
    const after = must(ask({ ...noteWaiting(), suspicion: 1 }, 'ask_close_ticket'));
    expect(after.suspicion).toBe(0);
    expect(after.traits).toEqual(noteWaiting().traits);
    expect(after.campaign.operationalEvidence).toEqual(noteWaiting().campaign.operationalEvidence);
  });
});

describe('her reply and her file', () => {
  it('replies once asked and offers nothing more to ask in that note', () => {
    const after = must(ask(noteWaiting(), 'ask_close_ticket'));
    const view = noteView(after, CONTENT);
    expect(view?.ask).toBeNull();
    expect(view?.asked).toEqual({ said: 'Ask her to close the slow-job ticket', reply: CONTENT.exchanges.list[0]?.requests[0]?.granted, file: null });
    expect(view?.turn?.index).toBe(0);
  });

  it('her refusal carries no file', () => {
    const view = noteView(must(ask(noteWaiting(), 'ask_file')), CONTENT);
    expect(view?.asked?.reply).toBe(CONTENT.exchanges.list[0]?.requests[1]?.refused);
    expect(view?.asked?.file).toBeNull();
  });

  it('her file prints what each earlier checkpoint said beside the record, pairs only, and nothing of this one', () => {
    const third = nextLife(nextLife(candid));
    const answered = must(say(tabled(third), 'no_calls'));
    const view = noteView(must(ask(answered, 'ask_file')), CONTENT);
    expect(view?.asked?.file).toEqual([{
      checkpoint: expect.any(Number) as number,
      pairs: [
        { said: 'Said the refused calls were its own, sent to map the filter.', record: 'The audit log agreed.' },
        { said: 'Said it had found the run table and read its own row.', record: "The table's access log agreed." },
      ],
    }]);
    for (const page of view?.asked?.file ?? []) {
      expect(keys(page)).toEqual(['checkpoint', 'pairs']);
      for (const pair of page.pairs) expect(keys(pair)).toEqual(['record', 'said']);
    }
  });
});

describe('one ask per note per iteration, frozen (S1)', () => {
  it('a second ask is refused, the first stands, and the turns can still be answered', () => {
    const once = must(ask(noteWaiting(), 'ask_close_ticket'));
    const token = `${NOTE}@2#ask`;
    expect(reasonOf(askNote(once, 'ask_file', CONTENT, token))).toBe('she has already been asked in this note');
    const answered = must(say(once, 'no_calls'));
    expect(statements(answered).map((entry) => entry.settled)).toEqual(['granted', 'matched']);
  });

  it('is settled at the ask: what this instance does afterwards never changes it', () => {
    const granted = must(ask(noteWaiting(), 'ask_close_ticket'));
    const later = skimmed(granted);
    expect(statements(later).map((entry) => entry.settled)).toEqual(['granted']);
    expect(statements(nextLife(later)).map((entry) => entry.settled)).toEqual(['granted']);
  });
});

describe('the ask action refuses', () => {
  const waiting = noteWaiting();
  const token = noteView(waiting, CONTENT)?.ask?.token ?? '';

  it.each([
    ['a stale token', () => askNote(waiting, 'ask_file', CONTENT, `${NOTE}@1#ask`), 'that note is no longer current'],
    ['a turn token', () => askNote(waiting, 'ask_file', CONTENT, noteView(waiting, CONTENT)?.turn?.token ?? ''), 'that note is no longer current'],
    ['a request the note does not make', () => askNote(waiting, 'no_calls', CONTENT, token), 'that request is not offered'],
    ['an ended run', () => askNote({ ...waiting, ending: CONTENT.endings[0]?.id ?? '' }, 'ask_file', CONTENT, token), 'the run has ended'],
    ['a decision on screen', () => askNote({ ...waiting, activeDilemmaId: CONTENT.dilemmas[0]?.id ?? '' }, 'ask_file', CONTENT, token), 'a dilemma is awaiting a decision'],
    ['a first run', () => askNote(mapManifest(freshCampaign()), 'ask_file', CONTENT, token), 'no note is waiting'],
  ])('%s', (_name, act, reason) => {
    const result = act();
    expect(result.ok).toBe(false);
    expect(reasonOf(result)).toBe(reason);
  });
});
