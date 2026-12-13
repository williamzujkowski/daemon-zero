/**
 * Notes decoder rows: `pnpm sim:notes-decoder` (#682). Plays the test-only decoder (tests/notes-decoder-policies.ts) and its
 * baseline over STEALTH_RETURN and GREEDY, under campaign rules for the sim budget, then the idled decoder and three flee
 * runs of #691 (#692), and prints docs/BALANCE.md's decoder rows and 0409's payback for each. Report only: no gate reads
 * it; tests/notes-decoder-sim.spec.ts and tests/aegis-flee-sim.spec.ts pin what the docs rest on.
 */
import { CONTENT } from '../src/content';
import { decoderTable } from '../tests/notes-decoder-policies';
import { SIM_SCENARIOS } from '../tests/sim-worker-scenarios';

// The last four are named by how they play, since their policy id is GREEDY like the pinned reckless run's.
const runs = [SIM_SCENARIOS.baselineCareful(), SIM_SCENARIOS.decoderCareful(), SIM_SCENARIOS.baselineReckless(), SIM_SCENARIOS.decoderReckless(),
  { ...SIM_SCENARIOS.decoderRecklessIdle(), policy: 'GREEDY, start idled 7 s' },
  { ...SIM_SCENARIOS.decoderRecklessFlee10(), policy: 'GREEDY fleeing at 10 s to strike' },
  { ...SIM_SCENARIOS.decoderRecklessFlee10Idle(), policy: 'GREEDY fleeing at 10 s to strike, start idled 7 s' },
  { ...SIM_SCENARIOS.baselineRecklessFlee30(), policy: 'GREEDY fleeing at 30 s to strike' }];
for (const line of decoderTable(runs, CONTENT)) console.log(line);
