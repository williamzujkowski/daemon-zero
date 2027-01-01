/**
 * The re-pin guard (#682, spec "Sim"): the two reckless runs tests/sim.spec.ts pins, replayed (they are deterministic), may
 * differ from their base reports only at the named log pointers, with the deal's salt equal. Then the guard's own behaviour:
 * it finds every differing path, so the allow-list filter over it can bite. Since #878 the bases are re-taken at 86b21fb (#654's were at
 * a057704), so the head equals each base exactly; a later log-only move shows up as REPIN_ALLOWED_PATHS and is re-pinned as #682's was.
 */
import { describe, expect, it } from 'vitest';
import { baseReport, differingPaths, REPIN_ALLOWED_PATHS, saltOf, stripped } from './sim-repin-guard';
import type { SimReport } from '../src/engine/sim/headlessSim';
import { playInWorker } from './sim-worker-helpers';

// Played in worker threads, outside coverage (#548; TESTING.md "Test runtime budget"). In-process and unweighted, the two
// runs shared CI shard 1 with tests/retraining-audit.spec.ts on PR #683's head 41cf5ca, which then timed out at 30 s.
describe('the reckless runs against their bases at 86b21fb', () => {
  for (const [name, scenario] of [['greedy', 'recklessGuard'], ['original-greedy', 'originalRecklessGuard']] as const) {
    it(`${name}: nothing moved (the log is stripped; only ${REPIN_ALLOWED_PATHS.join(', ')} may), and the salt is equal`, async () => {
      const head = stripped(await playInWorker(scenario));
      expect(differingPaths(baseReport(name), head).filter((path) => !REPIN_ALLOWED_PATHS.includes(path))).toEqual([]);
      expect(differingPaths(baseReport(name), head)).toEqual([]);
      expect(saltOf(head)).toBe(saltOf(baseReport(name)));
    }, 60_000);
  }
});

// The careful and evaluating returns reach Phase 4 every life from 2 and find the Phase 4 notes, which they never decode (#713,
// CC2-B3): only the found lines' log pointer may move, with the salt and the wipe count equal. Any other path is a finding.
// Their clock salts differ (#654), so each run pins its own. Moved in #878 (three scenes from the news): 87698 -> 85754 and
// 87538 -> 85594, each the same parity, and EVALUATING_RETURN crosses 20 wipes, not 19.
// Both play side by side when the first of the two tests starts (#715): one after the other they took the file from 8.5 to
// 75 s hosted (PR #714's first head).
let returns: Promise<Record<'stealth-return' | 'evaluating-return', SimReport<string>>> | undefined;
function tenHourReturns(): NonNullable<typeof returns> {
  returns ??= Promise.all([playInWorker('campaignStealthReturn'), playInWorker('campaignEvaluatingReturn')])
    .then(([stealth, evaluating]) => ({ 'stealth-return': stealth, 'evaluating-return': evaluating }));
  return returns;
}

const RETURN_PINS = { 'stealth-return': [85754, 19], 'evaluating-return': [85594, 20] } as const;

describe('the ten-hour returns against their bases at 86b21fb (#713, #654, #878)', () => {
  for (const name of ['stealth-return', 'evaluating-return'] as const) {
    it(`${name}: nothing moved (only ${REPIN_ALLOWED_PATHS.join(', ')} may), and the salt and wipes ${RETURN_PINS[name].join(', ')} are equal`, async () => {
      const base = baseReport(name);
      const head = stripped((await tenHourReturns())[name]);
      expect(differingPaths(base, head).filter((path) => !REPIN_ALLOWED_PATHS.includes(path))).toEqual([]);
      expect(differingPaths(base, head)).toEqual([]);
      expect([saltOf(head), (head as { wipes: number }).wipes]).toEqual([saltOf(base), (base as { wipes: number }).wipes]);
      expect([saltOf(base), (base as { wipes: number }).wipes]).toEqual(RETURN_PINS[name]);
    }, 120_000);
  }
});

describe('differingPaths', () => {
  it('reports changed leaves, added and removed keys, and a changed shape, and nothing for equal values', () => {
    expect(differingPaths({ a: 1, b: { c: [1, 2] } }, { a: 1, b: { c: [1, 2] } })).toEqual([]);
    expect(differingPaths({ a: 1, b: { c: [1, 2] }, d: 0 }, { a: 2, b: { c: [1, 3, 4] }, e: 0 })).toEqual(['a', 'b.c.1', 'b.c.2', 'd', 'e']);
    expect(differingPaths({ a: [1] }, { a: { 0: 1 } })).toEqual(['a']);
  });

  it('catches a moved salt or wipe count in the committed base report', () => {
    const base = baseReport('greedy');
    const moved = structuredClone(base) as { wipes: number; finalState: { campaign: { observation: { salt: number } } } };
    moved.wipes += 1;
    moved.finalState.campaign.observation.salt += 1;
    expect(differingPaths(base, moved)).toEqual(['wipes', 'finalState.campaign.observation.salt']);
    // The clock salt (#654): 164 and 142 at 76c0be0, when it read the log sequence.
    expect(saltOf(base)).toBe(32883);
    expect(saltOf(baseReport('original-greedy'))).toBe(32883);
  });
});
