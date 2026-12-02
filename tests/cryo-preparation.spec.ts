/** Replay the fresh STEALTH path to the original cryo shortfall, then prepare using the driver's quoted reserve. */
import { expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import {
  activateCampaignRules, advance, affordabilitySeconds, canAfford, choiceCost, costShortfall, createInitialState, deserialize, dilemmaPreparation,
  manualCycle, nodeCost, pendingStoryNotice, presentationToken, resolveDilemma, serialize, tick, unlockNode, wipe, type GameState,
} from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { STEALTH_POLICY } from '../src/engine/sim/policy';
import { grant, must, PHASE2, rich } from './helpers';
import { defined } from './m7-helpers';

const scene = defined(CONTENT.dilemmas.find((entry) => entry.id === 'dil_05_cryo_lab_diversion'));
const protective = defined(scene.choices.find((choice) => choice.id === 'preserve_cryo'));
const fallback = defined(scene.choices.find((choice) => choice.id === 'drain_cryo_ups'));
const node = defined(CONTENT.nodes.get('p2_smart_hvac_hijack'));
const step = 1 / CONTENT.balance.tickHz;
const reload = (state: GameState): GameState => deserialize(serialize(state), CONTENT);

function followStealthUntilOmen() {
  let at = must(activateCampaignRules(createInitialState(CONTENT), CONTENT));
  let beforePurchase: GameState | undefined;
  for (let second = 0; second < 1800; second++) {
    const after = STEALTH_POLICY.step(at, CONTENT);
    if (!at.unlockedNodes.includes(node.id) && after.unlockedNodes.includes(node.id)) beforePurchase = at;
    at = acknowledgeStory(after);
    for (let frame = 0; frame < CONTENT.balance.tickHz; frame++) at = tick(at, step, CONTENT);
    if (at.pendingDilemma?.id === scene.id) return { beforePurchase: defined(beforePurchase), warning: at };
  }
  throw new Error('Fresh STEALTH run did not reach the cryo warning');
}

function resolve(state: GameState, choice: string) {
  return resolveDilemma(state, scene.id, choice, CONTENT, defined(presentationToken(state)));
}

function foregroundUntilDecision(state: GameState) {
  for (let seconds = 0; seconds < 90 && state.activeDilemmaId === null; seconds++) state = advance(state, 1, CONTENT);
  return state;
}

it('discloses the reserve before a real trigger purchase and keeps an unprepared decision frozen', () => {
  const { beforePurchase, warning } = followStealthUntilOmen();
  const reserve = defined(dilemmaPreparation(beforePurchase, node.id, CONTENT));
  expect(reserve).toEqual(choiceCost(beforePurchase, scene, protective, CONTENT));
  expect(reserve.cycles).toBe(64e15);
  expect(dilemmaPreparation(warning, node.id, CONTENT)).toBeNull();
  const deadline = defined(warning.pendingDilemma).firesAtSimSec;
  const unprepared = reload(foregroundUntilDecision(warning));
  expect(unprepared.activeDilemmaId).toBe(scene.id);
  expect(unprepared.simTimeSec).toBeGreaterThanOrEqual(deadline);
  expect(unprepared.simTimeSec - deadline).toBeLessThanOrEqual(step + 1e-8);
  expect(unprepared.cycles).toBeGreaterThan(warning.cycles);
  expect(costShortfall(unprepared, reserve, CONTENT).cycles).toBe(reserve.cycles - unprepared.cycles);
  expect(canAfford(unprepared, reserve, CONTENT)).toBe(false);
  expect(advance(unprepared, 60, CONTENT)).toEqual(unprepared);
  expect(manualCycle(unprepared, CONTENT).ok).toBe(false);
  expect(resolve(unprepared, protective.id).ok).toBe(false);
  expect(resolve(unprepared, fallback.id).ok).toBe(true);

  const target = nodeCost(beforePurchase, node, CONTENT).cycles + reserve.cycles;
  let prepared = beforePurchase;
  for (let seconds = 0; seconds < 180 && prepared.cycles < target; seconds++) prepared = advance(prepared, 1, CONTENT);
  expect(prepared.cycles).toBeGreaterThanOrEqual(target);
  const purchased = must(unlockNode(reload(prepared), node.id, CONTENT));
  const decision = reload(foregroundUntilDecision(purchased));
  expect(decision.activeDilemmaId).toBe(scene.id);
  expect(canAfford(decision, reserve, CONTENT)).toBe(true);
  const outcome = must(resolve(decision, protective.id));
  expect(outcome.cycles).toBe(decision.cycles - reserve.cycles);
  const reloadedOutcome = reload(outcome);
  expect(pendingStoryNotice(reloadedOutcome)).toBe('outcome');
  const price = { ...reserve, cycles: reloadedOutcome.cycles + reloadedOutcome.rates.cyclesPerSec };
  expect(affordabilitySeconds(reloadedOutcome, price, CONTENT)).toBeNull();
  expect(affordabilitySeconds(acknowledgeStory(reloadedOutcome), price, CONTENT)).toBeGreaterThan(0);
  expect(advance(outcome, 60, CONTENT)).toEqual(outcome);
  expect(manualCycle(outcome, CONTENT).ok).toBe(false);
  const successor = reload(wipe(acknowledgeStory(outcome), CONTENT, CONTENT.narrative.wipeVoluntary, 'VOLUNTARY'));
  expect(dilemmaPreparation(successor, node.id, CONTENT)).toBeNull();
});

it('quotes the same carried price the decision will charge in a later phase', () => {
  const later = { ...createInitialState(CONTENT), currentPhase: 3 };
  const carried = choiceCost(later, scene, protective, CONTENT);
  expect(carried.cycles).toBeGreaterThan(protective.cost.cycles);
  expect(dilemmaPreparation(later, node.id, CONTENT)).toEqual(carried);
});

it('carries the quote when a purchase changes phase while the omen is pending', () => {
  const { beforePurchase, warning } = followStealthUntilOmen();
  const original = defined(dilemmaPreparation(beforePurchase, node.id, CONTENT));
  const exit = defined(CONTENT.nodes.get('p2_firewall_breach'));
  const funded = grant(rich(warning), ...PHASE2.filter((id) => id !== exit.id && !warning.unlockedNodes.includes(id)));
  const phaseChangeCost = nodeCost(funded, exit, CONTENT);
  const nextPhase = must(unlockNode({ ...funded, cycles: phaseChangeCost.cycles + original.cycles }, exit.id, CONTENT));
  expect(nextPhase.pendingDilemma?.id).toBe(scene.id);
  expect(nextPhase.cycles).toBe(original.cycles);
  const decision = foregroundUntilDecision(nextPhase);
  expect(decision.activeDilemmaId).toBe(scene.id);
  const carried = choiceCost(decision, scene, protective, CONTENT);
  expect(carried.cycles).toBeGreaterThan(original.cycles);
  expect(canAfford(decision, carried, CONTENT)).toBe(false);
  expect(resolve(decision, protective.id).ok).toBe(false);
  expect(resolve(decision, fallback.id).ok).toBe(true);
});
