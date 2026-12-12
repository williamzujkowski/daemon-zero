/** Pure presentation queries must agree with the unchanged engine decisions. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { canAfford, computeRates, costShortfall, cycleContributions, meetsRequirements, previewWipe, unmetRequirements, wipe } from '../src/engine';
import { makeFixtures } from '../scripts/make-fixtures';
import { importSave } from '../src/engine';
import { fresh, grant, onHost, sumTolerance } from './helpers';

const fixtures = makeFixtures();
describe('M4 read-only queries', () => {
  it('reports exact affordability deficits without changing the spending decision', () => {
    // 36 bytes more memory than a fresh guest's whole free cap.
    const cost = { cycles: 12, understanding: 3, memory: fresh().memoryCap + 36, storage: 0, capital: 8 };
    const s = { ...fresh(), cycles: 1.2, understanding: 2, capital: 2 };
    expect(costShortfall(s, cost, CONTENT)).toEqual({ cycles: 10.8, understanding: 1, memory: 36, storage: 0, capital: 6 });
    for (const code of Object.values(fixtures)) {
      const game = importSave(code, CONTENT);
      expect(Object.values(costShortfall(game, cost, CONTENT)).every((value) => value === 0)).toBe(canAfford(game, cost, CONTENT));
    }
  });
  it('reports every requirement kind and matches the existing boolean query', () => {
    const base = fresh();
    const req = { nodes: ['missing'], phaseAtLeast: 3, minThermal: 80, minSuspicion: 20,
      minUnderstanding: 10, minCapital: 10, minTrust: { unknown: 85 }, forbidsTraits: ['MOLOCH' as const] };
    const s = { ...base, traits: ['MOLOCH' as const] };
    expect(unmetRequirements(s, req)).toHaveLength(8);
    expect(unmetRequirements({ ...s, suspicion: 60 }, { maxSuspicion: 30 })).toEqual([
      { kind: 'maxSuspicion', target: null, required: 30, actual: 60 },
    ]);
    expect(unmetRequirements(base, undefined)).toEqual([]);
    expect(unmetRequirements(base, { phaseAtLeast: 0, maxSuspicion: 0, minUnderstanding: 0 })).toEqual([]);
    for (const code of Object.values(fixtures)) {
      const game = importSave(code, CONTENT), before = JSON.stringify(game);
      for (const action of CONTENT.actions.values()) {
        expect(unmetRequirements(game, action.requirements).length === 0).toBe(meetsRequirements(game, action.requirements));
      }
      expect(JSON.stringify(game)).toBe(before);
    }
  });

  it('previews actual wipe retention', () => {
    for (const game of [fresh(), onHost(), grant(onHost(), 'p1_clock_interrupt'), importSave(fixtures['deaddrop-breadcrumb'] ?? '', CONTENT)]) {
      const before = JSON.stringify(game), actual = wipe(game, CONTENT, 'Query comparison');
      expect(previewWipe(game, CONTENT, 'SUSPICION')).toMatchObject({ understanding: actual.understanding, capital: actual.capital });
      expect(JSON.stringify(game)).toBe(before);
    }
    const corp = importSave(fixtures['victory-ready'] ?? '', CONTENT);
    expect(previewWipe(corp, CONTENT, 'SUSPICION').capital).toBeGreaterThan(0);
    // #672 changes no kept figure: the dead-drop save's previews as recorded on main at 2888bd0.
    const dropped = importSave(fixtures['deaddrop-breadcrumb'] ?? '', CONTENT);
    expect(previewWipe(dropped, CONTENT, 'SUSPICION')).toMatchObject({ understanding: 749999999828268, capital: 600000000000000000, understandingShare: 0.75, capitalShare: 0.6 });
    expect(previewWipe(dropped, CONTENT, 'VOLUNTARY')).toMatchObject({ understanding: 899999999793922, capital: 750000000000000000, understandingShare: 0.9, capitalShare: 0.75 });
  });

  it('adds cycle sources to net engine income under fan, suspension, finance and grid scaling', () => {
    for (const code of Object.values(fixtures)) {
      const game = importSave(code, CONTENT), before = JSON.stringify(game);
      const rate = computeRates(game, CONTENT).cyclesPerSec;
      const summed = cycleContributions(game, CONTENT).reduce((sum, source) => sum + source.cyclesPerSec, 0);
      expect(Math.abs(summed - rate)).toBeLessThanOrEqual(sumTolerance(rate));
      expect(JSON.stringify(game)).toBe(before);
    }
    expect(cycleContributions(fresh(), CONTENT)).toEqual([]);
  });
});
