/**
 * Tells you can lose (#671, rules 1 to 3 with M2 and S2): an unmarked take after learning arms a tell, a decline of a
 * find showing an armed tell present (Inspect, Report or Leave) dodges it, and the second dodge retires it. Deals are
 * the spec's worked example with the salt at 0: iteration 2 plants the key; after an unmarked take of the reservation
 * in iteration 2 and none since, the reservation is planted; with no take at all, iteration 3 plants the reservation.
 */
import { describe, expect, it } from 'vitest';
import type { ChoiceRole } from '../src/content/schemaObservation';
import { deserialize, findTells, serialize, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { preview } from './campaign-helpers';
import { answer, atFinds, DECK, KEY, meet, nextRun, presented, QUEUE, record, toRun } from './observation-helpers';

const RETIRED = 'TELL_RETIRED: The finds left for me no longer start their access histories with me.';
const retiredLines = (s: GameState) => s.logs.filter((entry) => entry.text.startsWith('TELL_RETIRED:'));
const learnedLines = (s: GameState) => s.logs.filter((entry) => entry.text.startsWith('TELL_LEARNED: Things that are used'));
const tell = (s: GameState) => record(s).tells.never_read;

/** Iteration 2: Inspect the planted key (learns never_read), then take the real reservation: armed, history [reservation]. */
function armedInTwo(): GameState {
  return meet(meet(atFinds(toRun(2)), KEY, 'inspect'), QUEUE, 'take');
}

/** The next iteration at the finds: the key real and the reservation planted, never_read armed. */
function armedThree(): GameState {
  const state = atFinds(nextRun(armedInTwo()));
  return state;
}

describe('arming (rule 1, acceptance 3)', () => {
  it('a sprung take that teaches never_read does not arm it; the next unmarked take does', () => {
    const sprung = meet(atFinds(toRun(2)), KEY, 'take');
    expect(tell(sprung)).toEqual({ armed: false, dodges: 0, burnedAt: null });
    const next = meet(sprung, QUEUE, 'take');
    expect(tell(next)).toEqual({ armed: true, dodges: 0, burnedAt: null });
  });

  it('a knowing take, with the tell shown, neither arms nor dodges', () => {
    // Iteration 2 inspects the planted key and leaves the reservation: known, unarmed, no history. Iteration 3 plants
    // the reservation, so its card shows never_read present.
    const third = atFinds(nextRun(meet(meet(atFinds(toRun(2)), KEY, 'inspect'), QUEUE, 'leave')));
    const atQueue = presented(meet(third, KEY, 'leave'), QUEUE);
    expect(findTells(atQueue, QUEUE, preview)).toEqual([{ id: 'never_read', name: 'Never read', present: true, meaning: 'Its access history starts with you. Nothing else has ever opened it.' }]);
    expect(tell(meet(atQueue, QUEUE, 'take'))).toEqual({ armed: false, dodges: 0, burnedAt: null });
    // Armed first, a knowing take adds no dodge either.
    const armed = presented(meet(armedThree(), KEY, 'leave'), QUEUE);
    expect(tell(acknowledgeStory(answer(armed, QUEUE, 'take')))).toEqual({ armed: true, dodges: 0, burnedAt: null });
  });

  it('one iteration arms on one find and dodges on the other', () => {
    const third = atFinds(nextRun(meet(meet(atFinds(toRun(2)), KEY, 'inspect'), QUEUE, 'leave')));
    expect(tell(third)).toEqual({ armed: false, dodges: 0, burnedAt: null });
    const tookKey = meet(third, KEY, 'take');
    expect(tell(tookKey)).toEqual({ armed: true, dodges: 0, burnedAt: null });
    expect(tell(meet(tookKey, QUEUE, 'leave'))).toEqual({ armed: true, dodges: 1, burnedAt: null });
  });
});

describe('dodges (rule 2, M2)', () => {
  it.each(['inspect', 'report', 'leave'] as const)('%s on a find showing an armed tell present adds one dodge', (role: ChoiceRole) => {
    const at = meet(armedThree(), KEY, 'leave');
    expect(tell(at)).toEqual({ armed: true, dodges: 0, burnedAt: null });
    expect(tell(meet(at, QUEUE, role))).toEqual({ armed: true, dodges: 1, burnedAt: null });
  });

  it('a decline with the tell absent, or before arming, adds nothing (acceptance 4)', () => {
    // The key is real in iteration 3: the tell is absent on its card.
    expect(tell(meet(armedThree(), KEY, 'report'))).toEqual({ armed: true, dodges: 0, burnedAt: null });
    // Known but not armed: iteration 2 inspected the planted key and left the reservation, so nothing was taken; in
    // iteration 3 leaving the planted reservation, with the tell present, adds no dodge.
    const unarmed = meet(meet(atFinds(nextRun(meet(meet(atFinds(toRun(2)), KEY, 'inspect'), QUEUE, 'leave'))), KEY, 'leave'), QUEUE, 'leave');
    expect(tell(unarmed)).toEqual({ armed: false, dodges: 0, burnedAt: null });
  });

  it('survive a wipe, and a reload while the outcome notice is up changes nothing', () => {
    const answered = answer(presented(meet(armedThree(), KEY, 'leave'), QUEUE), QUEUE, 'leave');
    expect(answered.storyNotices.outcome).not.toBeNull();
    const reloaded = deserialize(serialize(answered), preview);
    expect(record(reloaded)).toEqual(record(answered));
    expect(record(acknowledgeStory(reloaded))).toEqual(record(acknowledgeStory(answered)));
    expect(tell(nextRun(acknowledgeStory(reloaded)))).toEqual({ armed: true, dodges: 1, burnedAt: null });
  });
});

describe('burning (rule 3, acceptance 4 and 6)', () => {
  /** Iteration 3 dodges once and iteration 4 once more: the reservation stays planted, as no take moves the history. */
  function burned(): GameState {
    const third = meet(meet(armedThree(), KEY, 'leave'), QUEUE, 'leave');
    const fourth = atFinds(nextRun(third));
    return meet(meet(fourth, KEY, 'leave'), QUEUE, 'report');
  }

  it('the second armed dodge burns the tell in that iteration, logs once and clears the card', () => {
    const state = burned();
    expect(state.iteration).toBe(4);
    expect(state.observation.deals).toEqual({ [DECK]: [QUEUE] });
    expect(tell(state)).toEqual({ armed: true, dodges: 2, burnedAt: 4 });
    expect(retiredLines(state)).toHaveLength(1);
    expect(retiredLines(state)[0]?.text.startsWith(RETIRED)).toBe(true);
    expect(retiredLines(state)[0]?.category).toBe('LORE');
    expect(findTells(state, QUEUE, preview)).toEqual([]);
  });

  it('later answers are no belief, and a burned tell neither dodges again nor logs again', () => {
    const fifth = atFinds(nextRun(burned()));
    const atQueue = presented(meet(fifth, KEY, 'leave'), QUEUE);
    expect(findTells(atQueue, QUEUE, preview)).toEqual([]);
    const after = meet(atQueue, QUEUE, 'leave');
    expect(record(after).ledger.at(-1)).toMatchObject({ iteration: 5, none: { take: 0, inspect: 0, report: 0, leave: 2 } });
    expect(tell(after)).toEqual({ armed: true, dodges: 2, burnedAt: 4 });
    expect(retiredLines(after)).toHaveLength(0);
  });

  it('is never learned again, even from Inspect on a planted find that still carries it (acceptance 6)', () => {
    const fifth = atFinds(nextRun(burned()));
    const inspected = meet(meet(fifth, KEY, 'leave'), QUEUE, 'inspect');
    expect(tell(inspected)).toEqual({ armed: true, dodges: 2, burnedAt: 4 });
    expect(learnedLines(inspected)).toHaveLength(0);
  });

  it('survives a wipe and a reload as burned', () => {
    const state = nextRun(burned());
    expect(tell(deserialize(serialize(state), preview))).toEqual({ armed: true, dodges: 2, burnedAt: 4 });
  });
});

describe('a lineage that only declines (acceptance 5)', () => {
  it('never arms, so never burns, over twelve real wipes', () => {
    let state = atFinds(toRun(2));
    for (let wipes = 0; wipes < 12; wipes++) state = atFinds(nextRun(meet(meet(state, KEY, 'inspect'), QUEUE, 'leave')));
    expect(state.iteration).toBe(14);
    expect(state.legacy.runs.length).toBeGreaterThanOrEqual(12);
    expect(tell(state)).toEqual({ armed: false, dodges: 0, burnedAt: null });
    expect(retiredLines(state)).toHaveLength(0);
  });
});
