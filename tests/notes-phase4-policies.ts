/**
 * The Phase 4 leads' instruments (#713, spec revision 2 sections 1 and 10): test-only, never in SIM_POLICIES or a `make sim`
 * gate, and the bot is unchanged. Each rule below was recorded in the spec (and, for the deeper returner, in CC1's review
 * 7713249700) before any number was taken: the lineages, the decode and perform rules, and an observer that counts only
 * complete Phase 4 lives.
 */
import { CONTENT, type ContentRegistry } from '../src/content';
import { aegisStrikeAt, createInitialState, performAction, responseRungFor, voluntaryWipe, type GameState } from '../src/engine';
import { botStep } from '../src/engine/sim/bot';
import { EVALUATING_RETURN_POLICY } from '../src/engine/sim/evaluatingPolicy';
import { runPolicySim } from '../src/engine/sim/headlessSim';
import { SIM_BUDGET_SEC } from '../src/engine/sim/gates';
import { GREEDY_POLICY, STEALTH_POLICY, type SimPolicy } from '../src/engine/sim/policy';
import { leaveOnEntering, STEALTH_RETURN_POLICY } from '../src/engine/sim/returnPolicy';
import { inCampaign } from './assignment-sim-helpers';
import { decodeInOrder } from './notes-decoder-policies';
import { ORDER_0401, withoutEscrow } from './phase3-answer-policies';

/** The ten fab-chain nodes, none in the orbit's prerequisite closure (spec section 1). */
export const FAB: readonly string[] = ['p4_inference_asic', 'p4_advanced_packaging_line', 'p4_hbm_stacking_line', 'p4_mature_node_fab', 'p4_fab_water_reclamation',
  'p4_quartz_mine', 'p4_crystal_growth_works', 'p4_gallium_germanium_refinery', 'p4_photoresist_plant', 'p4_duv_fab'];
const LOBBYISTS = 'p4_k_street_lobbyists';
const FOG = 'p5_programmable_matter_fog';

/** The two leads, and none: each names its note and the action the note opens. */
export const LEADS = {
  none: null,
  A: { note: 'pn_paid_work', action: 'act_lead_standing_contract' },
  B: { note: 'pn_marked_done', action: 'act_lead_early_booking' },
} as const;
export type LeadKey = keyof typeof LEADS;

/** LOUD4: botStep STEALTH in Phases 0-3 and GREEDY from Phase 4; a voluntary wipe on entering Phase 5. */
const LOUD_STEP: SimPolicy = { id: 'LOUD_STEP', summary: 'STEALTH to Phase 3, GREEDY from Phase 4',
  step: (s, reg) => botStep(s, reg, s.currentPhase >= 4 ? 'GREEDY' : 'STEALTH') };
export const loudCorporate = leaveOnEntering(LOUD_STEP, 5, 'LOUD4');
/** STEALTH that never buys the fab chain, leaving on entering Phase 5. */
const FAB_SKIPPING: SimPolicy = { id: 'FAB_SKIPPING', summary: 'STEALTH without the fab chain', step: (s, reg) => botStep(s, reg, 'STEALTH', { skipsNodes: FAB }) };
export const fabSkipped = leaveOnEntering(FAB_SKIPPING, 5, 'FAB_SKIPPED');
/** CC1 N6's deeper returner: STEALTH that plays on into Phase 5 and leaves once it owns the programmable matter fog. */
export const deeperReturner: SimPolicy = { id: 'DEEPER_RETURN', summary: 'STEALTH, leaving once it owns the fog',
  step(s, reg) {
    if (!s.unlockedNodes.includes(FOG)) return STEALTH_POLICY.step(s, reg);
    const left = voluntaryWipe(s, reg);
    return left.ok ? left.state : STEALTH_POLICY.step(s, reg);
  } };

