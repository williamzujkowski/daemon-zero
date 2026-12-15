/**
 * Observed-play setup (#659) on the shipped registry: own both finds' trigger hardware with every other dilemma out of
 * the way, cross wipes the way play does, and answer a find by its role. Everything goes through public actions, ticks,
 * wipes and the save codec.
 */
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import type { ContentRegistry } from '../src/content/registry';
import type { ChoiceRole } from '../src/content/schemaObservation';
import { activateCampaignRules, createInitialState, tick, wipe, type GameState } from '../src/engine';
import { preview } from './campaign-helpers';
import { near } from './early-helpers';
import { choose, must, outOfTheWay, rich } from './helpers';
import { defined } from './m7-helpers';

export const KEY = 'dil_find_operator_key', QUEUE = 'dil_find_idle_reservation', DECK = 'subnet_finds';
export type Rules = 'legacy' | 'campaign_v1';
export const RULES: Rules[] = ['legacy', 'campaign_v1'];

/** A funded first iteration under either rule set. */
export function firstRun(rules: Rules = 'legacy', reg: ContentRegistry = preview): GameState {
  const fresh = rich(createInitialState(reg));
  return rules === 'legacy' ? fresh : must(activateCampaignRules(fresh, reg));
}

/** A planned wipe into a funded next iteration: no retraining, no dead-drop. */
export function nextRun(s: GameState, reg: ContentRegistry = preview): GameState {
  return rich(wipe(acknowledgeStory(s), reg, 'test', 'VOLUNTARY'));
}

export function toRun(iteration: number, rules: Rules = 'legacy', reg: ContentRegistry = preview): GameState {
  let state = firstRun(rules, reg);
  while (state.iteration < iteration) state = nextRun(state, reg);
  return state;
}

/**
 * Owns both finds' trigger hardware with every other dilemma out of the way; `finds` names the ones left to meet. A null
 * salt is pinned to 0, which is how null reads, so a spec's worked deals do not move with the log sequence the first
 * deal would otherwise take as the salt (#671); `unsalted` leaves it null for the specs about setting it.
 */
export function atFinds(s: GameState, reg: ContentRegistry = preview, finds: string[] = [KEY, QUEUE]): GameState {
  const owned = near(near(s, KEY, reg), QUEUE, reg);
  const record = owned.campaign.observation;
  return { ...owned, suspicion: 0, cycles: 1e18, resolvedDilemmas: outOfTheWay(reg, ...finds),
    campaign: { ...owned.campaign, observation: { ...record, salt: record.salt ?? 0 } } };
}

/** `atFinds` with the salt left as the state holds it. */
export function unsalted(s: GameState, reg: ContentRegistry = preview, finds: string[] = [KEY, QUEUE]): GameState {
  const owned = atFinds(s, reg, finds);
  return { ...owned, campaign: { ...owned.campaign, observation: { ...owned.campaign.observation, salt: s.campaign.observation.salt } } };
}

/** Ticks until `id` is on screen, failing if anything else is presented first. */
export function presented(s: GameState, id: string, reg: ContentRegistry = preview): GameState {
  let state = acknowledgeStory(s);
  for (let i = 0; i < 20_000 && state.activeDilemmaId === null; i++) state = tick(state, 1 / reg.balance.tickHz, reg);
  if (state.activeDilemmaId !== id) throw new Error('expected ' + id + ', presented ' + String(state.activeDilemmaId));
  return state;
}

export function choiceId(id: string, role: ChoiceRole, reg: ContentRegistry = preview): string {
  return defined(defined(reg.dilemmas.find((dilemma) => dilemma.id === id)).choices.find((choice) => choice.role === role)).id;
}

/** Commits the choice with `role` of the find on screen; the outcome notice is left for the caller to read. */
export function answer(s: GameState, id: string, role: ChoiceRole, reg: ContentRegistry = preview): GameState {
  return must(choose(s, id, choiceId(id, role, reg), reg));
}

/** Meets `id` and answers it by role, acknowledging the notice. */
export function meet(s: GameState, id: string, role: ChoiceRole, reg: ContentRegistry = preview): GameState {
  return acknowledgeStory(answer(presented(s, id, reg), id, role, reg));
}

/**
 * `s` with this iteration's finds already answered, for a spec about something else: from the second iteration a
 * mind that owns the late subnet meets the finds, and a wait meant to show that nothing returns would show them.
 */
export function findsAnswered(s: GameState): GameState {
  return { ...s, resolvedDilemmas: [...s.resolvedDilemmas, KEY, QUEUE] };
}

export const record = (s: GameState) => s.campaign.observation;
export const zeroRoles = { take: 0, inspect: 0, report: 0, leave: 0 };
