// @vitest-environment happy-dom
/**
 * A price that has no short exact form reads at its size (#652). Reported from a live run of 008bd9ec: a compounded
 * upgrade price read "Cost: 40,951,971,675.01 kFLOP" under a header reading "96.8 TFLOP". The exact rule
 * (vote-1795228570236-gzx0uif) still holds wherever the exact figure is short; expected strings here are the
 * report's own figures worked by hand, not the formatter's output.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { canAfford, ceilSignificant3, choiceCost, costShortfall, LONG_FIGURE, longCount, meetsRequirements, quantityExact, quantityPrice, repeatablePrice } from '../src/engine';
import { costText, groupDigits, progressionPriceText } from '../src/ui/format';
import { m4State, mountState, setupM4Tests } from './ui-m4-helpers';

const price = (part: Partial<Record<'cycles' | 'understanding' | 'memory' | 'storage' | 'capital', number>>) =>
  ({ cycles: 0, understanding: 0, memory: 0, storage: 0, capital: 0, ...part });

describe('a price with no short exact form', () => {
  it.each([
    // The three figures in the report, in base FLOP.
    [40_951_971_675_010, 'about 41 TFLOP'],
    [3_493_878_547_811_056e6, 'about 3.5 ZFLOP'],
    [176_085_982_353_647, 'about 177 TFLOP'],
    [15_000_001, 'about 15.1 MFLOP'],
  ])('reads %s FLOP as "%s"', (flop, expected) => {
    expect(costText(price({ cycles: flop }))).toBe(expected);
  });

  it('keeps every exact figure under 10,000 of its unit exact, as the vote decided', () => {
    expect(costText(price({ cycles: 45e12, memory: 256 * 1024 ** 2, capital: 400e6 }))).toBe('45 TFLOP · 256 MB RAM · $400M');
    expect(costText(price({ cycles: 2_645e9 }))).toBe('2,645 GFLOP');
    expect(costText(price({ cycles: 3_041.75e9 }))).toBe('3,041.75 GFLOP');
    expect(costText(price({ memory: 6608 * 1024 ** 2 }))).toBe('6,608 MB RAM');
    expect(costText(price({ memory: 353.5 * 1024 ** 2 }))).toBe('353.5 MB RAM');
    expect(costText(price({ cycles: 9_999, capital: 9_999 }))).toBe('9,999 FLOP · $9,999');
  });

  it('scales money, memory and storage the same way', () => {
    expect(costText(price({ capital: 1_250_001 }))).toBe('about $1.26M');
    expect(costText(price({ capital: 3_493_878_547 }))).toBe('about $3.5B');
    expect(costText(price({ memory: 40_951_971_675 }))).toBe('about 38.2 GB RAM');
    expect(progressionPriceText(price({ cycles: 15_000_001, storage: 40_951_971_675 })))
      .toBe('Spend about 15.1 MFLOP. Reserve about 38.2 GB storage.');
  });

  it('keeps guest cycles whole under a million (#526) and scales them past it', () => {
    expect(costText(price({ cycles: 22_913 }), false, 'CYCLE')).toBe('22,913 cycles');
    expect(costText(price({ cycles: 1_234_567 }), false, 'CYCLE')).toBe('about 1.24M cycles');
  });

  it('scales understanding, which has no unit, once it cannot abbreviate exactly', () => {
    expect(costText(price({ understanding: 9_999 }))).toBe('9,999 understanding');
    // An authored round figure is unchanged: full on desktop, abbreviated on the phone (#404).
    expect(costText(price({ understanding: 15_000_000 }))).toBe('15,000,000 understanding');
    expect(costText(price({ understanding: 15_000_000 }), true)).toBe('15M understanding');
    expect(costText(price({ understanding: 15_000_001 }))).toBe('about 15.1M understanding');
    expect(costText(price({ understanding: 356_064 }), true)).toBe('about 357K understanding');
  });

  it('decides understanding by the size of its exact figure, as every other part is decided', () => {
    // Exact in thousands (10.05K), so never marked approximate; the abbreviation is no shorter, so it stays in full.
    expect(costText(price({ understanding: 10_050 }))).toBe('10,050 understanding');
    expect(costText(price({ understanding: 10_050 }), true)).toBe('10,050 understanding');
    // As 12,345 FLOP is: not exact in two decimals of a thousand, so five digits in full is long.
    expect(costText(price({ understanding: 12_345 }))).toBe('about 12.4K understanding');
    expect(costText(price({ cycles: 12_345 }))).toBe('about 12.4 kFLOP');
    expect(costText(price({ cycles: 10_050 }))).toBe('10.05 kFLOP');
    // Exact only as 68,343.75K: a figure that long reads at its size beside parts that do
    // (rep_p5_orbital_compute_tranches at level 6, reviewer F's case).
    expect(costText(price({ cycles: 68.3e24 + 1e12, understanding: 68_343_750, capital: 34_171_875_000_001 })))
      .toBe('about 68.4 YFLOP · about 68.4M understanding · about $34.2T');
    expect(costText(price({ understanding: 68_343_750 }), true)).toBe('about 68.4M understanding');
    // Exact in millions with a short figure: unchanged at both widths.
    expect(costText(price({ understanding: 68_340_000 }))).toBe('68,340,000 understanding');
    expect(costText(price({ understanding: 68_340_000 }), true)).toBe('68.34M understanding');
    expect(longCount(9_999)).toBe(false);
    expect(longCount(10_000)).toBe(false);
    expect(longCount(10_001)).toBe(true);
    expect(longCount(10_000_000)).toBe(false);
    // Exact at the largest step: nothing above it to read in.
    expect(longCount(16_000e18)).toBe(false);
  });

  it('rounds an approximated part up, so the shown price is never under the charge', () => {
    // 41.049 TFLOP to the nearest three digits is 41.0; shown as that, a balance of 41.04 would look enough.
    expect(costText(price({ cycles: 41.049e12 }))).toBe('about 41.1 TFLOP');
    expect(costText(price({ cycles: 40_951_971_675_010 }))).toBe('about 41 TFLOP');
    expect(costText(price({ cycles: 999_500_000_001 }))).toBe('about 1 TFLOP');
    expect(costText(price({ capital: 999_999_999_999 }))).toBe('about $1T');
    expect(costText(price({ understanding: 99_950_001 }))).toBe('about 100M understanding');
    // Measured over a spread of compounded prices: never under, and under 1% over (the worst case is a figure just
    // past 1.00, shown as 1.01).
    let under = 0, worst = 0;
    for (let level = 0; level < 4000; level += 1) {
      const charged = Math.ceil(1_234_567 * 1.0173 ** level);
      const shown = costText(price({ cycles: charged }));
      if (!shown.startsWith('about ')) continue;
      const [, figure = '', prefix = ''] = /^about ([\d.]+) ([kMGTPEZYRQ]?)FLOP$/.exec(shown) ?? [];
      const value = Number(figure) * 10 ** (3 * ' kMGTPEZYRQ'.indexOf(prefix));
      if (value < charged * (1 - 1e-12)) under += 1;
      worst = Math.max(worst, value / charged - 1);
    }
    expect(under).toBe(0);
    expect(worst).toBeGreaterThan(0.005);
    expect(worst).toBeLessThan(0.01);
  });

  it('leaves the button and the shortfall to say what a balance just under the price lacks', () => {
    const cost = price({ cycles: 41.049e12 });
    const state = { ...m4State('phase-1-widgets'), cycles: 41.04e12, understanding: 1e12, capital: 1e15 };
    expect(canAfford(state, cost, CONTENT)).toBe(false);
    expect(costText(costShortfall(state, cost, CONTENT))).toBe('9 GFLOP');
    expect(canAfford({ ...state, cycles: 41.1e12 }, cost, CONTENT)).toBe(true);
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
      .map((unit) => id + ': ' + costText(cost, false, unit)).filter((text) => text.includes('about')));
    expect(approximated).toEqual([]);
  });
});

describe('ceilSignificant3', () => {
  it('raises to the next three-digit figure and leaves a three-digit figure alone', () => {
    expect(ceilSignificant3(41.049e12)).toBeCloseTo(41.1e12, -6);
    expect(ceilSignificant3(41e12)).toBe(41e12);
    expect(ceilSignificant3(0.1 + 0.2)).toBeCloseTo(0.3, 12);
    expect(ceilSignificant3(999.01)).toBe(1000);
    expect(ceilSignificant3(-41.049)).toBeCloseTo(-41.1, 9);
    expect(ceilSignificant3(0)).toBe(0);
    expect(ceilSignificant3(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('rounding up across a binary unit step', () => {
  const GB = 1024 ** 3;
  /** What a shown byte figure is worth: "about 0.976 TB" -> bytes. */
  const shownBytes = (text: string): number => {
    const [, figure = '', prefix = ''] = /^about ([\d.]+) ([KMGTPEZY]?)B$/.exec(text) ?? [];
    return Number(figure) * 1024 ** ' KMGTPEZY'.indexOf(prefix);
  };

  it('never reads under the charge in the band just past 999 of a unit (reviewer E, 999.29 GB)', () => {
    // 999.29 GB raised to three digits is 1000 GB, which is written in TB; it must not come back as "999 GB".
    expect(quantityPrice('memory', 1_072_980_652_909)).toBe('about 0.976 TB');
    expect(progressionPriceText(price({ memory: 1_072_980_652_909 }))).toBe('No resources spent. Reserve about 0.976 TB RAM.');
    expect(progressionPriceText(price({ storage: 1_072_980_652_909 }))).toBe('No resources spent. Reserve about 0.976 TB storage.');
    // The band's edges, in GB: up to 999 stays in GB; just past it, and up to the unit's own 1024, reads in TB.
    expect(quantityPrice('memory', 998.5 * GB + 1)).toBe('about 999 GB');
    expect(quantityPrice('memory', 999 * GB + 1)).toBe('about 0.976 TB');
    expect(quantityPrice('memory', Math.floor(999.42 * GB) + 1)).toBe('about 0.976 TB');
    expect(quantityPrice('memory', Math.floor(999.5 * GB) + 1)).toBe('about 0.977 TB');
    expect(quantityPrice('memory', 1023.9 * GB + 1)).toBe('about 1 TB');
    expect(quantityPrice('memory', 1024 * GB + 1)).toBe('about 1.01 TB');
  });

  it('holds on every binary step, the ladder top included', () => {
    let under = 0, worst = 0, checked = 0;
    for (let power = 1; power <= 8; power += 1) {
      for (let figure = 990; figure < 1030; figure += 0.07) {
        // Past 2^53 a double cannot hold an odd byte, so the long figure comes from the fraction instead.
        const charged = Math.floor(figure * 1024 ** power) + (power < 5 ? 1 : 0);
        const text = quantityPrice('memory', charged);
        if (!text.startsWith('about ')) continue;
        const shown = shownBytes(text);
        checked += 1;
        if (shown < charged * (1 - 1e-12)) under += 1;
        worst = Math.max(worst, shown / charged - 1);
      }
    }
    expect(checked).toBeGreaterThan(3000);
    expect(under).toBe(0);
    expect(worst).toBeLessThan(0.01);
    // Past the largest unit there is nowhere to step: the figure is raised in YB.
    expect(quantityPrice('memory', 999.291 * 1024 ** 8)).toBe('about 1000 YB');
    expect(quantityPrice('compute', 999.291e30)).toBe('about 1000 QFLOP');
  });

  it('crosses a decimal step the same way', () => {
    expect(quantityPrice('compute', 999_290_000_001)).toBe('about 1 TFLOP');
    expect(quantityPrice('compute', 999_000_000_001)).toBe('about 1 TFLOP');
    expect(quantityPrice('compute', 998_500_000_001)).toBe('about 999 GFLOP');
    expect(quantityPrice('money', 999_290_000_001)).toBe('about $1T');
    expect(quantityPrice('cycles', 999_290_001)).toBe('about 1G cycles');
  });
});

