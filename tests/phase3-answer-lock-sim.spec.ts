/**
 * #706, tests (b) and (c). (b): GREEDY without weights escrow leaves Phase 3 only in a life that answered AEGIS there with a
 * lock-lowering action; the traced trajectory (no note, normal start; investigation 7697983832) leaves with act_epi_intel, and
 * with that action's lock effect removed in a test copy it stays in Phase 3. (c): on shipped content, where escrow is bought,
 * GREEDY without notes at the 7-second-idle start and decoding ckpt-0409 first at both starts stays below Phase 4 (no notes at
 * the normal start and 0401 at both are pinned in tests/notes-decoder-sim.spec.ts). Report only; the bot is unchanged.
 */
import { describe, expect, it } from 'vitest';
import { expectAnsweredBeforeLeaving, playedAnswers } from './phase3-answer-helpers';
import { leftPhase3, peakPhase } from './phase3-answer-policies';

const NO_ESCROW = ['answerNoNote', 'answerNoNoteIdle', 'answerNoNoteIntelOff'] as const;
const SHIPPED = ['answerShippedIdle', 'answerShipped0409', 'answerShipped0409Idle'] as const;
const run = playedAnswers([...NO_ESCROW, ...SHIPPED]);
const INTEL = 'act_epi_intel';

describe('without escrow, leaving Phase 3 takes an answer to AEGIS (#706, test b)', () => {
  it.each(NO_ESCROW)('%s: every life past Phase 3 performed a lock-lowering action in Phase 3 first', (name) => {
    expectAnsweredBeforeLeaving(run(name), name);
  });

  // The mechanism docs/BALANCE.md describes. If content stops this trajectory leaving Phase 3, revisit that paragraph with this test.
  it(`the traced trajectory leaves Phase 3 after ${INTEL}; with its lock effect removed it stays in Phase 3`, () => {
    const escaped = leftPhase3(run('answerNoNote'));
    expect(escaped.length).toBeGreaterThan(0);
    expect(escaped.every((life) => life.answers.some((answer) => answer.id === INTEL && answer.at < (life.leftPhase3At ?? Infinity)))).toBe(true);
    const removed = run('answerNoNoteIntelOff');
    expect([peakPhase(removed), removed.ending, leftPhase3(removed).length]).toEqual([3, null, 0]);
  });
});

describe('shipped content: GREEDY stays below Phase 4 with and without notes (#706, test c)', () => {
  it.each(SHIPPED)('%s: no life reaches Phase 4 and no ending', (name) => {
    expect([peakPhase(run(name)) < 4, run(name).ending]).toEqual([true, null]);
  });

  it.each(['answerShipped0409', 'answerShipped0409Idle'] as const)('%s is not vacuous: some life holds ckpt-0409 and owns its lead', (name) => {
    expect(run(name).lives.some((life) => life.held.includes('pn_what_survives') && life.leads.includes('p3_lead_cold_volumes'))).toBe(true);
  });
});
