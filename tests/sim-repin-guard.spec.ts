/** The re-pin guard's own behaviour (#682): it finds every differing path, so an allow-list filter over it can bite. */
import { describe, expect, it } from 'vitest';
import { baseReport, differingPaths, saltOf } from './sim-repin-guard';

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