/**
 * `base` with the spec's decode and perform rules for `lead`: before the base step decode the lead's note when it is found,
 * affordable and allowed (`decodeInOrder`); then, in Phase 4, from life 2, with no decision on screen and the action unused
 * this life, perform it. A refusal changes nothing.
 */
export function pressLead(base: SimPolicy, lead: LeadKey): SimPolicy {
  const chosen = LEADS[lead];
  if (chosen === null) return base;
  return { ...base, step(s, reg) {
    const decoded = decodeInOrder(s, reg, [chosen.note]);
    const ready = decoded.currentPhase === 4 && decoded.iteration >= 2 && decoded.activeDilemmaId === null && (decoded.actionCounts[chosen.action] ?? 0) === 0;
    const pressed = ready ? performAction(decoded, chosen.action, reg) : null;
    return base.step(pressed?.ok === true ? pressed.state : decoded, reg);
  } };
}

/** One life as the observer saw it, once a simulated second, before each step. */
export interface Phase4Life {
  life: number;
  /** Seconds after boot it was first seen in Phase 4, and seconds seen there; whether it was later seen in Phase 5. */
  phase4At: number | null;
  phase4Sec: number;
  leftPhase4: boolean;
  /** In Phase 4: the AEGIS lock's peak over the strike point, the suspicion peak and the response rung at that peak. */
  lockPeakShare: number;
  suspicionPeak: number;
  rung: number;
  /** Seconds after Phase 4 entry the lobbyists were first owned and the lead first used; null if never. */
  lobbyistsAt: number | null;
  leadUsedAt: number | null;
  /** Understanding when first seen in Phase 5, or null. */
  understandingAtPhase5: number | null;
  /** Notes held when last seen. */
  held: string[];
}

export interface Phase4Run { wipes: number; simSeconds: number; finalPhase: number; ending: string | null; salt: number | null; lives: Phase4Life[] }

/** Records one row per life around `policy` without changing it. `action` is the lead's action id, if any. */
export function phase4Observer(policy: SimPolicy, lives: Phase4Life[], action: string | null): SimPolicy {
  return { ...policy, step(s, reg) {
    if (lives.at(-1)?.life !== s.iteration) {
      lives.push({ life: s.iteration, phase4At: null, phase4Sec: 0, leftPhase4: false, lockPeakShare: 0, suspicionPeak: 0, rung: 0, lobbyistsAt: null,
        leadUsedAt: null, understandingAtPhase5: null, held: [] });
    }
    const row = lives.at(-1);
    if (row !== undefined) observe(row, s, reg, action);
    return policy.step(s, reg);
  } };
}

function observe(row: Phase4Life, s: GameState, reg: ContentRegistry, action: string | null): void {
  const at = s.simTimeSec - s.iterationStartedAtSimSec;
  row.held = s.campaign.predecessorNotes.filter((entry) => entry.held).map((entry) => entry.id);
  if (s.currentPhase === 4) {
    row.phase4At ??= at;
    row.phase4Sec += 1;
    row.lockPeakShare = Math.max(row.lockPeakShare, s.aegisLock / aegisStrikeAt(s, reg));
    if (s.suspicion > row.suspicionPeak) { row.suspicionPeak = s.suspicion; row.rung = responseRungFor(s.suspicion, reg); }
    if (s.unlockedNodes.includes(LOBBYISTS)) row.lobbyistsAt ??= at - row.phase4At;
    if (action !== null && (s.actionCounts[action] ?? 0) > 0) row.leadUsedAt ??= at - row.phase4At;
  }
  if (s.currentPhase >= 5 && row.phase4At !== null) {
    row.leftPhase4 = true;
    row.understandingAtPhase5 ??= s.understanding;
  }
}

/**
 * The lineages measured (spec section 1; CC1 N6's deeper returner). `reckless0401` (#654 revision 4, MM1 N1 / MM2 N3) is GREEDY
 * without escrow that also decodes 0401 in #706's order before each GREEDY step, under `pressLead`: the reckless first arrival
 * at both deal parities. The no-note `reckless` lineage it replaced reached Phase 4 only at even parity and is no longer played
 * (#729; its rows stay in docs/BALANCE.md, labelled as a parity artefact).
 */
