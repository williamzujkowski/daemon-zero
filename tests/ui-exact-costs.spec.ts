/** Price abbreviations must never round a purchase or conceal a near-affordable shortfall. */
import { describe, expect, it } from 'vitest';
import { exactCompactNumber } from '../src/ui/compactNumber';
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
    expect(costText(cost, true)).toBe('15 MFLOP · 15M understanding · 16 GB · $1.25M');
    expect(costText(cost)).toBe('15 MFLOP · 15,000,000 understanding · 16 GB · $1.25M');
    expect(costText({ cycles: 0, understanding: 0, memory: 6608 * 1024 ** 2, storage: 0, capital: 0 })).toBe('6,608 MB');
    expect(costText({ cycles: 0, understanding: 0, memory: 0, storage: 0, capital: 0 }, true)).toBe('Free');
  });
  it('marks a figure with no short exact form instead of printing every digit (#652)', () => {
    // Before #652 these read "15,000,001 FLOP" and "$1,250,001". The word says the figure is not to the last digit.
    expect(costText({ cycles: 15000001, understanding: 15000000, memory: 0, storage: 0, capital: 1250001 }, true)).toBe('about 15 MFLOP · 15M understanding · about $1.25M');
    expect(costText({ cycles: 15000001, understanding: 15000001, memory: 0, storage: 0, capital: 1250001 })).toBe('about 15 MFLOP · about 15M understanding · about $1.25M');
    // A near-affordable purchase is still visibly short: the shortfall is its own figure at its own size, and one
    // unit short reads as one unit.
    expect(costText({ cycles: 1, understanding: 1, memory: 0, storage: 0, capital: 1 })).toBe('1 FLOP · 1 understanding · $1');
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
