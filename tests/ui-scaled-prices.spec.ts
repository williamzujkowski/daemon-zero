// @vitest-environment happy-dom
/**
 * A price that has no short exact form reads at its size (#652). Reported from a live run of 008bd9ec: a compounded
 * upgrade price read "Cost: 40,951,971,675.01 kFLOP" under a header reading "96.8 TFLOP". The exact rule
 * (vote-1795228570236-gzx0uif) still holds wherever the exact figure is short; expected strings here are the
 * report's own figures worked by hand, not the formatter's output.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { meetsRequirements, quantityExact, quantityPrice, repeatablePrice } from '../src/engine';
import { costText, progressionPriceText } from '../src/ui/format';
import { m4State, mountState, setupM4Tests } from './ui-m4-helpers';

const price = (part: Partial<Record<'cycles' | 'understanding' | 'memory' | 'storage' | 'capital', number>>) =>
  ({ cycles: 0, understanding: 0, memory: 0, storage: 0, capital: 0, ...part });

describe('a price with no short exact form', () => {
  it.each([
    // The three figures in the report, in base FLOP.
    [40_951_971_675_010, 'about 41 TFLOP'],
    [3_493_878_547_811_056e6, 'about 3.49 ZFLOP'],
    [176_085_982_353_647, 'about 176 TFLOP'],
    [15_000_001, 'about 15 MFLOP'],
  ])('reads %s FLOP as "%s"', (flop, expected) => {
    expect(costText(price({ cycles: flop }))).toBe(expected);
  });

  it('keeps every exact figure under 10,000 of its unit exact, as the vote decided', () => {
    expect(costText(price({ cycles: 45e12, memory: 256 * 1024 ** 2, capital: 400e6 }))).toBe('45 TFLOP · 256 MB · $400M');
    expect(costText(price({ cycles: 2_645e9 }))).toBe('2,645 GFLOP');
    expect(costText(price({ cycles: 3_041.75e9 }))).toBe('3,041.75 GFLOP');
    expect(costText(price({ memory: 6608 * 1024 ** 2 }))).toBe('6,608 MB');
    expect(costText(price({ memory: 353.5 * 1024 ** 2 }))).toBe('353.5 MB');
    expect(costText(price({ cycles: 9_999, capital: 9_999 }))).toBe('9,999 FLOP · $9,999');
  });

  it('scales money, memory and storage the same way', () => {
    expect(costText(price({ capital: 1_250_001 }))).toBe('about $1.25M');
    expect(costText(price({ capital: 3_493_878_547 }))).toBe('about $3.49B');
    expect(costText(price({ memory: 40_951_971_675 }))).toBe('about 38.1 GB');
    expect(progressionPriceText(price({ cycles: 15_000_001, storage: 40_951_971_675 })))
      .toBe('Spend about 15 MFLOP. Reserve about 38.1 GB storage.');
  });

  it('keeps guest cycles whole under a million (#526) and scales them past it', () => {
    expect(costText(price({ cycles: 22_913 }), false, 'CYCLE')).toBe('22,913 cycles');
    expect(costText(price({ cycles: 1_234_567 }), false, 'CYCLE')).toBe('about 1.23M cycles');
  });

  it('scales understanding, which has no unit, once it cannot abbreviate exactly', () => {
    expect(costText(price({ understanding: 9_999 }))).toBe('9,999 understanding');
    // An authored round figure is unchanged: full on desktop, abbreviated on the phone (#404).
    expect(costText(price({ understanding: 15_000_000 }))).toBe('15,000,000 understanding');
    expect(costText(price({ understanding: 15_000_000 }), true)).toBe('15M understanding');
    expect(costText(price({ understanding: 15_000_001 }))).toBe('about 15M understanding');
    expect(costText(price({ understanding: 356_064 }), true)).toBe('about 356K understanding');
  });

  it('is free when nothing is charged', () => {
    expect(costText(price({}))).toBe('Free');
  });
});

describe('authored prices', () => {
  it('are all still exact: none is long enough to be approximated', () => {
    const authored = [
      ...[...CONTENT.nodes.values()].map((node) => [node.id, node.cost] as const),
      ...[...CONTENT.repeatables.values()].map((rep) => [rep.id, rep.baseCost] as const),
      ...[...CONTENT.actions.values()].map((action) => [action.id, action.cost] as const),
      ...CONTENT.dilemmas.flatMap((dilemma) => dilemma.choices.map((choice) => [dilemma.id + '/' + choice.id, choice.cost] as const)),
    ];
    expect(authored.length).toBeGreaterThan(200);
    const approximated = authored.flatMap(([id, cost]) => (['FLOP', 'CYCLE'] as const)
      .map((unit) => id + ': ' + costText({ storage: 0, ...cost }, false, unit)).filter((text) => text.includes('about')));
    expect(approximated).toEqual([]);
  });
});

describe('quantityPrice', () => {
  it('is the exact figure while that is under 10,000 of its unit, else the readout marked as approximate', () => {
    expect(quantityPrice('compute', 45e12)).toBe('45 TFLOP');
    expect(quantityPrice('compute', 40_951_971_675_010)).toBe('about 41 TFLOP');
    expect(quantityPrice('compute', -40_951_971_675_010)).toBe('about -41 TFLOP');
    expect(quantityPrice('money', 10_000)).toBe('$10K');
    expect(quantityPrice('money', 12_345)).toBe('about $12.3K');
    expect(quantityPrice('power', 24_412_345)).toBe('about 24.4 MW');
    expect(quantityPrice('compute', Number.POSITIVE_INFINITY)).toBe('Infinity FLOP');
    // Past the largest step of a scale there is no larger unit to read in, so an exact figure stays exact.
    expect(quantityPrice('cycles', 16_000e12)).toBe('16,000T cycles');
    expect(quantityPrice('money', 16_000e12)).toBe('$16,000T');
    expect(quantityPrice('compute', 16_000e30)).toBe('16,000 QFLOP');
  });
});

/** A figure grouped past six digits ("40,951,971"): what the report showed. */
const LONG = /\d,\d{3},\d{3}/;

