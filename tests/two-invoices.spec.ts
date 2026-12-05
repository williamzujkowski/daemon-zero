/** The charged lot bypasses the published hold only on the documented independent line. */
import { beforeAll, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { advance, buyRepeatable, exportSave, importSave, lotCanCommission, lotDelay, manageLot, presentationToken,
  resolveDilemma, unlockNode, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { IDLE_POLICY } from '../src/engine/sim/idlePolicy';
import { campaignMoment } from './e2e/atlas/campaignSaves';
import { must } from './helpers';

const reg = CONTENT;
const config = reg.lot;
if (!config) throw new Error('missing lot');
const { scene, normalBuy, holding, shared, independent, withdraw } = config;

let observed: GameState;
beforeAll(() => { observed = campaignMoment('phase-4-mid'); }, 60_000);

function base(): GameState {
  const funded = { ...observed, capital: 696e6 };
  return (funded.levels[normalBuy] ?? 0) > 0 ? funded : must(buyRepeatable(funded, normalBuy, reg));
}

function offered(s: GameState): GameState {
  let game = must(manageLot(s, 'terms', reg));
  for (let i = 0; i < 180 && game.activeDilemmaId !== scene.id; i++) {
    game = game.activeDilemmaId === null ? advance(game, 1, reg) : acknowledgeStory(IDLE_POLICY.step(game, reg));
  }
  expect(game.activeDilemmaId).toBe(scene.id);
  return game;
}

function choose(s: GameState, choice: string): GameState {
  const presentation = presentationToken(s);
  if (presentation === null) throw new Error('missing lot choice');
  return acknowledgeStory(must(resolveDilemma(s, scene.id, choice, reg, presentation)));
}

it('traces the real 25/75-second hold without losing the ordinary vendor or paying on inspection', () => {
  const start = base();
  const trace = must(manageLot(start, 'trace', reg));
  expect(trace.capital).toBe(start.capital);
  expect(lotDelay(trace, reg, shared)).toBe(15);
  const knownHold = { ...trace, lotOrder: { elapsedSec: 12, requestedTerms: false, paid: null } };
  expect(lotDelay(knownHold, reg, shared)).toBe(63);
  expect(lotDelay(knownHold, reg, independent)).toBe(30);
  const current = offered(knownHold);
  const cancelled = choose(current, withdraw);
  expect(cancelled.capital).toBe(current.capital);
  expect(cancelled.lotOrder?.paid).toBeNull();
  expect(unlockNode(cancelled, holding, reg)).toMatchObject({ ok: false, state: cancelled });
});

it('pays for and commissions one actual imported lot after a foreground release', () => {
  const trace = must(manageLot(base(), 'trace', reg));
  const current = offered(trace);
  const paid = choose(current, independent);
  expect(current.capital - paid.capital).toBe(285e6);
  expect(paid.unlockedNodes).not.toContain(holding);
  expect(lotCanCommission(paid, reg)).toBe(false);
  let later = importSave(exportSave(paid), reg);
  for (let i = 0; i < 150 && !lotCanCommission(later, reg); i++) {
    later = later.activeDilemmaId === null ? advance(later, 1, reg) : acknowledgeStory(IDLE_POLICY.step(later, reg));
  }
  const commissioned = must(unlockNode(later, holding, reg));
  expect(commissioned.capital).toBe(later.capital);
  expect(commissioned.unlockedNodes).toContain(holding);
  expect(commissioned.lotOrder?.paid?.commissioned).toBe(true);
  expect(unlockNode(commissioned, holding, reg)).toMatchObject({ ok: false, state: commissioned });
});
