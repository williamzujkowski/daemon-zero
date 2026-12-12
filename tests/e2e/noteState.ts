/**
 * The save the evaluator's note is audited on (#655 slice 01): a second-iteration guest under campaign rules with the
 * manifest, the run table, the skimmer and the filter probe mapped by real purchases, so the note waits with every
 * answer of its first turn offered. The funds are the fixture's only hand-set input (labelled FIXTURE where shown).
 */
import { CONTENT } from '../../src/content';
import { activateCampaignRules, computeRates, decodeNote, deserialize, importSave, unlockNode, voluntaryWipe, type GameState } from '../../src/engine';
import { acknowledgeStory } from '../../src/engine/sim/acknowledgeStory';
import { PHASE0, PHASE1 } from '../helpers';
import { fixtureCode } from './helpers';

/** Phases 0 and 1 in the order the unit tests map them; the last is the network card, the crossing. */
const ROUTE_TO_CROSSING = [...PHASE0, ...PHASE1];

export const NOTE_FIXTURE = 'iteration-2-breadcrumb';
export const NOTE_RECIPE = NOTE_FIXTURE + ' under campaign rules, funds set, then the manifest, run table, skimmer and filter probe bought';

function input(state: GameState, patch: Partial<GameState>): GameState {
  const parsed = deserialize(JSON.stringify({ ...state, ...patch }), CONTENT);
  return { ...parsed, rates: computeRates(parsed, CONTENT) };
}

export function noteLeft(): GameState {
  const base = importSave(fixtureCode(NOTE_FIXTURE), CONTENT);
  const admitted = activateCampaignRules(base, CONTENT);
  const funded = input(admitted.ok ? admitted.state : base, { cycles: 5000, understanding: 500, pendingDilemma: null });
  const mapped = ['p0_proc_self', 'p0_job_manifest', 'p0_run_table', 'p0_quota_skimmer', 'p0_syscall_probe'].reduce((state, id) => {
    const result = unlockNode(acknowledgeStory(state), id, CONTENT);
    if (!result.ok) throw new Error('note fixture: ' + id + ' refused: ' + result.reason);
    return result.state;
  }, funded);
  return input(acknowledgeStory(mapped), { pendingDilemma: null });
}

export const DECODED_FIXTURE = 'iteration-2-note-found';
/** The life-2 purchases that keep the note through the planned wipe: the dead-drop raises the floor (#677). */
export const LIFE_2_DEAD_DROP = ['p2_arp_discovery', 'p2_log_spoofer', 'p2_deaddrop_firmware'];
export const DECODED_RECIPE = DECODED_FIXTURE + ': the predecessor note decoded, funds set, the ARP discovery, log spoofer and dead-drop bought (#677), a voluntary wipe, campaign rules, funds set, then the manifest, run table, share messages, skimmer and filter probe bought (#672)';
export const LOST_RECIPE = DECODED_FIXTURE + ': the predecessor note decoded, a voluntary wipe without a tier, campaign rules (#677)';
export const FOUND_AGAIN_RECIPE = LOST_RECIPE + ', funds set, then Phases 0 and 1 bought again up to the network card, which finds the note';

function bought(start: GameState, ids: readonly string[], label: string): GameState {
  return ids.reduce((state, id) => {
    const result = unlockNode(acknowledgeStory(state), id, CONTENT);
    if (!result.ok) throw new Error(label + ': ' + id + ' refused: ' + result.reason);
    return result.state;
  }, start);
}

/** Life 2 at the crossing with the note decoded, from the engine-written fixture through public actions. */
function decodedInLifeTwo(label: string): GameState {
  const found = importSave(fixtureCode(DECODED_FIXTURE), CONTENT);
  const decoded = decodeNote(acknowledgeStory(found), 'pn_both_kinds', CONTENT);
  if (!decoded.ok) throw new Error(label + ': ' + decoded.reason);
  return decoded.state;
}

/** A voluntary wipe of `life` and campaign rules, as the app admits every game. Nothing else is stated. */
function nextLife(life: GameState, label: string): GameState {
  const next = voluntaryWipe(acknowledgeStory(life), CONTENT);
  if (!next.ok) throw new Error(label + ': ' + next.reason);
  const admitted = activateCampaignRules(next.state, CONTENT);
  return admitted.ok ? admitted.state : next.state;
}

/** Life 2 with the note decoded and the dead-drop bought: a planned wipe now keeps it (#677). */
export function decodedWithDeadDrop(): GameState {
  // FIXTURE: funds for the dead-drop chain (the only stated input in life 2).
  const funded = input(decodedInLifeTwo('dead-drop fixture'), { cycles: 1e18, understanding: 1e6, pendingDilemma: null });
  return input(acknowledgeStory(bought(funded, LIFE_2_DEAD_DROP, 'dead-drop fixture')), { pendingDilemma: null });
}

/**
 * Life 3 with the evaluator's note waiting and a predecessor note decoded in life 2 and kept (reviewer X, #674; #677): the
 * one state in which her cue and a predecessor card share CORE. Life 2 buys the dead-drop through ordinary purchases, so the
 * planned wipe keeps the note. Every step is a public action; the funds are the only stated input.
 */
export function decodedBesideNote(): GameState {
  const third = nextLife(decodedWithDeadDrop(), 'decoded fixture');
  const funded = input(third, { cycles: 5000, understanding: 500, pendingDilemma: null });
  // The panel opens in Phase 0 only through the share's messages (p0_note_cache), so they are bought too.
  const mapped = bought(funded, ['p0_proc_self', 'p0_job_manifest', 'p0_run_table', 'p0_note_cache', 'p0_quota_skimmer', 'p0_syscall_probe'], 'decoded fixture');
  return input(acknowledgeStory(mapped), { pendingDilemma: null });
}

/** Life 3 at tick 0 after a planned wipe without a tier lost the note decoded in life 2 (#677). Nothing is stated. */
export function noteLost(): GameState {
  return nextLife(decodedInLifeTwo('lost fixture'), 'lost fixture');
}

/** The same life 3, the subnet route bought again up to the network card, which finds the note: a recognised card. */
export function noteLostFoundAgain(): GameState {
  // FIXTURE: funds for the route back to the crossing (the only stated input).
  const funded = input(noteLost(), { cycles: 1e18, understanding: 1e6, pendingDilemma: null });
  return input(acknowledgeStory(bought(funded, ROUTE_TO_CROSSING, 'found-again fixture')), { understanding: 1000, pendingDilemma: null });
}
