/** Forecasts use the live net balance and report when waiting cannot fund a purchase. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { acknowledgeStoryNotice, affordabilitySeconds, type GameState } from '../src/engine';
import { fresh, must } from './helpers';

const price = { cycles: 20, understanding: 30, capital: 40, memory: 0, storage: 0 };
const start = fresh();
const producing = { ...start, cycles: 10, understanding: 10, capital: 10,
  rates: { ...start.rates, cyclesPerSec: 2, understandingPerSec: 5, capitalPerSec: 3 } };

describe('live affordability forecast', () => {
  it('waits for the last independently accumulating resource', () => {
    expect(affordabilitySeconds(producing, price, CONTENT)).toBe(10);
    expect(affordabilitySeconds({ ...producing, cycles: 20, understanding: 30, capital: 40 }, price, CONTENT)).toBe(0);
  });

  it('does not forecast frozen decisions or capacity shortfalls', () => {
    expect(affordabilitySeconds({ ...producing, activeDilemmaId: 'example' }, price, CONTENT)).toBeNull();
    expect(affordabilitySeconds(producing, { ...price, memory: start.memoryCap + 1 }, CONTENT)).toBeNull();
    expect(affordabilitySeconds(producing, { ...price, storage: start.storageCap + 1 }, CONTENT)).toBeNull();
  });

  it('withholds a forecast until the player acknowledges the outcome', () => {
    const waiting: GameState = { ...producing, storyNotices: { phase: null,
      outcome: { dilemmaId: 'resolved', choiceId: 'chosen', sourceIteration: 1, logSeq: 1, text: 'Read this outcome.' } } };
    expect(affordabilitySeconds(waiting, price, CONTENT)).toBeNull();
    expect(affordabilitySeconds(must(acknowledgeStoryNotice(waiting, 'outcome')), price, CONTENT)).toBe(10);
  });

  it('rules out a negative margin and a balance that will be spent on upkeep first', () => {
    const balances = { ...producing, capital: 41, rates: { ...producing.rates, capitalPerSec: -2 } };
    expect(affordabilitySeconds(balances, price, CONTENT)).toBeNull();
    expect(affordabilitySeconds({ ...balances, capital: 100 }, price, CONTENT)).toBe(5);
    expect(affordabilitySeconds({ ...balances, capital: 1 }, price, CONTENT)).toBeNull();
  });

  it('does not project understanding past a compute brownout', () => {
    const draining = { ...producing, rates: { ...producing.rates, cyclesPerSec: -3 } };
    expect(affordabilitySeconds(draining, { ...price, cycles: 0, capital: 0 }, CONTENT)).toBeNull();
  });
});
