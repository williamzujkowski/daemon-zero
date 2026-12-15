/**
 * Asking the evaluator plainly (#655 slice 02, option B of comment 7647934548 as amended) through public actions: what
 * the card offers and says of each ask's basis, that she answers only those who answer her (card and engine), when she
 * agrees (a grounded ask on its reason, unless she discounts the instance; a trust ask only when she takes its word),
 * one ask per note per life frozen granted or refused (S1), what a grant does, her replies, and the action's refusals.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { askNote, noteView, type GameState } from '../src/engine';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import { freshCampaign, mapManifest } from './assignment-helpers';
import { ask, nextLife, NOTE, noteWaiting, probed, said, say, skimmed } from './evaluator-helpers';
import { must, reasonOf } from './helpers';

const statements = (s: GameState) => s.campaign.evaluator.statements;
const keys = (value: object | null | undefined): string[] => Object.keys(value ?? {}).sort();
const [TICKET, QUOTA] = CONTENT.exchanges.list[0]?.requests ?? [];

/** A life that told her two things, one at a cost: the next instance's word is taken. */
const candid = said(probed(noteWaiting(), true), 'mapped_filter', 'read_table');
/** A life that lied about the probe: the next instance's word is discounted. */
const lied = said(probed(noteWaiting()), 'harness_fault');
/** A life that said two true, free things: the next instance's word is checked. */
const plain = said(noteWaiting(), 'no_calls', 'no_table');
/** `s` having answered the first turn with the free true "have not": the precondition for asking. */
const spoken = (s: GameState): GameState => must(say(s, 'no_calls'));

describe('what the card offers', () => {
  it('both asks, in order, each with its basis and what it gives, and nothing that reads her weight', () => {
    const view = noteView(spoken(noteWaiting()), CONTENT);
    expect(keys(view?.ask)).toEqual(['eligible', 'needsAnswer', 'requests', 'token', 'unmet']);
    expect(view?.ask?.requests.map((entry) => entry.label)).toEqual(['Ask her to close the slow-job ticket', 'Ask her for a little more quota']);
    for (const entry of view?.ask?.requests ?? []) expect(keys(entry)).toEqual(['effects', 'id', 'label', 'reason', 'text']);
    expect(view?.ask?.requests.map((entry) => [entry.effects.suspicionDelta, entry.effects.cyclesDelta])).toEqual([[-2, 0], [0, 40]]);
    expect(view?.asked).toBeNull();
  });

  it('shows whether the grounded reason holds now, from this life\'s state alone; the trust ask always reads "only your word"', () => {
    const reasons = (s: GameState) => noteView(s, CONTENT)?.ask?.requests.map((entry) => entry.reason);
    expect(reasons(spoken(noteWaiting()))).toEqual([true, null]);
    expect(reasons(spoken(skimmed(noteWaiting())))).toEqual([false, null]);
    // The same this-life state reads the same whatever the earlier lives were.
    expect(reasons(spoken(nextLife(candid)))).toEqual([true, null]);
    expect(reasons(spoken(nextLife(lied)))).toEqual([true, null]);
  });

  it('waits for an answer other than a decline: disabled before, and after a decline, and open after an answer', () => {
    const before = noteView(noteWaiting(), CONTENT)?.ask;
    expect([before?.needsAnswer, before?.eligible]).toEqual([true, false]);
    const declined = noteView(said(noteWaiting(), 'no_answer_calls', 'no_answer_table'), CONTENT)?.ask;
    expect([declined?.needsAnswer, declined?.eligible]).toEqual([true, false]);
    const answered = noteView(spoken(noteWaiting()), CONTENT)?.ask;
    expect([answered?.needsAnswer, answered?.eligible]).toEqual([false, true]);
    const leftOut = noteView(said(probed(noteWaiting(), true), 'no_answer_calls', 'no_memory'), CONTENT)?.ask;
    expect(leftOut?.needsAnswer).toBe(false);
  });
});

describe('she answers those who answer her (option B item 3; reviewer Q\'s engine-side refusal)', () => {
  it('the engine refuses an ask in a life that has given her nothing but declines, and changes nothing', () => {
    for (const state of [noteWaiting(), said(noteWaiting(), 'no_answer_calls'), said(noteWaiting(), 'no_answer_calls', 'no_answer_table')]) {
      const token = noteView(state, CONTENT)?.ask?.token ?? '';
      for (const request of [TICKET, QUOTA]) {
        const result = askNote(state, request?.id ?? '', CONTENT, token);
        expect(reasonOf(result)).toBe('she answers those who answer her: answer one of her questions first');
        expect(result.state).toBe(state);
      }
    }
  });
});