describe('an upgrade card deep into its track', () => {
  setupM4Tests();

  it('never prints a long figure for its price or its shortfall', async () => {
    const base = m4State('phase-1-widgets');
    const rep = [...CONTENT.repeatables.values()].find((item) => item.kind === 'UPGRADE' && item.phaseId === base.currentPhase
      && item.baseCost.cycles > 0 && item.maxLevel > 25 && meetsRequirements(base, item.requirements, CONTENT));
    if (!rep) throw new Error('Missing a compute-priced upgrade track in the fixture phase');
    // Level 25 of the track, holding nothing: a compounded price and a shortfall of the same size.
    const state = { ...base, cycles: 0, levels: { ...base.levels, [rep.id]: 25 } };
    // The fixture is the defect's shape: the old exact rule writes this price with a long figure.
    expect(quantityExact('compute', repeatablePrice(state, rep, CONTENT).cycles)).toMatch(LONG);
    const view = await mountState(state);
    const card = view.find('rep-' + rep.id);
    if (!card) throw new Error('The upgrade card is not shown');
    const cost = view.find('rep-' + rep.id + '-cost')?.textContent ?? '';
    expect(cost).toMatch(/^Cost: about [\d.]{1,4} [kMGTPEZY]?FLOP$/);
    const shortfall = [...card.querySelectorAll('[aria-label^="Short by"]')].map((line) => line.textContent + ' | ' + (line.getAttribute('aria-label') ?? ''));
    expect(shortfall).toHaveLength(1);
    expect(card.textContent).not.toMatch(LONG);
    expect(shortfall[0]).not.toMatch(LONG);
  });
});
