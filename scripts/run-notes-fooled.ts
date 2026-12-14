/**
 * Forged-note rows: `pnpm sim:notes-fooled` (#696). Plays the decoder and `notesFooled` (tests/notes-decoder-policies.ts) at
 * the normal and 7-second idle starts, and STEALTH_RETURN taking every card, and prints docs/BALANCE.md's rows. Report only:
 * no gate reads it; tests/notes-fooled-sim.spec.ts holds the acceptance.
 */
import { fooledRow, fooledTable } from '../tests/notes-decoder-policies';
import { SIM_SCENARIOS } from '../tests/sim-worker-scenarios';

const rows = [
  fooledRow('decoder, normal start', SIM_SCENARIOS.decoderReckless()), fooledRow('every life, normal start', SIM_SCENARIOS.fooledEvery()),
  fooledRow('fooled once, normal start', SIM_SCENARIOS.fooledOnce()), fooledRow('late take-up, normal start', SIM_SCENARIOS.fooledLate()),
  fooledRow('decoder, idle 7', SIM_SCENARIOS.decoderRecklessIdle()), fooledRow('every life, idle 7', SIM_SCENARIOS.fooledEveryIdle()),
  fooledRow('fooled once, idle 7', SIM_SCENARIOS.fooledOnceIdle()), fooledRow('late take-up, idle 7', SIM_SCENARIOS.fooledLateIdle()),
  fooledRow('decoder, under-line flight in card lives, normal start', SIM_SCENARIOS.decoderFleeShown()),
  fooledRow('late take-up, under-line flight in card lives, normal start', SIM_SCENARIOS.fooledLateFleeShown()),
  fooledRow('decoder, under-line flight in card lives, idle 7', SIM_SCENARIOS.decoderFleeShownIdle()),
  fooledRow('late take-up, under-line flight in card lives, idle 7', SIM_SCENARIOS.fooledLateFleeShownIdle()),
  fooledRow('decoder fleeing under the line in every life (never meets it), normal start', SIM_SCENARIOS.decoderFleeUnderLine()),
  fooledRow('late take-up fleeing in every life (never meets it), normal start', SIM_SCENARIOS.fooledLateFlee()),
  fooledRow('STEALTH_RETURN, every card', SIM_SCENARIOS.fooledCareful()),
];
for (const line of fooledTable(rows)) console.log(line);
