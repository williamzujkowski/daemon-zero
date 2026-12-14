/**
 * Notes decoder rows: `pnpm sim:notes-decoder` (#682). Plays the test-only decoder (tests/notes-decoder-policies.ts) and its
 * baseline over STEALTH_RETURN and GREEDY, under campaign rules for the sim budget, then the idled decoder and three flee
 * runs of #691 (#692), and prints docs/BALANCE.md's decoder rows and 0409's payback for each. Since #705 it also prints the
 * 0409-first decoder's section: with and without escrow, each start beside the lead's effect removed, careful returns and the
 * forged note's rules for a 0409 holder. Report only: no gate reads it; tests/notes-decoder-sim.spec.ts,
 * tests/notes-0409-sim.spec.ts, tests/notes-0409-noescrow-sim.spec.ts and tests/aegis-flee-sim.spec.ts pin what the docs rest on.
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

const named = (run: ReturnType<typeof SIM_SCENARIOS.decoder0409>, policy: string) => ({ ...run, policy });
const runs0409 = [
  named(SIM_SCENARIOS.decoder0409(), 'GREEDY, 0409-first decoder'),
  named(SIM_SCENARIOS.decoder0409NoEffect(), 'GREEDY, 0409-first decoder, lead effect removed'),
  named(SIM_SCENARIOS.decoder0409Idle(), 'GREEDY, 0409-first decoder, start idled 7 s'),
  named(SIM_SCENARIOS.decoder0409IdleNoEffect(), 'GREEDY, 0409-first decoder, start idled 7 s, lead effect removed'),
  named(SIM_SCENARIOS.decoder0409Careful(), 'STEALTH_RETURN, 0409-first decoder'),
  named(SIM_SCENARIOS.decoder0409CarefulNoEffect(), 'STEALTH_RETURN, 0409-first decoder, lead effect removed'),
  named(SIM_SCENARIOS.decoder0409NoEscrow(), 'GREEDY, 0409-first decoder, no escrow'),
  named(SIM_SCENARIOS.decoder0409NoEscrowNoEffect(), 'GREEDY, 0409-first decoder, no escrow, lead effect removed'),
  named(SIM_SCENARIOS.decoder0409NoEscrowIdle(), 'GREEDY, 0409-first decoder, no escrow, start idled 7 s'),
  named(SIM_SCENARIOS.decoder0409NoEscrowIdleNoEffect(), 'GREEDY, 0409-first decoder, no escrow, start idled 7 s, lead effect removed'),
  named(SIM_SCENARIOS.fooled0409Once(), 'GREEDY, 0409-first decoder, forged note taken up once'),
  named(SIM_SCENARIOS.fooled0409Every(), 'GREEDY, 0409-first decoder, forged note taken up every time'),
  named(SIM_SCENARIOS.fooled0409Late(), 'GREEDY, 0409-first decoder, forged note taken up late'),
  named(SIM_SCENARIOS.fooled0409EveryIdle(), 'GREEDY, 0409-first decoder, forged note taken up every time, start idled 7 s'),
];
console.log('', '### ckpt-0409\'s lead (#705)');
for (const line of decoderTable(runs0409, CONTENT)) console.log(line);