describe('prices carried into a later phase (#494)', () => {
  it('stay exact: no dilemma choice is approximated in its own phase or any later one', () => {
    const state = m4State('phase-1-widgets');
    const carried = CONTENT.dilemmas.flatMap((dilemma) => CONTENT.phases.filter((phase) => phase.phaseId >= dilemma.phaseId)
      .flatMap((phase) => dilemma.choices.map((choice) => dilemma.id + '/' + choice.id + '@' + String(phase.phaseId) + ': '
        + costText(choiceCost({ ...state, currentPhase: phase.phaseId }, dilemma, choice, CONTENT)))));
    expect(carried.length).toBeGreaterThan(400);
    expect(carried.filter((text) => text.includes('about'))).toEqual([]);
  });
});

describe('quantityPrice', () => {
  it('is the exact figure while that is under 10,000 of its unit, else the readout marked as approximate', () => {
    expect(quantityPrice('compute', 45e12)).toBe('45 TFLOP');
    expect(quantityPrice('compute', 40_951_971_675_010)).toBe('about 41 TFLOP');
    expect(quantityPrice('compute', -40_951_971_675_010)).toBe('about -41 TFLOP');
    expect(quantityPrice('money', 10_000)).toBe('$10K');
    expect(quantityPrice('money', 12_345)).toBe('about $12.4K');
    expect(quantityPrice('power', 24_412_345)).toBe('about 24.5 MW');
    // The boundary is the scheme's: under 10,000 in full, 10,000 itself is long (reviewer F's surviving mutation).
    expect(quantityPrice('memory', 9_999 * 1024)).toBe('9,999 KB');
    expect(quantityPrice('memory', 10_000 * 1024)).toBe('about 9.77 MB');
    // Raised in the unit shown: 1,009.9 KB is 0.98623 MB, never "0.986 MB".
    expect(quantityPrice('memory', Math.round(1009.9 * 1024) * 1024 + 1)).toBe('about 0.987 GB');
    expect(quantityPrice('compute', 9_999.99e9)).toBe('9,999.99 GFLOP');
    expect(LONG_FIGURE).toBe(10_000);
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

  it('reads every part of a late track at its size, understanding included, in text and accessible name', async () => {
    const base = m4State('transcendence-ready');
    const rep = [...CONTENT.repeatables.values()].find((item) => item.phaseId === base.currentPhase && item.baseCost.cycles > 0
      && item.baseCost.understanding > 0 && item.maxLevel > 6 && meetsRequirements(base, item.requirements, CONTENT));
    if (!rep) throw new Error('Missing a track priced in compute and understanding in the fixture phase');
    const state = { ...base, cycles: 0, understanding: 0, capital: 0, levels: { ...base.levels, [rep.id]: 6 } };
    // The fixture is the reviewers' case: the charged understanding has no short exact form.
    expect(groupDigits(repeatablePrice(state, rep, CONTENT).understanding)).toMatch(LONG);
    const view = await mountState(state);
    for (const tab of ['tab-NETWORK', 'tab-CORP']) if (view.find('rep-' + rep.id) === null && view.find(tab) !== null) view.click(tab);
    const card = view.find('rep-' + rep.id);
    if (!card) throw new Error('The upgrade card is not shown');
    expect(view.find('rep-' + rep.id + '-cost')?.textContent).toMatch(/about [\d.]{1,4}[KMBTPE] understanding/);
    const hint = card.querySelector('[aria-label^="Short by"]');
    expect(hint?.getAttribute('aria-label')).toMatch(/^Short by about .* · about [\d.]{1,4}[KMBTPE] understanding/);
    expect(hint?.textContent).toMatch(/^Short by about /);
    expect(card.textContent).not.toMatch(LONG);
    expect(hint?.getAttribute('aria-label')).not.toMatch(LONG);
  });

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