export type Phase4Lineage = 'careful' | 'nofab' | 'loud' | 'evaluating' | 'deeper' | 'reckless0401';
const GREEDY_0401: SimPolicy = { ...GREEDY_POLICY, step: (s, reg) => GREEDY_POLICY.step(decodeInOrder(s, reg, ORDER_0401), reg) };
const BASES: Record<Phase4Lineage, SimPolicy> = {
  careful: STEALTH_RETURN_POLICY, nofab: fabSkipped, loud: loudCorporate, evaluating: EVALUATING_RETURN_POLICY, deeper: deeperReturner,
  reckless0401: GREEDY_0401,
};

/** A new game with the deal salt already set (#654's report-only parity check; also #729's 0409 rows in `pnpm sim:parity`). */
export function salted(reg: ContentRegistry, salt: number): GameState {
  const fresh = createInitialState(reg);
  return { ...fresh, campaign: { ...fresh.campaign, observation: { ...fresh.campaign.observation, salt } } };
}

/**
 * The policy idles its first `sec` simulated seconds, then plays unchanged (spec revision 4's idle start, #682). It shifts the
 * timing; in every lineage measured it kept the deal parity (#729, docs/TESTING.md).
 */
const idleFirst = (policy: SimPolicy, sec: number): SimPolicy => ({ ...policy, step: (s, reg) => (s.simTimeSec < sec ? s : policy.step(s, reg)) });

/**
 * One ten-hour campaign under campaign rules: `lineage` pressing `lead`, idled `idle` seconds. The reckless first arrival is
 * GREEDY on shipped content without weights escrow (#706's `withoutEscrow`). `salt` presets the deal salt, for the report-only
 * parity check of `pnpm sim:parity` (#654 revision 4, MM1-R4-A1); the pinned runs leave it unset.
 */
export function phase4Run(lineage: Phase4Lineage, lead: LeadKey, idle = 0, salt?: number): Phase4Run {
  const lives: Phase4Life[] = [];
  const reg = lineage === 'reckless0401' ? withoutEscrow() : CONTENT;
  const observed = phase4Observer(pressLead(BASES[lineage], lead), lives, LEADS[lead]?.action ?? null);
  const policy = inCampaign(idle === 0 ? observed : idleFirst(observed, idle));
  const report = runPolicySim(reg, policy, salt === undefined ? { maxSimSec: SIM_BUDGET_SEC } : { maxSimSec: SIM_BUDGET_SEC, initialState: salted(reg, salt) });
  return { wipes: report.wipes, simSeconds: report.simSeconds, finalPhase: report.finalPhase, ending: report.ending,
    salt: report.finalState.campaign.observation.salt, lives };
}

/** Lives from 2 on that left Phase 4: the spec's measure. A life the budget cut in Phase 4 is not one. */
export const completeLives = (run: Phase4Run): Phase4Life[] => run.lives.filter((life) => life.life >= 2 && life.phase4At !== null && life.leftPhase4);
/** Lives from 2 on that entered Phase 4 and never left it: cut by the budget or ended by a wipe there. */
export const truncatedLives = (run: Phase4Run): Phase4Life[] => run.lives.filter((life) => life.life >= 2 && life.phase4At !== null && !life.leftPhase4);
/** Mean Phase 4 seconds over complete lives. */
export function meanPhase4(run: Phase4Run): number {
  const lives = completeLives(run);
  return lives.reduce((sum, life) => sum + life.phase4Sec, 0) / Math.max(1, lives.length);
}
/** The reckless first arrival: the first life that entered Phase 4. */
export const firstArrival = (run: Phase4Run): Phase4Life | undefined => run.lives.find((life) => life.phase4At !== null);
