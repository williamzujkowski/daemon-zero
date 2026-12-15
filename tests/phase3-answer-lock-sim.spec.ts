/**
 * #706, tests (b) and (c). (b): GREEDY without weights escrow leaves Phase 3 only in a life that answered AEGIS there with a
 * lock-lowering action; the 0401 trajectory (holding ckpt-0401, normal start) leaves with act_epi_intel, and with that action's
 * lock effect removed in a test copy it stays in Phase 3. Since #654 revision 4 test b is traced on 0401, which leaves at both
 * deal parities; the no-note trajectory first traced (normal start; investigation 7697983832) leaves only at even parity, and
 * the clock salt deals it odd. (c): on shipped content, where escrow is bought, GREEDY without notes at the 7-second-idle start
 * stays below Phase 4. The other rows of (c) are pinned elsewhere: no notes at
 * the normal start and 0401 at both starts in tests/notes-decoder-sim.spec.ts, 0409 at both starts in #705's S2
 * (tests/notes-0409-sim.spec.ts). Report only; the bot is unchanged.
 */
import { describe, expect, it } from 'vitest';
import { expectAnsweredBeforeLeaving, playedAnswers } from './phase3-answer-helpers';
import { leftPhase3, peakPhase } from './phase3-answer-policies';

// answerNoNote is gone (#654 revision 4, MM2 N2): at the clock salt it is odd and behaves as answerNoNoteIdle, so the invariant
// would be vacuous on it; answer0401, which leaves, takes its place.
const NO_ESCROW = ['answer0401', 'answerNoNoteIdle', 'answer0401IntelOff'] as const;
const SHIPPED = ['answerShippedIdle'] as const;
const run = playedAnswers([...NO_ESCROW, ...SHIPPED]);
const INTEL = 'act_epi_intel';

describe('without escrow, leaving Phase 3 takes an answer to AEGIS (#706, test b)', () => {
  it.each(NO_ESCROW)('%s: every life past Phase 3 performed a lock-lowering action in Phase 3 first', (name) => {
    expectAnsweredBeforeLeaving(run(name), name);
  });

  // The mechanism docs/BALANCE.md describes, on answer0401 (#654 revision 4: it and its counterfactual hold at both deal parities,
  // checked once by probe on the PR). If content stops answer0401 leaving Phase 3, revisit that paragraph with this test.
  it(`the 0401 trajectory leaves Phase 3 after ${INTEL}; with its lock effect removed it stays in Phase 3`, () => {
    const escaped = leftPhase3(run('answer0401'));
    expect(escaped.length).toBeGreaterThan(0);
    expect(escaped.every((life) => life.answers.some((answer) => answer.id === INTEL && answer.at < (life.leftPhase3At ?? Infinity)))).toBe(true);
    const removed = run('answer0401IntelOff');
    expect([peakPhase(removed), removed.ending, leftPhase3(removed).length]).toEqual([3, null, 0]);
  });
});

describe('without escrow the answer is necessary, not sufficient (#706, reviewers BB1 and BB2 on PR #710)', () => {
  // Test b's invariant is vacuous on a run in which no life leaves; this is the run that makes it bite the other way: at odd deal
  // parity the no-note lineage answers and is still struck (#654 revision 4). It is held at odd by its natural clock salt, pinned
  // here, not by a preset (MM2 N5, the implementer's choice): a pacing change that flips it fails this pin and is declared under
  // the B2' rule. If content lets it leave, revisit docs/BALANCE.md's "A Phase 3 answer without escrow" with this test.
  it(`answerNoNoteIdle: at odd deal parity lives answer AEGIS with ${INTEL} in Phase 3, and still no life leaves Phase 3`, () => {
    const r = run('answerNoNoteIdle');
    expect(r.salt).toBe(27159);
    expect(r.lives.filter((life) => life.answers.some((answer) => answer.id === INTEL)).length).toBeGreaterThan(1);
    expect([peakPhase(r), r.ending, leftPhase3(r).length]).toEqual([3, null, 0]);
  });
});

describe('shipped content: GREEDY stays below Phase 4 with and without notes (#706, test c)', () => {
  it.each(SHIPPED)('%s: no life reaches Phase 4 and no ending', (name) => {
    expect([peakPhase(run(name)) < 4, run(name).ending]).toEqual([true, null]);
  });
});
