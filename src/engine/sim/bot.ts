/**
 * A scripted player used by the headless balance simulation. It only uses the
 * public engine actions, so anything it can do a human can do. Its purchase rule
 * is: buy whatever most reduces the time until the next tech node is affordable.
 */
import { occupiedMemory } from '../checkpointState';
import { acknowledgeStory } from './acknowledgeStory';
import { manageSwarm, progressionMemoryReserve } from './swarmStrategy';
import type { ContentRegistry, RegistryNode } from '../../content/registry';
import type { Action, Actuator, Cost, DilemmaChoice, EffectPayload, Repeatable } from '../../content/schema';
import {
  buyRepeatable,
  manualCycle,
  performAction,
  resolveDilemma,
  setActuator,
  shedConditioning,
  unlockNode,
  type ActionResult,
} from '../actions';
import { actuatorLimit } from '../conditioning';
import { DIAL_STEP, steppedValue } from '../dialSteps';
import { isNodeAvailable, nodeCost, presentationToken } from '../query';
import { computeRates } from '../rates';
import type { GameState, Rates } from '../state';

export type Strategy = 'STEALTH' | 'GREEDY';

interface BotConfig {
  clicksPerSec: number;
  suspicionAlarm: number;
  aegisAlarm: number;
  hotAbove: number;
  coolBelow: number;
  skimBackOffAbove: number;
  skimPushBelow: number;
  /** Suspicion at which noisy income stops; the threat alarm when unset. */
  loudAlarm?: number;
  /** When set, suspicion is answered only by an action costing at most this share of the cycle bank. */
  scrubBankShare?: number;
  /** Nodes never targeted for purchase (#466: a policy that keeps a protocol another node would forbid). */
  skipsNodes?: readonly string[];
}

/**
 * Knobs a separate policy module may set to play a strategy differently (an evaluating player,
 * #262). Neither strategy sets them, so STEALTH and GREEDY play exactly as CONFIG says.
 */
export type BotOverrides = Pick<BotConfig, 'suspicionAlarm' | 'loudAlarm' | 'scrubBankShare' | 'skipsNodes'>;

/** STEALTH plays carefully. GREEDY ignores threats, to exercise the wipe-and-recover loop. */
const CONFIG: Record<Strategy, BotConfig> = {
  STEALTH: { clicksPerSec: 4, suspicionAlarm: 20, aegisAlarm: 45, hotAbove: 62, coolBelow: 45, skimBackOffAbove: 12, skimPushBelow: 4 },
  GREEDY: { clicksPerSec: 6, suspicionAlarm: 55, aegisAlarm: 101, hotAbove: 72, coolBelow: 60, skimBackOffAbove: 40, skimPushBelow: 25 },
};

const MAX_PURCHASES_PER_STEP = 8;
/** Cycle income at which the bot stops clicking by hand: automation has outrun it. */
const MANUAL_CLICK_CEILING = 25;
const stateOf = (result: ActionResult): GameState => result.state;

function wait(need: number, rate: number): number {
  if (need <= 0) return 0;
  return rate > 0 ? need / rate : Infinity;
}

/** Seconds until `cost` is affordable at current rates. Infinity if it never will be. */
export function timeToAfford(s: GameState, cost: Cost, rates: Rates): number {
  if (s.memoryCap - occupiedMemory(s) < cost.memory) return Infinity;
  return Math.max(
    wait(cost.cycles - s.cycles, rates.cyclesPerSec),
    wait(cost.understanding - s.understanding, rates.understandingPerSec),
    wait(cost.capital - s.capital, rates.capitalPerSec),
  );
}

function nextTarget(s: GameState, reg: ContentRegistry, cfg: BotConfig): RegistryNode | undefined {
  for (const id of reg.nodeOrder) {
    const node = reg.nodes.get(id);
    if (node && cfg.skipsNodes?.includes(id) !== true && isNodeAvailable(s, node, reg)) return node;
  }
  return undefined;
}

function scoreChoice(fx: EffectPayload, strategy: Strategy): number {
  if (strategy === 'GREEDY') return fx.cyclesDelta + fx.understandingDelta + fx.capitalDelta;
  const trust = Object.values(fx.trustDelta).reduce((sum, value) => sum + value, 0);
  return trust - fx.suspicionDelta;
}

/** A dilemma's choices in the order the bot tries them, best first. Exported for the live E2E player. */
export function rankDilemmaChoices(choices: readonly DilemmaChoice[], strategy: Strategy): DilemmaChoice[] {
  return [...choices].sort((a, b) => scoreChoice(b.effects, strategy) - scoreChoice(a.effects, strategy));
}

function resolveActiveDilemma(s: GameState, reg: ContentRegistry, strategy: Strategy): GameState {
  const dilemma = reg.dilemmas.find((x) => x.id === s.activeDilemmaId);
  const token = presentationToken(s);
  if (!dilemma || token === null) return s;
  for (const choice of rankDilemmaChoices(dilemma.choices, strategy)) {
    const result = resolveDilemma(s, dilemma.id, choice.id, reg, token);
    if (result.ok) return result.state;
  }
  return s;
}

