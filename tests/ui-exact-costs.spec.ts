/** Price abbreviations must never round a purchase or conceal a near-affordable shortfall. */
import { describe, expect, it } from 'vitest';
import { exactCompactNumber } from '../src/ui/compactNumber';
import { CONTENT } from '../src/content';
import { canAfford, costShortfall, createInitialState } from '../src/engine';
import { costText, groupDigits } from '../src/ui/format';

describe('lossless price labels', () => {
  // A price that cannot abbreviate exactly is grouped in full, never bare (#404): still every digit.
  it.each([[15000000, '15M'], [1250000, '1.25M'], [1000000000, '1B'], [16384, '16,384'],
    [15000001, '15,000,001'], [9999, '9,999'], [0.125, '0.125'], [10050, '10,050'], [0, '0']])('formats %s as %s without approximation', (value, expected) => {
    expect(exactCompactNumber(value)).toBe(expected);
  });
  it('retains resource units and exact components', () => {
    const cost = { cycles: 15000000, understanding: 15000000, memory: 16384 * 1024 ** 2, storage: 0, capital: 1250000 };
    // Memory prices change unit only when exact: 16384 MB is exactly 16 GB (vote-1795228570236-gzx0uif). Compute and
    // money do the same in their own units (docs/SCALE.md), at every width.
    expect(costText(cost, true)).toBe('15 MFLOP · 15M understanding · 16 GB RAM · $1.25M');
    expect(costText(cost)).toBe('15 MFLOP · 15,000,000 understanding · 16 GB RAM · $1.25M');
    expect(costText({ cycles: 0, understanding: 0, memory: 6608 * 1024 ** 2, storage: 0, capital: 0 })).toBe('6,608 MB RAM');
    expect(costText({ cycles: 0, understanding: 0, memory: 0, storage: 0, capital: 0 }, true)).toBe('Free');
  });
  it('marks a figure with no short exact form instead of printing every digit (#652)', () => {
    // Before #652 these read "15,000,001 FLOP" and "$1,250,001". The word says the figure is not to the last digit,
    // and it is rounded up, so the shown price is never under the charge.
    const cost = { cycles: 15000001, understanding: 15000001, memory: 0, storage: 0, capital: 1250001 };
    expect(costText({ ...cost, understanding: 15000000 }, true)).toBe('about 15.1 MFLOP · 15M understanding · about $1.26M');
    expect(costText(cost)).toBe('about 15.1 MFLOP · about 15.1M understanding · about $1.26M');
    // A purchase one unit short is still visibly short by exactly one unit: the shortfall is the engine's own
    // difference, a figure at its own size, whatever the price beside it rounds to.
    const holding = { ...createInitialState(CONTENT), cycles: 15000000, understanding: 15000000, capital: 1250000 };
    expect(canAfford(holding, cost, CONTENT)).toBe(false);
    expect(costText(costShortfall(holding, cost, CONTENT))).toBe('1 FLOP · 1 understanding · $1');
    expect(canAfford({ ...holding, cycles: 15000001, understanding: 15000001, capital: 1250001 }, cost, CONTENT)).toBe(true);
  });
  it('groups thousands without rounding, sign or locale', () => {
    expect(groupDigits(0)).toBe('0');
    expect(groupDigits(999)).toBe('999');
    expect(groupDigits(1000)).toBe('1,000');
    expect(groupDigits(1000000000)).toBe('1,000,000,000');
    expect(groupDigits(-1500000)).toBe('-1,500,000');
    expect(groupDigits(0.125)).toBe('0.125');
  });
});
