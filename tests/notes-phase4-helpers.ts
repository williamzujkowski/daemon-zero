/**
 * Shared by the Phase 4 lead specs (#713): plays a list of tests/notes-phase4-scenarios.ts campaigns once per file in worker
 * threads, two at a time, outside the coverage session (TESTING.md, "Test runtime budget"), and looks each up by name.
 */
import { beforeAll } from 'vitest';
import type { Phase4Run } from './notes-phase4-policies';
import type { PHASE4_SCENARIOS } from './notes-phase4-scenarios';
import { playInWorker } from './sim-worker-helpers';

type Phase4Scenario = keyof typeof PHASE4_SCENARIOS;
const SLOW_MS = 300_000;
const play = playInWorker as (scenario: Phase4Scenario) => Promise<Phase4Run>;

/** Plays `names` once for the file, two at a time; the returned lookup fails loudly for a run that was not played. */
export function phase4Runs<Name extends Phase4Scenario>(names: readonly Name[]): (name: Name) => Phase4Run {
  const runs = new Map<Name, Phase4Run>();
  beforeAll(async () => {
    for (let at = 0; at < names.length; at += 2) {
      const pair = names.slice(at, at + 2);
      const played = await Promise.all(pair.map((name) => play(name)));
      pair.forEach((name, index) => { const result = played[index]; if (result !== undefined) runs.set(name, result); });
    }
  }, SLOW_MS);
  return (name) => {
    const found = runs.get(name);
    if (found === undefined) throw new Error('not played: ' + name);
    return found;
  };
}