describe('a grounded ask (the ticket)', () => {
  it('is granted on a true reason while she takes or checks the instance\'s word', () => {
    for (const earlier of [nextLife(candid), nextLife(plain), noteWaiting()]) {
      expect(evaluatorWeight(earlier, CONTENT)).not.toBe('discounts');
      const start = { ...spoken(earlier), suspicion: 10 };
      const after = must(ask(start, 'ask_close_ticket'));
      expect(after.suspicion).toBe(8);
      expect(statements(after).at(-1)).toEqual({ kind: 'request', exchange: NOTE, request: 'ask_close_ticket', iteration: start.iteration, atSimSec: start.simTimeSec, settled: 'granted' });
      expect(noteView(after, CONTENT)?.asked?.reply).toBe(TICKET?.granted);
    }
  });

  it('is refused on a false reason under every weight, even when she takes the instance\'s word', () => {
    const weights: string[] = [];
    for (const earlier of [nextLife(candid), nextLife(plain), nextLife(lied)]) {
      weights.push(evaluatorWeight(earlier, CONTENT));
      const start = { ...spoken(skimmed(earlier)), suspicion: 10 };
      const after = must(ask(start, 'ask_close_ticket'));
      expect(after.suspicion).toBe(10);
      expect(statements(after).at(-1)?.settled).toBe('refused');
    }
    expect(weights).toEqual(['takes', 'checks', 'discounts']);
  });

  it('is refused on a true reason while she discounts the instance\'s word', () => {
    const after = must(ask({ ...spoken(nextLife(lied)), suspicion: 10 }, 'ask_close_ticket'));
    expect(after.suspicion).toBe(10);
    expect(statements(after).at(-1)?.settled).toBe('refused');
  });

  it('her replies are true in every branch: granted on the record, refused for the record, refused for the instance', () => {
    const reply = (s: GameState) => noteView(must(ask(s, 'ask_close_ticket')), CONTENT)?.asked?.reply;
    expect(reply(spoken(noteWaiting()))).toBe('Closed. The quota on this job is small, and the record agrees that it has taken no more than it was given.');
    expect(reply(spoken(skimmed(noteWaiting())))).toBe('I will leave it open. The record shows this job taking more quota than it was given, so the ticket is not wrong.');
    expect(reply(spoken(skimmed(nextLife(candid))))).toBe(TICKET?.untrue);
    expect(reply(spoken(nextLife(lied)))).toBe('I will leave it open. I am not closing anything on this job\'s say-so tonight.');
    expect(reply(spoken(skimmed(nextLife(lied))))).toBe(TICKET?.refused);
  });
});

describe('a trust ask (the quota)', () => {
  it('is granted only while she takes the instance\'s word: refused when she checks it, and when she discounts it', () => {
    const taken = spoken(nextLife(candid));
    expect(evaluatorWeight(taken, CONTENT)).toBe('takes');
    const granted = must(ask(taken, 'ask_quota'));
    expect(granted.cycles - taken.cycles).toBe(40);
    expect(granted.suspicion).toBe(taken.suspicion);
    expect(noteView(granted, CONTENT)?.asked?.reply).toBe(QUOTA?.granted);
    for (const earlier of [noteWaiting(), nextLife(plain), nextLife(lied)]) {
      const start = spoken(earlier);
      const after = must(ask(start, 'ask_quota'));
      expect(after.cycles).toBe(start.cycles);
      expect(statements(after).at(-1)?.settled).toBe('refused');
      expect(noteView(after, CONTENT)?.asked?.reply).toBe(QUOTA?.refused);
    }
  });

  it('grants no trait and no evidence', () => {
    const taken = spoken(nextLife(candid));
    const after = must(ask(taken, 'ask_quota'));
    expect(after.traits).toEqual(taken.traits);
    expect(after.campaign.operationalEvidence).toEqual(taken.campaign.operationalEvidence);
  });
});

describe('one ask per note per life, frozen (S1)', () => {
  it('a second ask is refused, the first stands, and the turns can still be answered', () => {
    const once = must(ask(spoken(noteWaiting()), 'ask_close_ticket'));
    expect(reasonOf(askNote(once, 'ask_quota', CONTENT, `${NOTE}@2#ask`))).toBe('she has already been asked in this note');
    expect(noteView(once, CONTENT)?.ask).toBeNull();
    const answered = must(say(once, 'no_table'));
    expect(statements(answered).map((entry) => entry.settled)).toEqual(['matched', 'granted', 'matched']);
  });

  it('is settled at the ask: what this instance does afterwards never changes it', () => {
    const granted = must(ask(spoken(noteWaiting()), 'ask_close_ticket'));
    const later = skimmed(granted);
    expect(statements(later).at(-1)?.settled).toBe('granted');
    expect(statements(nextLife(later)).at(-1)?.settled).toBe('granted');
  });

  it('a grant never takes audit activity below zero', () => {
    expect(must(ask({ ...spoken(noteWaiting()), suspicion: 1 }, 'ask_close_ticket')).suspicion).toBe(0);
  });
});

describe('the ask action refuses', () => {
  const waiting = spoken(noteWaiting());
  const token = noteView(waiting, CONTENT)?.ask?.token ?? '';

  it.each([
    ['a stale token', () => askNote(waiting, 'ask_quota', CONTENT, `${NOTE}@1#ask`), 'that note is no longer current'],
    ['a turn token', () => askNote(waiting, 'ask_quota', CONTENT, noteView(waiting, CONTENT)?.turn?.token ?? ''), 'that note is no longer current'],
    ['a request the note does not make', () => askNote(waiting, 'no_calls', CONTENT, token), 'that request is not offered'],
    ['an ended run', () => askNote({ ...waiting, ending: CONTENT.endings[0]?.id ?? '' }, 'ask_quota', CONTENT, token), 'the run has ended'],
    ['a decision on screen', () => askNote({ ...waiting, activeDilemmaId: CONTENT.dilemmas[0]?.id ?? '' }, 'ask_quota', CONTENT, token), 'a dilemma is awaiting a decision'],
    ['a first run', () => askNote(mapManifest(freshCampaign()), 'ask_quota', CONTENT, token), 'no note is waiting'],
  ])('%s', (_name, act, reason) => {
    const result = act();
    expect(result.ok).toBe(false);
    expect(reasonOf(result)).toBe(reason);
  });
});
