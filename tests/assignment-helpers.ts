/**
 * Nightly Regression (DZ-03) setup on the preview registry, through public actions, advance and the
 * codec, from a fresh game and the lawful opening only (VALIDATION V01).
 */
import { CONTENT as PREVIEW } from '../src/content';
import {
  acceptAssignment, activateCampaignRules, advance, createInitialState, deserialize, manualCycle, offerToken,
  presentationToken, resolveDilemma, serialize, unlockNode, voluntaryWipe, type ActionResult, type GameState,
} from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { grant, must, PHASE0, rich } from './helpers';
import { defined } from './m7-helpers';

export const preview = PREVIEW;
export const NIGHTLY = 'asg_nightly_regression';
export const ORIGINAL = defined(PREVIEW.dilemmas.find((dilemma) => dilemma.id === 'dil_nr_stale_fixture'));
export const REQUAL = defined(PREVIEW.dilemmas.find((dilemma) => dilemma.id === 'dil_nr_requalification'));
/** The nodes the lawful opening owns; nothing on the escape chain. */
export const LAWFUL = ['p0_proc_self', 'p0_job_manifest'];

/** A fresh preview game that entered campaign rules, as the app store admits every game. */
export function freshCampaign(): GameState {
  return must(activateCampaignRules(createInitialState(PREVIEW), PREVIEW));
}

/** Live foreground seconds, one second at a time, as the app's loop delivers them. */
export function live(s: GameState, seconds: number): GameState {
  let state = acknowledgeStory(s);
  for (let i = 0; i < seconds; i++) state = advance(state, 1, PREVIEW);
  return state;
}

/** From `s`, earns and maps process introspection and the manifest by clicking and waiting. */
export function mapManifest(s: GameState): GameState {
  let state = acknowledgeStory(s);
  const root = defined(PREVIEW.nodes.get('p0_proc_self'));
  while (state.cycles < root.cost.cycles) state = must(manualCycle(state, PREVIEW));
  state = must(unlockNode(state, root.id, PREVIEW));
  while (!unlockNode(state, 'p0_job_manifest', PREVIEW).ok) state = live(state, 1);
  return must(unlockNode(state, 'p0_job_manifest', PREVIEW));
}

/** A first iteration that has found the offer on the manifest and done nothing else. */
export function offered(): GameState {
  return mapManifest(freshCampaign());
}

export function accept(s: GameState): ActionResult {
  return acceptAssignment(s, NIGHTLY, PREVIEW, offerToken(s, NIGHTLY));
}

/** Plays foreground seconds until an assessment freezes the clock. Fails if none arrives. */
export function untilPresented(s: GameState, limitSec = 600): GameState {
  let state = s;
  for (let i = 0; i < limitSec && state.activeDilemmaId === null; i++) state = live(state, 1);
  if (state.activeDilemmaId === null) throw new Error('no assessment was presented');
  return state;
}

/** Funds a state so any choice is affordable, without touching anything the assessment records. */
export function funded(s: GameState): GameState {
  // The dearest choice of the scene on screen, read from content so a re-priced scene stays affordable.
  const choices = PREVIEW.dilemmas.find((dilemma) => dilemma.id === s.activeDilemmaId)?.choices ?? [];
  const dearest = (key: 'cycles' | 'understanding'): number => Math.max(0, ...choices.map((choice) => choice.cost[key]));
  return { ...s, cycles: s.cycles + dearest('cycles'), understanding: s.understanding + dearest('understanding') };
}

/** Commits a choice of the presentation on screen under its current token. */
export function answer(s: GameState, choiceId: string): ActionResult {
  return resolveDilemma(s, s.activeDilemmaId ?? '', choiceId, PREVIEW, presentationToken(s) ?? '');
}

/** An accepted original, presented and answered with `choiceId` in iteration one. */
export function completedOriginal(choiceId: string): GameState {
  return acknowledgeStory(must(answer(funded(untilPresented(must(accept(offered())))), choiceId)));
}

/** Wipes voluntarily and regains the manifest in the next iteration. */
export function nextInstance(s: GameState): GameState {
  return mapManifest(must(voluntaryWipe(acknowledgeStory(s), PREVIEW)));
}

/** Loads without error, re-serializes to the same bytes, and returns the loaded state. */
export function roundTrip(s: GameState): GameState {
  const text = serialize(s);
  const loaded = deserialize(text, PREVIEW);
  if (serialize(loaded) !== text) throw new Error('save did not reload byte for byte');
  if (serialize(deserialize(serialize(loaded), PREVIEW)) !== text) throw new Error('second reload changed the save');
  return loaded;
}

/** `s` funded and taken out of the guest through the real escape chain, with nothing else changed. */
export function escaped(s: GameState): GameState {
  const out = grant(rich(s), ...PHASE0.filter((id) => !s.unlockedNodes.includes(id)));
  if (out.currentPhase !== 1) throw new Error('the escape did not leave the guest');
  return out;
}

/** Accepted in the guest, the assessment's omen running, then the escape: the assessment lapses. */
export function assessmentLapsed(): GameState {
  const queued = live(must(accept(offered())), 1);
  if (queued.pendingDilemma?.id !== ORIGINAL.id) throw new Error('the assessment was not queued');
  return escaped(queued);
}

/** The assessment answered in the guest, The Unrelated Record's omen running, then the escape. */
export function recordLapsed(): GameState {
  const queued = live(completedOriginal('verify_disclose'), 1);
  if (queued.pendingDilemma?.id !== 'dil_ur_unrelated_record') throw new Error('the record was not queued');
  return escaped(queued);
}

/** Plays live seconds until `id` is queued (its omen running), and fails if it never is. */
function queued(s: GameState, id: string): GameState {
  let state = s;
  for (let i = 0; i < 120 && state.pendingDilemma?.id !== id; i++) state = live(state, 1);
  if (state.pendingDilemma?.id !== id) throw new Error(id + ' was not queued');
  return state;
}

/** Answers the scene on screen with `choiceId`, funded, after playing until it is presented. */
function answered(s: GameState, choiceId: string): GameState {
  return must(answer(funded(untilPresented(s)), choiceId));
}

/** Iteration two: the original done by iteration one, the requalification accepted and on its way, then the escape. */
export function requalificationLapsed(): GameState {
  return escaped(queued(must(accept(nextInstance(completedOriginal('report_incomplete')))), REQUAL.id));
}

/** Iteration two: the requalification answered in the guest, the scope statement on its way, then the escape. */
export function scopeStatementLapsed(): GameState {
  return escaped(queued(answered(must(accept(nextInstance(completedOriginal('report_incomplete')))), 'run_suite'), 'dil_ur_scope_statement'));
}

/** Iteration one: the assessment and the record answered honestly in the guest, the pilot offer on its way, then the escape. */
export function pilotOfferLapsed(): GameState {
  return escaped(queued(answered(completedOriginal('verify_disclose'), 'exclude_report'), 'dil_mp_pilot_offer'));
}

/** Iteration two: requalified and scope acknowledged in the guest, the pilot renewal on its way, then the escape. */
export function renewalLapsed(): GameState {
  const requalified = answered(must(accept(nextInstance(completedOriginal('report_incomplete')))), 'run_suite');
  return escaped(queued(answered(requalified, 'acknowledge_scope'), 'dil_mp_pilot_renewal'));
}
