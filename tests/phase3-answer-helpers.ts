/**
 * Shared by the #706 specs: plays named answer runs in worker threads (#548), two at a time as the other worker specs do,
 * and the invariant both specs check: a no-escrow life that went past Phase 3 had answered AEGIS there.
 */
import { beforeAll, expect } from 'vitest';
import type { AnswerRun } from './phase3-answer-policies';
import { leftPhase3 } from './phase3-answer-policies';
import { playInWorker } from './sim-worker-helpers';
import type { SimScenario } from './sim-worker-scenarios';

const SLOW_MS = 300_000;
/** The answer scenarios take no input; `playInWorker`'s rest parameter cannot be read through a generic name. */
const play = playInWorker as (name: SimScenario) => Promise<unknown>;

/** Plays `names` once, before the file's tests, and returns a reader that throws on a name it did not play. */
export function playedAnswers<Name extends SimScenario>(names: readonly Name[]): (name: Name) => AnswerRun {
  const runs = new Map<Name, AnswerRun>();
  beforeAll(async () => {
    for (let at = 0; at < names.length; at += 2) {
      const pair = names.slice(at, at + 2);
      const played = await Promise.all(pair.map(async (name) => (await play(name)) as AnswerRun));
      pair.forEach((name, index) => { const result = played[index]; if (result !== undefined) runs.set(name, result); });
    }
  }, SLOW_MS);
  return (name) => {
    const found = runs.get(name);
    if (found === undefined) throw new Error('not played: ' + name);
    return found;
  };
}

/**
 * Every life of `run` that went past Phase 3 performed a lock-lowering action in Phase 3, before it left, that lowered the
 * lock. A necessity check only: lives that stay in Phase 3 answer too (reviewer BB1 on PR #710), so the counterfactual in
 * tests/phase3-answer-lock-sim.spec.ts carries the causal claim.
 */
export function expectAnsweredBeforeLeaving(run: AnswerRun, name: string): void {
  for (const life of leftPhase3(run)) {
    const left = life.leftPhase3At ?? Infinity;
    const answered = life.answers.filter((answer) => answer.at < left && answer.lockAfter < answer.lockBefore);
    expect(answered.length, `${name}, life ${String(life.life)}`).toBeGreaterThan(0);
  }
}
