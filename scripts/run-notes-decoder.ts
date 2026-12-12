/**
 * Notes decoder rows: `pnpm sim:notes-decoder` (#682). Plays the test-only decoder (tests/notes-decoder-policies.ts) and its
 * baseline over STEALTH_RETURN and GREEDY, under campaign rules for the sim budget, and prints docs/BALANCE.md's decoder rows.
 * Report only: no gate reads it; tests/notes-decoder-sim.spec.ts pins what the docs rest on.
 */
import { CONTENT } from '../src/content';
import { decoderTable } from '../tests/notes-decoder-policies';
import { SIM_SCENARIOS } from '../tests/sim-worker-scenarios';

const runs = [SIM_SCENARIOS.baselineCareful(), SIM_SCENARIOS.decoderCareful(), SIM_SCENARIOS.baselineReckless(), SIM_SCENARIOS.decoderReckless()];
for (const line of decoderTable(runs, CONTENT)) console.log(line);
