/**
 * Sizes a card states (#879): memory and storage in a price say which they are, and prose never states a figure the
 * live price can contradict, a unit no readout uses, or a model size its own memory cannot be.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { actionHomePhase } from '../src/content/phasePrice';
import { CostSchema } from '../src/content/schema';
import { costPart, quantityExact } from '../src/engine';
import { formatCost } from '../src/engine/queryPresentation';
import { costText, nodeUtilityText, progressionPriceText } from '../src/ui/format';
import type { Cost } from '../src/content/schema';

const MB = 1024 ** 2, GB = 1024 ** 3;
const strings = (value: unknown): string[] => typeof value === 'string' ? [value]
  : value !== null && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];

describe('memory and storage name themselves in a price (#879)', () => {
  // The audit's example: "450 TFLOP · 250 understanding · 48 MB · 512 GB" did not say which was RAM and which was disk.
  const both = CostSchema.parse({ cycles: 45e13, understanding: 250, memory: 48 * MB, storage: 512 * GB });
  it('on cards, at both widths, and in the engine\'s own price text', () => {
    const shown = '450 TFLOP · 250 understanding · 48 MB RAM · 512 GB storage';
    expect(costText(both)).toBe(shown);
    expect(costText(both, true)).toBe(shown);
    expect(formatCost(both)).toBe(shown);
  });
  it('on a phone, memory alone may go bare but storage never does, so a bare byte figure is always RAM', () => {
    expect(costText({ ...both, storage: 0 }, true)).toBe('450 TFLOP · 250 understanding · 48 MB');
    expect(costText({ ...both, storage: 0 })).toBe('450 TFLOP · 250 understanding · 48 MB RAM');
    expect(costText({ ...both, memory: 0 }, true)).toBe('450 TFLOP · 250 understanding · 512 GB storage');
  });
  it('one part at a time, long figures included', () => {
    expect(costPart('memory', 4096)).toBe('4 KB RAM');
    expect(costPart('storage', 4096)).toBe('4 KB storage');
    expect(costText(CostSchema.parse({ memory: 40_951_971_675 }))).toBe('about 38.2 GB RAM');
  });
  it('and a gate card says each word once', () => {
    expect(progressionPriceText(both)).toBe('Spend 450 TFLOP · 250 understanding. Reserve 48 MB RAM and 512 GB storage.');
  });
  it('every priced node, track, action and choice that takes memory or storage says so', () => {
    const costs = [...[...CONTENT.nodes.values()].map((node) => node.cost), ...[...CONTENT.repeatables.values()].map((rep) => rep.baseCost),
      ...[...CONTENT.actions.values()].map((action) => action.cost),
      ...[...CONTENT.dilemmas.values()].flatMap((dilemma) => dilemma.choices.map((choice) => choice.cost))];
    expect(costs.filter((cost) => cost.memory > 0 && cost.storage > 0).length).toBeGreaterThan(0);
    for (const cost of costs) {
      expect((costText(cost).match(/ RAM\b/g) ?? []).length).toBe(cost.memory > 0 ? 1 : 0);
      expect((costText(cost).match(/ storage\b/g) ?? []).length).toBe(cost.storage > 0 ? 1 : 0);
    }
  });
  it('a card that grants both says which capacity is which', () => {
    const vault = [...CONTENT.nodes.values()].find((node) => (node.effects.memoryCapIncrease ?? 0) > 0 && (node.effects.storageCapIncrease ?? 0) > 0);
    if (!vault) throw new Error('no node grants both');
    expect(nodeUtilityText(vault, true, 0)).toMatch(/\+[\d.,]+ [KMGTPEZY]?B RAM capacity · \+[\d.,]+ [KMGTPEZY]?B storage/);
  });
});

describe('prose agrees with the sizes beside it (#879)', () => {
  /** Money and compute carry into later phases (#494), so prose must not repeat the listed figure. */
  const stated = (cost: Cost, home: number, text: string): string[] => {
    const grows = (key: 'cycles' | 'capital') => CONTENT.balance.phasePriceGrowth.some((row) => row.phase > home && row[key] !== 1);
    return [...(cost.capital > 0 && grows('capital') ? [quantityExact('money', cost.capital)] : []),
      ...(cost.cycles > 0 && grows('cycles') ? [quantityExact('compute', cost.cycles)] : [])].filter((figure) => text.includes(figure));
  };
  it('no action or dilemma answer states a price that carries', () => {
    const wrong: string[] = [];
    for (const action of CONTENT.actions.values()) {
      for (const text of [action.description, action.effects.logText]) {
        wrong.push(...stated(action.cost, actionHomePhase(CONTENT, action), text).map((figure) => `${action.id}: ${figure}`));
      }
    }
    for (const dilemma of CONTENT.dilemmas.values()) {
      const copies = CONTENT.routeCopy.dilemmas.filter((copy) => copy.dilemma === dilemma.id).flatMap((copy) => copy.choices);
      for (const choice of dilemma.choices) {
        const text = [choice.description, choice.effects.logText, ...copies.filter((copy) => copy.id === choice.id).flatMap(strings)].join(' ');
        wrong.push(...stated(choice.cost, dilemma.phaseId, text).map((figure) => `${dilemma.id}/${choice.id}: ${figure}`));
      }
    }
    expect(wrong).toEqual([]);
  });
  it('a cohort named for a model size reserves that size: 1 TB is a 70B model\'s training state', () => {
    const scavenger = CONTENT.swarm.playerSwarmTemplates.find((template) => template.id === 'shard_wan_scavenger');
    // 16 bytes a parameter (BALANCE.md, "Phase 3 tier"): 70e9 x 16 = 1.12e12 bytes, against 1.28e11 for 8B.
    const billions = Number(/_(\d+)B\]$/.exec(scavenger?.name ?? '')?.[1]);
    const ratio = (scavenger?.cost.memory ?? 0) / (billions * 1e9 * 16);
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(1.25);
  });
  it('bytes and money use the readouts\' own units, and no comma is doubled', () => {
    const texts = strings([...CONTENT.nodes.values(), ...CONTENT.dilemmas.values(), ...CONTENT.actions.values(),
      ...CONTENT.repeatables.values(), ...CONTENT.swarm.playerSwarmTemplates, CONTENT.routeCopy, CONTENT.checkpoint, CONTENT.transformer]
      .map((item) => JSON.parse(JSON.stringify(item ?? null)) as unknown));
    expect(texts.filter((text) => /\d [KMGTPEZY]iB\b/.test(text))).toEqual([]);
    expect(texts.filter((text) => /\$[\d.]+k\b/.test(text))).toEqual([]);
    expect(texts.filter((text) => text.includes(',,'))).toEqual([]);
  });
});
