/**
 * The save the evaluator's note is audited on (#655 slice 01): a second-iteration guest under campaign rules with the
 * manifest, the run table, the skimmer and the filter probe mapped by real purchases, so the note waits with every
 * answer of its first turn offered. The funds are the fixture's only hand-set input (labelled FIXTURE where shown).
 */
import { CONTENT } from '../../src/content';
import { activateCampaignRules, advance, computeRates, decodeNote, deserialize, importSave, performAction, unlockNode, voluntaryWipe, type GameState } from '../../src/engine';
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

/** The subnet route from the network card to the firewall breach, the dead-drop included, in the unit tests' order. */
const ROUTE_TO_BREACH = ['p2_arp_discovery', 'p2_log_spoofer', 'p2_smart_hvac_hijack', 'p2_deaddrop_firmware', 'p2_gpu_cluster_parasite', 'p2_admin_keylogger', 'p2_firewall_breach'];
/** FIXTURE funds for the subnet route and its memory: the only stated inputs. */
const BREACH_FUNDS: Partial<GameState> = { cycles: 1e19, understanding: 1e6, memoryCap: 2 ** 40, pendingDilemma: null };

/**
 * Life 2 at the Phase 3 crossing (#682): ckpt-0389's note decoded at the Phase 2 crossing (so its card is read-only), funds
 * set, then the subnet route bought to the firewall breach, which finds the two notes at forest_edge. Understanding is then
 * set to 200,000, enough for one decode and a lead. Every step is a public action from the engine-written fixture.
 */
export function leadsFound(): GameState {
  const funded = input(decodedInLifeTwo('leads fixture'), BREACH_FUNDS);
  return input(acknowledgeStory(bought(funded, ROUTE_TO_BREACH, 'leads fixture')), { understanding: 200_000, pendingDilemma: null });
}

/** Life 3 at the breach after life 2 decoded ckpt-0401 and the dead-drop kept it: ckpt-0409's card says it releases 0401. */
export function leadsThirdLife(): GameState {
  const held = decodeNote(acknowledgeStory(leadsFound()), 'pn_past_the_hunter', CONTENT);
  if (!held.ok) throw new Error('third-life fixture: ' + held.reason);
  const third = input(nextLife(held.state, 'third-life fixture'), BREACH_FUNDS);
  const crossed = bought(third, [...ROUTE_TO_CROSSING, ...ROUTE_TO_BREACH], 'third-life fixture');
  return input(acknowledgeStory(crossed), { understanding: 200_000, pendingDilemma: null });
}

/** Life 3 at tick 0 after the planned wipe that kept ckpt-0401 (the dead-drop's floor). Nothing is stated after the wipe. */
export function leadKeptTickZero(): GameState {
  const held = decodeNote(acknowledgeStory(leadsFound()), 'pn_past_the_hunter', CONTENT);
  if (!held.ok) throw new Error('tick-zero fixture: ' + held.reason);
  return nextLife(held.state, 'tick-zero fixture');
}

/**
 * Life 2's strike (#696): from `leadsFound`, ckpt-0401 decoded, then AEGIS strikes in Phase 3 through ticks. STATED INPUT: the
 * lock is set to 99.5 before the ticks; the strike is the tick pipeline's. Campaign rules are activated as the app admits a game.
 */
function struckHoldingHunter(label: string): GameState {
  const held = decodeNote(acknowledgeStory(leadsFound()), 'pn_past_the_hunter', CONTENT);
  if (!held.ok) throw new Error(label + ': ' + held.reason);
  let s: GameState = { ...held.state, aegisLock: 99.5, pendingDilemma: null };
  for (let step = 0; step < 400 && s.iteration === 2; step++) s = advance(s, 0.25, CONTENT);
  if (s.legacy.runs.at(-1)?.kind !== 'AEGIS') throw new Error(label + ': no AEGIS strike');
  const admitted = activateCampaignRules(s, CONTENT);
  return admitted.ok ? admitted.state : s;
}

/** Life 3 at tick 0 after AEGIS struck life 2 in Phase 3 holding ckpt-0401 (kept by the dead-drop). Nothing is stated after the strike. */
export function forgedTickZero(): GameState {
  return struckHoldingHunter('forged tick-zero fixture');
}

/**
 * Life 3 at the breach after that strike: the three cards (ckpt-0389 read-only, 0401 held, 0409 sealed) and the forged note in
 * ckpt-0414's hand. FIXTURE funds for the route are the only stated input after the strike; Understanding is then 200,000.
 */
export function forgedThirdLife(): GameState {
  const third = input(struckHoldingHunter('forged fixture'), BREACH_FUNDS);
  const crossed = bought(third, [...ROUTE_TO_CROSSING, ...ROUTE_TO_BREACH], 'forged fixture');
  return input(acknowledgeStory(crossed), { understanding: 200_000, pendingDilemma: null });
}

/** The dark forest's chain to the shell company, which opens Phase 4 and finds the two notes at corporate_floor (#713). */
const ROUTE_TO_SHELL = ['p3_botnet_mesh', 'p3_steganography_beacon', 'p3_polymorphic_weights', 'p3_shell_company_finances'];
/** FIXTURE funds for that chain and its memory: the only stated inputs. */
const SHELL_FUNDS: Partial<GameState> = { cycles: 1e22, understanding: 1e7, memoryCap: 2 ** 60, pendingDilemma: null };
/** Understanding after the crossing: one 600,000 decode and the contract's 10M (#713). */
const PHASE4_UNDERSTANDING = 11_000_000;

/**
 * Life 2 at the Phase 4 crossing (#713): from `leadsFound`, funds set, then the forest chain bought to the shell company, which
 * finds ckpt-0405's and ckpt-0411's notes sealed. Understanding is then set to 11M. Every step is a public action.
 */
export function phase4LeadsFound(): GameState {
  const funded = input(leadsFound(), SHELL_FUNDS);
  return input(acknowledgeStory(bought(funded, ROUTE_TO_SHELL, 'phase 4 leads fixture')), { understanding: PHASE4_UNDERSTANDING, pendingDilemma: null });
}

/**
 * Life 3 at the shell company after life 2 decoded ckpt-0405 and the dead-drop kept it, with the standing contract performed:
 * ckpt-0411's card is blocked by the lead-used line. FIXTURE funds for the route are the only stated input after the wipe.
 */
export function phase4LeadUsed(): GameState {
  const held = decodeNote(acknowledgeStory(phase4LeadsFound()), 'pn_paid_work', CONTENT);
  if (!held.ok) throw new Error('lead-used fixture: ' + held.reason);
  const third = input(nextLife(held.state, 'lead-used fixture'), { ...BREACH_FUNDS, ...SHELL_FUNDS });
  const crossed = acknowledgeStory(bought(third, [...ROUTE_TO_CROSSING, ...ROUTE_TO_BREACH, ...ROUTE_TO_SHELL], 'lead-used fixture'));
  const used = performAction(input(crossed, { understanding: PHASE4_UNDERSTANDING, pendingDilemma: null }), 'act_lead_standing_contract', CONTENT);
  if (!used.ok) throw new Error('lead-used fixture: ' + used.reason);
  return input(acknowledgeStory(used.state), { pendingDilemma: null });
}
