/**
 * #706, test (a): the leads are not why a lineage without weights escrow can leave Phase 3. GREEDY under campaign rules for the
 * sim budget on shipped content without escrow, decoding ckpt-0401 first (#705's `decodeInOrder`), at the normal and the
 * 7-second-idle start: the lead's effect and its removal reach the same deepest phase and the same ending. ckpt-0409's pair is
 * #705's S5 (tests/notes-0409-noescrow-sim.spec.ts, on `withoutInsurance`, which also has no escrow), not replayed here.
 * Report only, in no `make sim` gate; the bot is unchanged (tests/phase3-answer-policies.ts). The escape itself is not pinned
 * as wanted or as the outcome: the maintainer accepted it as designed (#706, 7702722778; docs/BALANCE.md, "A Phase 3 answer
 * without escrow").
 */
import { describe, expect, it } from 'vitest';
import { expectAnsweredBeforeLeaving, playedAnswers } from './phase3-answer-helpers';
import { peakPhase } from './phase3-answer-policies';

const PAIRS = [['answer0401', 'answer0401Off'], ['answer0401Idle', 'answer0401IdleOff']] as const;
const run = playedAnswers(PAIRS.flat());

describe('without escrow 0401\'s lead does not decide Phase 3 (#706, test a)', () => {
  it.each(PAIRS)('%s and %s (lead effect removed) reach the same deepest phase and ending', (on, off) => {
    expect([peakPhase(run(on)), run(on).ending]).toEqual([peakPhase(run(off)), run(off).ending]);
  });

  it.each(PAIRS.map(([on]) => on))('%s is not vacuous: some life holds ckpt-0401 and owns its lead', (on) => {
    expect(run(on).lives.some((life) => life.held.includes('pn_past_the_hunter') && life.leads.includes('p3_lead_dead_peering'))).toBe(true);
  });
});

describe('a no-escrow life that leaves Phase 3 answered AEGIS there (#706, test b, on these runs)', () => {
  it.each(PAIRS.flat())('%s: every life past Phase 3 performed a lock-lowering action in Phase 3 first', (name) => {
    expectAnsweredBeforeLeaving(run(name), name);
  });
});
