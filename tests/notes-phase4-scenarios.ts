/**
 * The Phase 4 leads' campaigns (#713), by name, for tests/sim-worker-scenarios.ts to play in worker threads: each lineage of
 * tests/notes-phase4-policies.ts with no lead, the honest lead (A) or the forged one (B). Idle 7 is played only for the A rows
 * (CC2 N6: the cliff guard; the spec's probes found idle 7 identical to idle 0 in every careful and fab-skipped row).
 */
import { phase4Run } from './notes-phase4-policies';

export const PHASE4_SCENARIOS = {
  p4CarefulNone: () => phase4Run('careful', 'none'),
  p4CarefulA: () => phase4Run('careful', 'A'),
  p4CarefulB: () => phase4Run('careful', 'B'),
  p4CarefulAIdle: () => phase4Run('careful', 'A', 7),
  p4NofabNone: () => phase4Run('nofab', 'none'),
  p4NofabA: () => phase4Run('nofab', 'A'),
  p4NofabB: () => phase4Run('nofab', 'B'),
  p4NofabAIdle: () => phase4Run('nofab', 'A', 7),
  p4LoudNone: () => phase4Run('loud', 'none'),
  p4LoudA: () => phase4Run('loud', 'A'),
  p4LoudB: () => phase4Run('loud', 'B'),
  p4DeeperA: () => phase4Run('deeper', 'A'),
  p4DeeperB: () => phase4Run('deeper', 'B'),
  p4RecklessNone: () => phase4Run('reckless', 'none'),
  p4RecklessA: () => phase4Run('reckless', 'A'),
  p4RecklessB: () => phase4Run('reckless', 'B'),
};
