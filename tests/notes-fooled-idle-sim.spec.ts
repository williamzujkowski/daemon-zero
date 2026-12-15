/**
 * The forged note's measurement at the 7-second idle start (#696, spec revision 3 "Measurement"): the decoder and the three
 * fooled rules (tests/notes-decoder-policies.ts, fixed on #696 before any number, 7669473366), split from
 * tests/notes-fooled-sim.spec.ts so each setup hook keeps headroom on a CI shard. Report only, in no `make sim` gate.
 */
import { fooledAcceptance, playedRuns } from './notes-fooled-helpers';

const run = playedRuns(['decoderRecklessIdle', 'fooledEveryIdle', 'fooledOnceIdle', 'fooledLateIdle'] as const);

fooledAcceptance('7-second idle start', { decoder: () => run('decoderRecklessIdle'), every: () => run('fooledEveryIdle'), once: () => run('fooledOnceIdle'), late: () => run('fooledLateIdle') });
