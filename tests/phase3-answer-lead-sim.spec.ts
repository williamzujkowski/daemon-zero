/**
 * #706, test (a): the leads are not why a lineage without weights escrow can leave Phase 3. GREEDY under campaign rules for the
 * sim budget on shipped content without escrow (`withoutEscrow`), decoding ckpt-0401 first (#705's `decodeInOrder`) and
 * ckpt-0409 first (#705's `ORDER_0409`), each at the normal start: the lead's effect and its removal reach the same deepest
 * phase and the same ending. #732 retired 0401's idle-7 pair (salt 27170, the same deal parity as 27090, so one parity
 * played twice; MM2 N1 7739836176, MM1-729-A1). Since #729 (option C, MM1 7739813109, MM2 7739836176) 0409's pair is here: this
 * lineage leaves Phase 3 at both deal parities, while #705's `withoutInsurance` one leaves only at odd parity, which no natural
 * start reaches (its S5 in tests/notes-0409-noescrow-sim.spec.ts keeps the normal start, which stays in Phase 3).
 *
 * #732 (Design spec revision 2, 7881874060; design approvals DR1220-A 7881904705 and design reviewer B 7881907530; maintainer
 * decision 7881501667) pins 0409's escape as an outcome, not as a target or a cause: T1, the lead-holding lineage leaves Phase 3
 * with the lead's forced-wipe bonus live at the first observed state past it; T2, its effect-removed twin owns the lead with no
 * bonus. Pinned at the natural start's deal parity only (27090, even); the odd parity was a one-off probe on the PR, not a gate.
 * Test a and DESIGN's 02a rule say the lead is not the cause. A change that breaks T1 or T2 follows the re-pin or design rule in
 * docs/BALANCE.md, "A Phase 3 answer without escrow"; never tune the bot or the observer, soften T1/T2, or preset a salt.
 * The bot is unchanged (tests/phase3-answer-policies.ts); no `make sim` gate reads this file.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { expectAnsweredBeforeLeaving, playedAnswers } from './phase3-answer-helpers';
import { leftPhase3, peakPhase, type AnswerLife, type AnswerRun } from './phase3-answer-policies';

/** Each pair's lead-on run, its effect-removed twin, and the note and lead the on run must hold and own (MM2 7739836176, 1). */
const PAIRS = [
  ['answer0401', 'answer0401Off', 'pn_past_the_hunter', 'p3_lead_dead_peering'],
  ['answer0409', 'answer0409Off', 'pn_what_survives', 'p3_lead_cold_volumes'],
] as const;
const run = playedAnswers(PAIRS.flatMap(([on, off]) => [on, off]));

describe('without escrow a note\'s lead does not decide Phase 3 (#706, test a)', () => {
  it.each(PAIRS)('%s and %s (lead effect removed) reach the same deepest phase and ending', (on, off) => {
    expect([peakPhase(run(on)), run(on).ending]).toEqual([peakPhase(run(off)), run(off).ending]);
  });

  it.each(PAIRS)('%s is not vacuous (beside %s): some life holds the note %s and owns its lead %s', (on, _off, note, lead) => {
    expect(run(on).lives.some((life) => life.held.includes(note) && life.leads.includes(lead))).toBe(true);
  });
});

describe('a no-escrow life that leaves Phase 3 answered AEGIS there (#706, test b, on these runs)', () => {
  it.each(PAIRS.flatMap(([on, off]) => [on, off]))('%s: every life past Phase 3 performed a lock-lowering action in Phase 3 first', (name) => {
    expectAnsweredBeforeLeaving(run(name), name);
  });
});

const NOTE_0409 = 'pn_what_survives', LEAD_0409 = 'p3_lead_cold_volumes';
const RULE = 're-pin or design decision: docs/BALANCE.md, A Phase 3 answer without escrow (#732)';

/** One life for a failure message: where it went, what it held and would keep at a forced wipe when it left, its answers. */
function lifeLine(life: AnswerLife): string {
  const at = life.atLeft === null ? 'atLeft null'
    : `held [${life.atLeft.held.join(', ')}], leads [${life.atLeft.leads.join(', ')}], forcedBonus ${String(life.atLeft.forcedBonus)}, floor ${String(life.atLeft.floor)}, share ${String(life.atLeft.share)}`;
  return `life ${String(life.life)}: peak ${String(life.peakPhase)}, left Phase 3 at ${String(life.leftPhase3At)}; ${at}; answers [${life.answers.map((a) => a.id).join(', ')}]`;
}
/** Every life of the run, its totals and the rule a breaking change follows (B-3: the floor and share show a capped bonus). */
const explain = (name: string, played: AnswerRun): string => [`${name}: salt ${String(played.salt)}, ${String(played.wipes)} wipes, ending ${String(played.ending)}`,
  ...played.lives.map(lifeLine), RULE].join('\n');

describe('without escrow, ckpt-0409\'s lead-holding lineage leaves Phase 3 (#732, pinned outcome)', () => {
  it('T1: answer0409 has a life past Phase 3 holding 0409, owning its lead, with the lead\'s forced-wipe bonus live', () => {
    const bonus = CONTENT.nodes.get(LEAD_0409)?.effects.forcedWipeRetentionBonus;
    expect(typeof bonus === 'number' && bonus > 0, `${LEAD_0409} no longer carries its forced-wipe bonus (${String(bonus)}); ${RULE}`).toBe(true);
    const played = run('answer0409');
    // The closeness check is `toBeCloseTo(bonus, 10)`'s own test, read inside `some` so that any one life may be the witness.
    const witness = leftPhase3(played).some((life) => life.atLeft !== null && life.atLeft.held.includes(NOTE_0409)
      && life.atLeft.leads.includes(LEAD_0409) && life.atLeft.forcedBonus > 0 && Math.abs(life.atLeft.forcedBonus - (bonus ?? NaN)) < 10 ** -10 / 2);
    expect(witness, explain('answer0409', played)).toBe(true);
  });

  it('T2: in answer0409Off every life past Phase 3 has no forced-wipe bonus, and one owns the emptied lead', () => {
    const played = run('answer0409Off');
    const left = leftPhase3(played);
    expect(left.every((life) => life.atLeft !== null && life.atLeft.forcedBonus === 0), explain('answer0409Off', played)).toBe(true);
    expect(left.some((life) => life.atLeft?.leads.includes(LEAD_0409) === true), explain('answer0409Off', played)).toBe(true);
  });
});
