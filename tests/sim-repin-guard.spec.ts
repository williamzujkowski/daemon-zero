/**
 * The re-pin guard (#682, spec "Sim"): the two reckless runs tests/sim.spec.ts pins, replayed (they are deterministic), may
 * differ from their reports at 76c0be0 only at the named log pointers, with the deal's salt equal. Then the guard's own
 * behaviour: it finds every differing path, so the allow-list filter over it can bite.
 */
import { describe, expect, it } from 'vitest';
import { ORIGINAL_RAW_CONTENT } from '../src/content';
import { buildRegistry } from '../src/content/registry';
import { runHeadlessSim } from '../src/engine/sim/headlessSim';
import { reg } from './helpers';
import { baseReport, differingPaths, REPIN_ALLOWED_PATHS, saltOf, stripped } from './sim-repin-guard';

describe('the re-pinned reckless runs against 76c0be0', () => {
  for (const [name, registry] of [['greedy', reg], ['original-greedy', buildRegistry(ORIGINAL_RAW_CONTENT)]] as const) {
    it(`${name}: only ${REPIN_ALLOWED_PATHS.join(', ')} moved (the log is stripped), and the salt is equal`, () => {
      const head = stripped(runHeadlessSim(registry, { strategy: 'GREEDY', maxSimSec: 4 * 3600 }));
      expect(differingPaths(baseReport(name), head).filter((path) => !REPIN_ALLOWED_PATHS.includes(path))).toEqual([]);
      expect(differingPaths(baseReport(name), head)).toEqual(REPIN_ALLOWED_PATHS);
      expect(saltOf(head)).toBe(saltOf(baseReport(name)));
    }, 60_000);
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
    expect(saltOf(base)).toBe(164);
    expect(saltOf(baseReport('original-greedy'))).toBe(142);
  });
});
