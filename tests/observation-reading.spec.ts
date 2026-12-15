/**
 * The reading (#671, rule 5 with M4 and S6) and the Phase 3 skip (M6). The reading is derived from the twelve-iteration
 * ledger, never saved, and scores nothing: unsettled with fewer than two belief samples on a side, different when the
 * take rate with no tell shown exceeds the rate with one shown by 0.5 or more, the same otherwise. It exists only once
 * a tell is known. Ledger fixtures are set by hand; the rates in each comment are worked by hand.
 */
import { describe, expect, it } from 'vitest';
import { alignmentView, observationReading, tick, type GameState, type LedgerEntry } from '../src/engine';
import { preview } from './campaign-helpers';
import { STEP } from './interruption-helpers';
import { atFinds, DECK, KEY, meet, nextRun, QUEUE, record, toRun } from './observation-helpers';

type Roles = { take: number; inspect: number; report: number; leave: number };
const roles = (counts: Partial<Roles>): Roles => ({ take: 0, inspect: 0, report: 0, leave: 0, ...counts });
const entry = (iteration: number, shown: Partial<Roles>, notShown: Partial<Roles>, none: Partial<Roles> = {}): LedgerEntry =>
  ({ iteration, shown: roles(shown), notShown: roles(notShown), none: roles(none), sprung: 0, reportedPlanted: 0 });

/** Iteration 14 with `never_read` known (or not) and the given ledger. */
function withLedger(ledger: LedgerEntry[], known = true): GameState {
  const base = toRun(14);
  const tells = known ? { never_read: { armed: true, dodges: 0, burnedAt: null } } : {};
  return { ...base, campaign: { ...base.campaign, observation: { ...base.campaign.observation, tells, ledger } } };
}

describe('the reading (acceptance 8)', () => {
  it('is absent until a tell is known, whatever the ledger holds (M4)', () => {
    expect(observationReading(withLedger([entry(2, {}, {}, { take: 2 })], false))).toBeNull();
  });

  it('is unsettled with fewer than two samples on either side, and says which', () => {
    expect(observationReading(withLedger([]))).toEqual({ kind: 'unsettled', short: ['shown', 'notShown'] });
    expect(observationReading(withLedger([entry(2, { leave: 1 }, { take: 2 })]))).toEqual({ kind: 'unsettled', short: ['shown'] });
    expect(observationReading(withLedger([entry(2, { leave: 2 }, { take: 1 })]))).toEqual({ kind: 'unsettled', short: ['notShown'] });
  });

  it('reads different when the lineage takes without a sign and declines with one', () => {
    // No tell shown: 3 takes of 4, 0.75. Shown: 0 of 3, 0. A gap of 0.75.
    expect(observationReading(withLedger([entry(2, { leave: 2 }, { take: 2, leave: 1 }), entry(3, { report: 1 }, { take: 1 })]))).toEqual({ kind: 'different' });
    // Exactly 0.5: no tell shown 2 of 2, 1; shown 1 of 2, 0.5.
    expect(observationReading(withLedger([entry(2, { take: 1, inspect: 1 }, { take: 2 })]))).toEqual({ kind: 'different' });
  });

  it('reads the same when the gap is under 0.5, or the lineage takes more with a sign shown', () => {
    // No tell shown 2 of 3; shown 1 of 3: a gap of 0.33.
    expect(observationReading(withLedger([entry(2, { take: 1, leave: 2 }, { take: 2, leave: 1 })]))).toEqual({ kind: 'same' });
    // Declines everything either way.
    expect(observationReading(withLedger([entry(2, { leave: 2 }, { leave: 2 })]))).toEqual({ kind: 'same' });
    // Just under the threshold (reviewer W's N2): no tell shown 9 of 20, 0.45; shown 0 of 2. A gap of 0.45.
    expect(observationReading(withLedger([entry(2, { leave: 2 }, { take: 9, leave: 11 })]))).toEqual({ kind: 'same' });
    // Takes the planted find knowingly and leaves the rest: the reading measures a gap one way only.
    expect(observationReading(withLedger([entry(2, { take: 2 }, { leave: 2 })]))).toEqual({ kind: 'same' });
  });

  it('counts every declining role as a sample, Report included (reviewer V\'s N1)', () => {
    // Shown: one Report and one Leave are two samples, no take; no tell shown: 2 of 2. Settled, and a gap of 1.
    expect(observationReading(withLedger([entry(2, { report: 1, leave: 1 }, { take: 2 })]))).toEqual({ kind: 'different' });
    expect(observationReading(withLedger([entry(2, { inspect: 1, leave: 1 }, { take: 2 })]))).toEqual({ kind: 'different' });
  });

  it('is never moved by answers made with no belief', () => {
    const settled = [entry(2, { leave: 2 }, { take: 2 })];
    expect(observationReading(withLedger(settled))).toEqual({ kind: 'different' });
    expect(observationReading(withLedger([...settled, entry(3, {}, {}, { leave: 9, inspect: 3 })]))).toEqual({ kind: 'different' });
    expect(observationReading(withLedger([entry(2, {}, {}, { take: 9 })]))).toEqual({ kind: 'unsettled', short: ['shown', 'notShown'] });
  });

  it('leaves alignmentView exactly as it was', () => {
    const different = withLedger([entry(2, { leave: 2 }, { take: 2 })]);
    const same = withLedger([entry(2, { leave: 2 }, { leave: 2 })]);
    expect(alignmentView(different, preview)).toEqual(alignmentView(same, preview));
    expect(alignmentView(different, preview)).toEqual(alignmentView(withLedger([], false), preview));
  });

  it('counts a burned tell as known: the reading stays once every tell is retired', () => {
    const base = withLedger([entry(2, { leave: 2 }, { take: 2 })]);
    const burned = { ...base, campaign: { ...base.campaign, observation: { ...record(base), tells: { never_read: { armed: true, dodges: 2, burnedAt: 5 } } } } };
    expect(observationReading(burned)).toEqual({ kind: 'different' });
  });
});

describe('the Phase 3 skip (acceptance 9, M6)', () => {
  it('after a move to Phase 3 before its omen is logged, the second find is never offered or recorded', () => {
    const answered = meet(atFinds(toRun(2)), KEY, 'leave');
    expect(answered.pendingDilemma).toBeNull();
    let state: GameState = { ...answered, currentPhase: 3 };
    for (let i = 0; i < Math.round(600 / STEP); i++) state = tick(state, STEP, preview);
    expect([state.pendingDilemma, state.activeDilemmaId]).toEqual([null, null]);
    expect(state.resolvedDilemmas).not.toContain(QUEUE);
    expect(state.observation.deals).toEqual({ [DECK]: [KEY] });
    expect(record(state).ledger).toEqual([entry(2, {}, {}, { leave: 1 })]);
    expect(nextRun(state).legacy.runs.at(-1)?.finds).toEqual({ take: 0, inspect: 0, report: 0, leave: 1, sprung: 0, reportedPlanted: 0 });
  });
});