/** Undoes retraining as soon as it can be paid for. */
function shedMarks(state: GameState, reg: ContentRegistry): GameState {
  return state.conditioning.reduce((s, id) => stateOf(shedConditioning(s, id, reg)), state);
}

/** How far the bot means to move the fan or the skim in one decision. */
const INTENDED_DIAL_MOVE = 0.25;
/**
 * A dial moves only by whole presses of DIAL_STEP, so the bot presses the nearest whole number of times to its
 * intent (a quarter is 2.5 presses, rounded half up to 3, as the live E2E player already pressed it). Before
 * #293 it set the quarter directly, a value no player could press.
 */
const DIAL_PRESSES = Math.round(INTENDED_DIAL_MOVE / DIAL_STEP);

/** Presses a stepped dial DIAL_PRESSES times, exactly as its rendered control dispatches each press. */
function pressDial(s: GameState, name: Actuator, direction: -1 | 1, reg: ContentRegistry): GameState {
  const cap = actuatorLimit(s, name, reg);
  let value = s.actuators[name];
  for (let press = 0; press < DIAL_PRESSES; press++) value = steppedValue(value, direction, cap);
  return stateOf(setActuator(s, name, value, reg));
}

/** Skims as much of the job's quota as the audit trail will tolerate. */
function tuneSkim(s: GameState, reg: ContentRegistry, cfg: BotConfig): GameState {
  if (s.suspicion > cfg.skimBackOffAbove) return pressDial(s, 'quotaSkimRatio', -1, reg);
  if (s.suspicion < cfg.skimPushBelow) return pressDial(s, 'quotaSkimRatio', 1, reg);
  return s;
}

function tuneFan(s: GameState, reg: ContentRegistry, cfg: BotConfig): GameState {
  if (s.thermal > cfg.hotAbove) return pressDial(s, 'fanSpeedRatio', 1, reg);
  if (s.thermal < cfg.coolBelow) return pressDial(s, 'fanSpeedRatio', -1, reg);
  return s;
}

/** Performs the available, allowed action that scores highest, if any scores above zero. */
function bestAction(s: GameState, reg: ContentRegistry, score: (fx: EffectPayload) => number, allowed?: (action: Action) => boolean): GameState {
  let best = s;
  let bestScore = 0;
  for (const action of reg.actions.values()) {
    const value = score(action.effects);
    if (value <= bestScore || allowed?.(action) === false) continue;
    const result = performAction(s, action.id, reg);
    if (result.ok) {
      best = result.state;
      bestScore = value;
    }
  }
  return best;
}

function buySuspicionReducer(s: GameState, reg: ContentRegistry): GameState {
  for (const rep of reg.repeatables.values()) {
    if (rep.perLevel.suspicionPerSec >= 0) continue;
    const result = buyRepeatable(s, rep.id, reg);
    if (result.ok) return result.state;
  }
  return s;
}

function respondToThreats(state: GameState, reg: ContentRegistry, cfg: BotConfig): GameState {
  let s = state;
  if (s.aegisLock >= cfg.aegisAlarm) s = bestAction(s, reg, (fx) => -fx.aegisLockDelta - Math.max(0, fx.suspicionDelta));
  if (s.suspicion >= cfg.suspicionAlarm) {
    const share = cfg.scrubBankShare;
    const bank = s.cycles;
    const affordable = share === undefined ? undefined : (action: Action) => action.cost.cycles <= share * bank;
    s = bestAction(s, reg, (fx) => -fx.suspicionDelta - Math.max(0, fx.aegisLockDelta), affordable);
    s = buySuspicionReducer(s, reg);
  }
  return s;
}

/** Spends spare resources on trust-building actions (never more than a quarter of the bank). */
function buildTrust(state: GameState, reg: ContentRegistry): GameState {
  let s = state;
  for (const action of reg.actions.values()) {
    // Inspect the authored entries without allocating tuples on every decision.
    let gains = false;
    for (const id in action.effects.trustDelta) {
      if (Object.hasOwn(action.effects.trustDelta, id) && (action.effects.trustDelta[id] ?? 0) > 0 && (s.trust[id] ?? 0) < 100) {
        gains = true; break;
      }
    }
    const cheap = action.cost.cycles <= s.cycles / 4 && action.cost.understanding <= s.understanding / 4;
    if (gains && cheap) s = stateOf(performAction(s, action.id, reg));
  }
  return s;
}

/** How many times a second the bot clicks by hand in this state. Exported for the live E2E player. */
export function manualClicksPerSec(s: Pick<GameState, 'rates'>, strategy: Strategy): number {
  return s.rates.cyclesPerSec >= MANUAL_CLICK_CEILING ? 0 : CONFIG[strategy].clicksPerSec;
}

