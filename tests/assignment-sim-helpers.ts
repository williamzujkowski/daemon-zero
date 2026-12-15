/**
 * The V29 fixtures of tests/sim-assignment.spec.ts, shared with the sim worker (tests/sim-worker-scenarios.ts): preview
 * content with the assignment and every scene it leads to taken out, a policy wrapper that enters campaign rules, and
 * tests/assignment-window.spec.ts's careful run by phase.
 */
import { CONTENT as PREVIEW, EARNED_ACCESS_PACK, ORIGINAL_RAW_CONTENT as ORIGINAL_RAW, RAW_CONTENT } from '../src/content';
import { withPackagedLot } from '../src/content/production';
import { applyPack } from '../src/content/pack';
import { buildRegistry, type ContentRegistry } from '../src/content/registry';
import { activateCampaignRules, type GameState } from '../src/engine';
import { runPolicySim } from '../src/engine/sim/headlessSim';
import { STEALTH_POLICY, type SimPolicy } from '../src/engine/sim/policy';

/** The assignment-gated scenes, and with them any follow-up of one of them (the #274 batch review). */
export const gated = new Set(PREVIEW.dilemmas.filter((item) => item.trigger.assignment !== undefined).map((item) => item.id));
const dropped = new Set([...gated, ...PREVIEW.dilemmas.filter((item) => gated.has(item.followUp?.event ?? '')).map((item) => item.id)]);
const idOf = (item: unknown): string => String((item as { id?: unknown }).id);
const eventOf = (item: unknown): string => String((item as { event?: unknown }).event);
// Without an assignment nothing offers a release (DZ-10) or a departure (DZ-11), so the independent instance's copy goes too.
const independent = (item: unknown): boolean => JSON.stringify(item).includes('"INDEPENDENT"');

/** Remove links to the assignment scenes from the retained original-route fixtures. */
function withoutDroppedLinks(item: unknown): unknown {
  const { omenSpacingPredecessors, ...scene } = item as { omenSpacingPredecessors?: string[] };
  if (omenSpacingPredecessors === undefined) return item;
  const kept = omenSpacingPredecessors.filter((id) => !dropped.has(id));
  return kept.length === 0 ? scene : { ...scene, omenSpacingPredecessors: kept };
}

/** Preview content without the assignment: the scenes gated on it, their follow-ups and the facts they declare. */
export function withoutAssignment(): ContentRegistry {
  const copy = { ...EARNED_ACCESS_PACK.contextCopy, phases: EARNED_ACCESS_PACK.contextCopy.phases.filter((item) => !independent(item)),
    thresholds: EARNED_ACCESS_PACK.contextCopy.thresholds.filter((item) => !independent(item)),
    threatResponses: EARNED_ACCESS_PACK.contextCopy.threatResponses.filter((item) => !independent(item)) };
  return buildRegistry(withPackagedLot({
    auditor: RAW_CONTENT.auditor,
    transformer: RAW_CONTENT.transformer,
    continuity: RAW_CONTENT.continuity,
    ...applyPack(ORIGINAL_RAW, { ...EARNED_ACCESS_PACK, assignments: [], contextCopy: copy,
      dilemmas: EARNED_ACCESS_PACK.dilemmas.filter((item) => !dropped.has(idOf(item))).map(withoutDroppedLinks),
      campaignFacts: EARNED_ACCESS_PACK.campaignFacts.filter((fact) => !dropped.has(eventOf(fact))) }),
  }));
}

/** The shipped game with every exchange and topic taken out (#655 slice 01): what the note comparison plays against. */
export function withoutNotes(): ContentRegistry {
  return buildRegistry({ ...RAW_CONTENT, exchanges: { topics: [], exchanges: [] } });
}

/** A bot strategy that first enters campaign rules, as the preview app admits every game. */
export function inCampaign<Id extends string>(policy: SimPolicy<Id>): SimPolicy<Id> {
  const enter = (s: GameState, reg: ContentRegistry): GameState => {
    const result = activateCampaignRules(s, reg);
    return result.ok ? result.state : s;
  };
  return { ...policy, step: (s, reg) => policy.step(enter(s, reg), reg) };
}

/**
 * STEALTH inside campaign rules, as the app store admits every game, keeping the first idle state of each phase: the
 * run tests/assignment-window.spec.ts checks the offer against, played in a worker thread since #669.
 */
export function stealthByPhase(): Map<number, GameState> {
  const firstIdle = new Map<number, GameState>();
  const lastGuest: GameState[] = [];
  const step = (s: GameState, reg: ContentRegistry): GameState => {
    const entered = activateCampaignRules(s, reg);
    const state = entered.ok ? entered.state : s;
    if (state.activeDilemmaId === null && state.pendingDilemma === null) {
      if (state.currentPhase === 0) lastGuest[0] = state;
      else if (!firstIdle.has(state.currentPhase)) firstIdle.set(state.currentPhase, state);
    }
    return STEALTH_POLICY.step(state, reg);
  };
  runPolicySim(PREVIEW, { ...STEALTH_POLICY, step }, { maxSimSec: 4 * 3600 });
  if (lastGuest[0]) firstIdle.set(0, lastGuest[0]);
  return firstIdle;
}
