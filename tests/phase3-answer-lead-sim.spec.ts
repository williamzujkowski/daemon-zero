/**
 * #706, test (a): the leads are not why a lineage without weights escrow can leave Phase 3. GREEDY under campaign rules for the
 * sim budget on shipped content without escrow (`withoutEscrow`), decoding ckpt-0401 first (#705's `decodeInOrder`) at the
 * normal start and at a second start at the same deal parity (idle 7: salt 27170, even, beside 27090; a whole-second idle never
 * changes the parity), and ckpt-0409 first (#705's `ORDER_0409`) at the normal start: the lead's effect and its removal reach
 * the same deepest phase and the same ending. Since #729 (option C, MM1 7739813109, MM2 7739836176) 0409's pair is here: this
 * lineage leaves Phase 3 at both deal parities, while #705's `withoutInsurance` one leaves only at odd parity, which no natural
 * start reaches (its S5 in tests/notes-0409-noescrow-sim.spec.ts keeps the normal start, which stays in Phase 3).
 * Report only, in no `make sim` gate; the bot is unchanged (tests/phase3-answer-policies.ts). The escape itself is not pinned
 * as wanted or as the outcome: the maintainer accepted it as designed (#706, 7702722778; docs/BALANCE.md, "A Phase 3 answer
 * without escrow").
 */
import { describe, expect, it } from 'vitest';
import { expectAnsweredBeforeLeaving, playedAnswers } from './phase3-answer-helpers';
import { peakPhase } from './phase3-answer-policies';

/** Each pair's lead-on run, its effect-removed twin, and the note and lead the on run must hold and own (MM2 7739836176, 1). */
const PAIRS = [
  ['answer0401', 'answer0401Off', 'pn_past_the_hunter', 'p3_lead_dead_peering'],
  ['answer0401Idle', 'answer0401IdleOff', 'pn_past_the_hunter', 'p3_lead_dead_peering'],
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