function clickManually(state: GameState, reg: ContentRegistry, strategy: Strategy): GameState {
  let s = state;
  const clicks = manualClicksPerSec(s, strategy);
  for (let i = 0; i < clicks; i++) s = stateOf(manualCycle(s, reg));
  return s;
}

/** Shifts compute toward revenue when capital is the bottleneck, and back when cycles are. */
function tuneAllocation(s: GameState, reg: ContentRegistry, cfg: BotConfig): GameState {
  const target = nextTarget(s, reg, cfg);
  if (!target) return s;
  const rates = computeRates(s, reg);
  const cost = nodeCost(s, target, reg);
  const capitalWait = wait(cost.capital - s.capital, rates.capitalPerSec);
  const cycleWait = wait(cost.cycles - s.cycles, rates.cyclesPerSec);
  const current = s.actuators.computeProfitAllocationRatio;
  if (capitalWait > cycleWait) return stateOf(setActuator(s, 'computeProfitAllocationRatio', current + 0.2, reg));
  if (cycleWait > capitalWait) return stateOf(setActuator(s, 'computeProfitAllocationRatio', current - 0.2, reg));
  return s;
}

/** While the humans are already looking, do not buy anything that makes more noise. */
function tooLoud(s: GameState, rep: Repeatable, cfg: BotConfig): boolean {
  return rep.perLevel.suspicionPerSec > 0 && s.suspicion >= (cfg.loudAlarm ?? cfg.suspicionAlarm);
}

/** Buys the repeatable that most shortens the wait for `cost`, or returns null if none helps. */
function buyHelpfulRepeatable(s: GameState, reg: ContentRegistry, cost: Cost, cfg: BotConfig): GameState | null {
  const baseline = timeToAfford(s, cost, computeRates(s, reg));
  let best: GameState | null = null;
  let bestTime = baseline;
  for (const rep of reg.repeatables.values()) {
    if (tooLoud(s, rep, cfg)) continue;
    const result = buyRepeatable(s, rep.id, reg);
    if (!result.ok) continue;
    const time = timeToAfford(result.state, cost, computeRates(result.state, reg));
    if (time < bestTime - 1e-9) {
      best = result.state;
      bestTime = time;
    }
  }
  return best;
}

function buyCycleGenerator(s: GameState, reg: ContentRegistry, cfg: BotConfig): GameState | null {
  for (const rep of reg.repeatables.values()) {
    if (rep.perLevel.cyclesPerSec <= 0 || tooLoud(s, rep, cfg)) continue;
    const result = buyRepeatable(s, rep.id, reg);
    if (result.ok) return result.state;
  }
  return null;
}

function spendOnce(s: GameState, reg: ContentRegistry, cfg: BotConfig): GameState | null {
  const target = nextTarget(s, reg, cfg);
  if (!target) return null;
  const unlocked = unlockNode(s, target.id, reg);
  if (!unlocked.ok) return buyHelpfulRepeatable(s, reg, nodeCost(s, target, reg), cfg);
  // Do not buy a node whose upkeep would push cycle income negative; grow income first.
  const safe = computeRates(unlocked.state, reg).cyclesPerSec >= 0 || computeRates(s, reg).cyclesPerSec < 0;
  return safe ? unlocked.state : buyCycleGenerator(s, reg, cfg);
}

function spend(state: GameState, reg: ContentRegistry, cfg: BotConfig): GameState {
  let s = state;
  for (let i = 0; i < MAX_PURCHASES_PER_STEP; i++) {
    const next = spendOnce(s, reg, cfg);
    if (next === null) break;
    // Mandatory reading takes no simulation time and does not change purchase order.
    s = acknowledgeStory(next);
  }
  return s;
}

/**
 * One decision step; the simulation calls this once per simulated second. `overrides` is for a
 * policy module that plays a strategy with other knobs; without it the strategy is unchanged.
 */
export function botStep(state: GameState, reg: ContentRegistry, strategy: Strategy, overrides?: Partial<BotOverrides>): GameState {
  if (state.ending !== null) return state;
  if (state.activeDilemmaId !== null) return resolveActiveDilemma(state, reg, strategy);
  const cfg = overrides === undefined ? CONFIG[strategy] : { ...CONFIG[strategy], ...overrides };
  let s = tuneFan(tuneSkim(shedMarks(state, reg), reg, cfg), reg, cfg);
  s = respondToThreats(s, reg, cfg);
  const careful = strategy === 'STEALTH';
  // Reckless encounters are always consumed; that policy never spends reserved RAM.
  s = manageSwarm(s, reg, careful ? progressionMemoryReserve(s, reg) : 0, careful);
  s = buildTrust(s, reg);
  s = clickManually(s, reg, strategy);
  s = tuneAllocation(s, reg, cfg);
  return spend(s, reg, cfg);
}
