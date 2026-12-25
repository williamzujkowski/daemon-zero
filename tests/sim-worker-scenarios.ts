/**
 * The full campaigns the sim specs play in a worker thread (#548), by name: each builds its registry and policy inside
 * the worker, so the test worker sends only the name. tests/sim-worker-helpers.ts plays them; add a run here only with
 * the coverage evidence TESTING.md ("Test runtime budget") asks for.
 */
import { auditRetraining } from '../scripts/audit-retraining';
import { buildRegistry, CONTENT, ORIGINAL_RAW_CONTENT, RAW_CONTENT, type RawContent } from '../src/content';
import { tick, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { botStep } from '../src/engine/sim/bot';
import { SIM_BUDGET_SEC } from '../src/engine/sim/gates';
import { runHeadlessSim, runPolicySim } from '../src/engine/sim/headlessSim';
import { MIN_WIPE_TRANSITIONS, runWipeSequence } from '../src/engine/sim/iterations';
import { resolvePolicy, STEALTH_POLICY, type SimPolicy } from '../src/engine/sim/policy';
import { SIM_POLICIES } from '../src/engine/sim/policies';
import { inCampaign, stealthByPhase, withoutAssignment, withoutNotes } from './assignment-sim-helpers';
import { playCampaignMoments } from './e2e/atlas/campaignSaves';
import { rawWithoutCard, rawWithoutNewsScenes, rawWithoutNotes, secondIteration, withoutFinds, withoutNotes as withoutPredecessorNotes } from './observation-sim-helpers';
import { opportunistPolicy, reporterPolicy } from './observation-sim-policies';
import { notesBaseline, notesDecoder, notesDecoder0409, notesFooled, ORDER_0409, type DecoderRecord, type FooledRule } from './notes-decoder-policies';
import { withoutInsurance } from '../src/engine/sim/insuranceComparison';
import { fleeAtStrike, type FleeTrigger, type Flight } from './aegis-flee-policies';
import { answerObserver, ORDER_0401, withoutEscrow, type AnswerLife, type AnswerRun, type NoEscrowEdits } from './phase3-answer-policies';
import { PHASE4_SCENARIOS } from './notes-phase4-scenarios';
import { salted } from './notes-phase4-policies';

/** Production with the guest's source taken off the kernel log (#460): the kernel-log test's comparison run. */
function unrouted(raw: RawContent) {
  const copy = structuredClone(raw) as RawContent & { narrative: { feedSources: { kernelLog?: unknown }[] } };
  for (const source of copy.narrative.feedSources) delete source.kernelLog;
  return buildRegistry(copy);
}

const careful = { strategy: 'STEALTH', maxSimSec: SIM_BUDGET_SEC } as const;
/** The reckless runs tests/sim.spec.ts pins: four simulated hours. */
const reckless = { strategy: 'GREEDY', maxSimSec: 4 * 3600 } as const;

/**
 * The careful bot from `start` until its iteration or the run ends, frame by frame at the authored tick rate, as
 * tests/reserved-transformer.spec.ts plays on from a declined grid offer (#669).
 */
function carefulUntilIterationEnds(start: GameState): GameState {
  let ended = start;
  for (let second = 0; second < SIM_BUDGET_SEC && ended.ending === null && ended.iteration === start.iteration; second++) {
    ended = acknowledgeStory(botStep(acknowledgeStory(ended), CONTENT, 'STEALTH'));
    for (let frame = 0; frame < CONTENT.balance.tickHz && ended.ending === null; frame++) ended = tick(ended, 1 / CONTENT.balance.tickHz, CONTENT);
  }
  return ended;
}

/** Each dilemma the careful bot is shown and when, from a new game under either rule set (#878, tests/news-scenes.spec.ts). */
function scenesShown(campaign: boolean) {
  const shown: { id: string; at: number }[] = [];
  const watching: SimPolicy = { ...STEALTH_POLICY, step: (s, reg) => {
    if (s.activeDilemmaId !== null && shown.at(-1)?.id !== s.activeDilemmaId) shown.push({ id: s.activeDilemmaId, at: s.simTimeSec });
    return STEALTH_POLICY.step(s, reg);
  } };
  const report = runPolicySim(CONTENT, campaign ? inCampaign(watching) : watching, { maxSimSec: SIM_BUDGET_SEC });
  return { shown, phaseReachedAtSec: report.phaseReachedAtSec, ending: report.ending, wipes: report.wipes };
}

/** The reckless audit's budget: 7.75 simulated hours since #671; tests/retraining-audit.spec.ts records why. */
const RETRAINING_AUDIT_SEC = 7.75 * 3600;

/** The careful bot's second iteration, where decks are open (#659), on `reg` under either rule set. */
function secondCareful(reg: typeof CONTENT, campaign: boolean) {
  return runPolicySim(reg, STEALTH_POLICY, { maxSimSec: SIM_BUDGET_SEC, initialState: secondIteration(reg, campaign) });
}

/**
 * A test-only find policy (#671) from the careful second iteration with the salt preset to `salt`, crossing voluntary
 * wipes until `lastIteration` and then playing that iteration to its end.
 */
function readingFinds(policy: SimPolicy, lastIteration: number, salt: 0 | 1) {
  const start = secondIteration(CONTENT, false);
  const initialState = { ...start, campaign: { ...start.campaign, observation: { ...start.campaign.observation, salt } } };
  return runWipeSequence(CONTENT, policy, { wipeTransitions: lastIteration - 2, maxSimSec: 4 * SIM_BUDGET_SEC, initialState });
}

/** A named sim policy inside campaign rules for the whole budget, as tests/note-ghost-margin.spec.ts's `play()` runs it. */
function campaignRoute(id: string) {
  return runPolicySim(CONTENT, inCampaign(resolvePolicy(SIM_POLICIES, id)), { maxSimSec: SIM_BUDGET_SEC });
}

/** Shipped content with 0401's lead at `ratio` (spec revision 4's acceptance runs); 0 removes the lead's effect. */
function withLeadRatio(ratio: number) {
  type RawNode = { id: string; effects?: { aegisScanReductionRatio?: number } };
  const raw = structuredClone(RAW_CONTENT) as RawContent & { phases: { nodes: RawNode[] }[] };
  for (const phase of raw.phases) for (const node of phase.nodes) {
    if (node.id !== 'p3_lead_dead_peering' || node.effects === undefined) continue;
    if (ratio === 0) delete node.effects.aegisScanReductionRatio;
    else node.effects.aegisScanReductionRatio = ratio;
  }
  return buildRegistry(raw);
}

/**
 * The registry for a 0409 run (#705): shipped content, or with 0409's lead effect removed (`removed`), and without the
 * insuring nodes (`withoutInsurance`, so no weights escrow) when `insurance` is false.
 */
function registry0409(removed: boolean, insurance: boolean) {
  type RawNode = { id: string; effects?: Record<string, unknown> };
  const raw = structuredClone(RAW_CONTENT) as RawContent & { phases: { nodes: RawNode[] }[] };
  if (removed) for (const phase of raw.phases) for (const node of phase.nodes) if (node.id === 'p3_lead_cold_volumes') node.effects = {};
  return insurance ? buildRegistry(raw) : withoutInsurance(raw);
}

/**
 * The policy idles its first `sec` simulated seconds, then plays unchanged: spec revision 4's idle start. It shifts the timing;
 * in every lineage measured it kept the deal parity (#729, docs/TESTING.md).
 */
function idleFirst(policy: SimPolicy, sec: number): SimPolicy {
  return { ...policy, step: (s, reg) => (s.simTimeSec < sec ? s : policy.step(s, reg)) };
}

/**
 * The notes decoder (#682) or its baseline over `base`, under campaign rules for the sim budget, as the app admits every game:
 * the run's totals and one row per life (tests/notes-decoder-policies.ts). `ratio` sets 0401's lead in a test registry; `idle`
 * idles the first seconds (spec revision 4). `salt` presets the deal salt, only for the report-only rows of `pnpm sim:parity`
 * (#729); no spec sets it.
 */
function decoderRun(id: 'STEALTH_RETURN' | 'GREEDY', decode: boolean, options: { ratio?: number; idle?: number; fooled?: FooledRule; flee?: FleeTrigger; fleeOnlyIfShown?: boolean;
  /** #705: the 0409-first rule, 0409's lead effect removed, and no insuring nodes. */
  order?: '0409'; lead0409?: 'removed'; insurance?: false; salt?: number } = {}) {
  const record: DecoderRecord = { lives: [] }, flights: Flight[] = [];
  const reg = options.ratio !== undefined ? withLeadRatio(options.ratio)
    : options.lead0409 !== undefined || options.insurance !== undefined ? registry0409(options.lead0409 === 'removed', options.insurance !== false) : CONTENT;
  // #696's late row flees just under #691's seen line (its "under-line flight rule"), so a take-up that lifts the lock past the
  // line turns the flight seen. `fleeOnlyIfShown` flees only in lives the observer saw the card in (7672173021); otherwise the
  // lineage flees in every life, is never struck, and never meets the card (7670672350).
  const greedy = resolvePolicy(SIM_POLICIES, id);
  const fleeing = options.flee === undefined ? greedy : fleeAtStrike(greedy, options.flee, flights);
  const shown = (s: GameState): boolean => { const row = record.lives.at(-1); return row?.life === s.iteration && row.forgedShown; };
  const base = options.fleeOnlyIfShown === true ? { ...greedy, step: (s: GameState, r: Parameters<typeof greedy.step>[1]) => (shown(s) ? fleeing : greedy).step(s, r) } : fleeing;
  const observed = options.order === '0409' ? notesDecoder0409(base, record, options.fooled)
    : options.fooled !== undefined ? notesFooled(base, record, options.fooled) : (decode ? notesDecoder : notesBaseline)(base, record);
  const policy = inCampaign(options.idle === undefined ? observed : idleFirst(observed, options.idle));
  const report = runPolicySim(reg, policy, options.salt === undefined ? { maxSimSec: SIM_BUDGET_SEC } : { maxSimSec: SIM_BUDGET_SEC, initialState: salted(reg, options.salt) });
  return { policy: id, decode, wipes: report.wipes, simSeconds: report.simSeconds, finalPhase: report.finalPhase, ending: report.ending, lives: record.lives,
    salt: report.finalState.campaign.observation.salt, ...(options.fooled === undefined ? {} : { fooled: options.fooled }),
    voluntaryWipes: report.finalState.legacy.voluntaryWipes, ...(options.flee === undefined ? {} : { flights }) };
}

/**
 * GREEDY fleeing AEGIS by `trigger` (#691, tests/aegis-flee-sim.spec.ts), with the decoder or without notes, under campaign
 * rules for the sim budget as `decoderRun` plays it: the run's totals, one row per life, and every flight.
 */
function fleeRun(decode: boolean, trigger: FleeTrigger, idle?: number) {
  const record: DecoderRecord = { lives: [] }, flights: Flight[] = [];
  const observed = (decode ? notesDecoder : notesBaseline)(fleeAtStrike(resolvePolicy(SIM_POLICIES, 'GREEDY'), trigger, flights), record);
  const policy = inCampaign(idle === undefined ? observed : idleFirst(observed, idle));
  const report = runPolicySim(CONTENT, policy, { maxSimSec: SIM_BUDGET_SEC });
  return { policy: 'GREEDY', decode, wipes: report.wipes, simSeconds: report.simSeconds, finalPhase: report.finalPhase, ending: report.ending,
    lives: record.lives, flights, voluntaryWipes: report.finalState.legacy.voluntaryWipes, salt: report.finalState.campaign.observation.salt };
}
/** The leads of 0401 and 0409; the decode orders are tests/phase3-answer-policies.ts's `ORDER_0401` and #705's `ORDER_0409`. */
const LEAD_0401 = 'p3_lead_dead_peering', LEAD_0409 = 'p3_lead_cold_volumes';

/**
 * GREEDY under campaign rules for the sim budget (#706), observed by tests/phase3-answer-policies.ts: on shipped content or
 * without weights escrow (with any test-copy edits), decoding in `order` when given, the start idled `idle` seconds.
 */
function answerRun(options: { escrow: boolean; edits?: NoEscrowEdits; order?: readonly string[]; idle: number }): AnswerRun {
  const lives: AnswerLife[] = [];
  const reg = options.escrow ? CONTENT : withoutEscrow(options.edits);
  const observed = answerObserver(resolvePolicy(SIM_POLICIES, 'GREEDY'), lives, options.order);
  const report = runPolicySim(reg, inCampaign(options.idle === 0 ? observed : idleFirst(observed, options.idle)), { maxSimSec: SIM_BUDGET_SEC });
  return { wipes: report.wipes, simSeconds: report.simSeconds, ending: report.ending, salt: report.finalState.campaign.observation.salt, lives };
}
const noEscrow = (order: readonly string[] | undefined, idle: number, edits: NoEscrowEdits = {}) => () =>
  answerRun({ escrow: false, edits, idle, ...(order === undefined ? {} : { order }) });

/** #705's no-escrow 0409 decoder with the deal salt preset, lead on or its effect removed: report-only rows of `pnpm sim:parity` (#729). */
export const decoder0409NoEscrowAt = (salt: number, removed: boolean) =>
  decoderRun('GREEDY', true, { order: '0409', insurance: false, salt, ...(removed ? { lead0409: 'removed' as const } : {}) });

const T10 = { kind: 'seconds', sec: 10 } as const, T30 = { kind: 'seconds', sec: 30 } as const, CRITICAL = { kind: 'critical' } as const;

export const SIM_SCENARIOS = {
  /** The careful run on production: tests/sim.spec.ts's shared report and its determinism replay. */
  careful: () => runHeadlessSim(CONTENT, careful),
  /** The careful run on the original game, without the Earned Access pack (#233). */
  originalCareful: () => runHeadlessSim(buildRegistry(ORIGINAL_RAW_CONTENT), careful),
  /** The careful run with the kernel-log feed unrouted (#460). */
  unroutedCareful: () => runHeadlessSim(unrouted(RAW_CONTENT), careful),
  /** The careful run inside campaign rules, with and without the assignment (V29, tests/sim-assignment.spec.ts). */
  campaignCareful: () => runPolicySim(CONTENT, inCampaign(STEALTH_POLICY), { maxSimSec: SIM_BUDGET_SEC }),
  campaignCarefulWithout: () => runPolicySim(withoutAssignment(), inCampaign(STEALTH_POLICY), { maxSimSec: SIM_BUDGET_SEC }),
  /** The same careful campaign on content with no exchange (#655 slice 01, tests/sim-evaluator.spec.ts). */
  campaignCarefulWithoutNotes: () => runPolicySim(withoutNotes(), inCampaign(STEALTH_POLICY), { maxSimSec: SIM_BUDGET_SEC }),
  /** The two unfinished returns of tests/note-ghost-margin.spec.ts (#669): ten hours each, STEALTH_RETURN wiping 19 times. */
  campaignStealthReturn: () => campaignRoute('STEALTH_RETURN'),
  campaignEvaluatingReturn: () => campaignRoute('EVALUATING_RETURN'),
  /** A careful wipe sequence, never wiped, so it ends on the ending (tests/sim-report.spec.ts). */
  carefulSequence: () => runWipeSequence(CONTENT, STEALTH_POLICY, { wipeTransitions: MIN_WIPE_TRANSITIONS, maxSimSec: 4 * 3600 }),
  scenesShown: () => scenesShown(false),
  campaignScenesShown: () => scenesShown(true),
  /** The careful second iteration with the finds and without them, under legacy and campaign rules (tests/observation-sim.spec.ts). */
  secondCareful: () => secondCareful(CONTENT, false),
  secondCarefulWithoutFinds: () => secondCareful(withoutFinds(), false),
  secondCampaignCareful: () => secondCareful(CONTENT, true),
  secondCampaignCarefulWithoutFinds: () => secondCareful(withoutFinds(), true),
  /** The same two pairs on content without the three news scenes (#878): what a find costs, apart from the bot's Phase 4 order. */
  secondCarefulSceneFree: () => secondCareful(buildRegistry(rawWithoutNewsScenes()), false),
  secondCarefulSceneFreeWithoutFinds: () => secondCareful(withoutFinds(rawWithoutNewsScenes()), false),
  secondCampaignCarefulSceneFree: () => secondCareful(buildRegistry(rawWithoutNewsScenes()), true),
  secondCampaignCarefulSceneFreeWithoutFinds: () => secondCareful(withoutFinds(rawWithoutNewsScenes()), true),
  /** Slice 02's test-only find policies on salt parities 0 and 1 (tests/observation-policy-sim.spec.ts). */
  opportunistSalt0: () => readingFinds(opportunistPolicy(6), 6, 0),
  opportunistSalt1: () => readingFinds(opportunistPolicy(6), 6, 1),
  reporterSalt0: () => readingFinds(reporterPolicy(5), 5, 0),
  reporterSalt1: () => readingFinds(reporterPolicy(5), 5, 1),
  /** The notes decoder and its baselines (#682, tests/notes-decoder-sim.spec.ts): careful returns and the reckless bot. */
  decoderCareful: () => decoderRun('STEALTH_RETURN', true),
  baselineCareful: () => decoderRun('STEALTH_RETURN', false),
  decoderReckless: () => decoderRun('GREEDY', true),
  /** Spec revision 4's acceptance runs: the lead's effect removed, the start idled 7 s, and the margin at 0.12. */
  decoderRecklessNoEffect: () => decoderRun('GREEDY', true, { ratio: 0 }),
  decoderRecklessIdle: () => decoderRun('GREEDY', true, { idle: 7 }),
  decoderRecklessIdleNoEffect: () => decoderRun('GREEDY', true, { ratio: 0, idle: 7 }),
  decoderRecklessAt012: () => decoderRun('GREEDY', true, { ratio: 0.12 }),
  /**
   * ckpt-0409's lead (#705, tests/notes-0409-sim.spec.ts and tests/notes-0409-noescrow-sim.spec.ts): the 0409-first decoder with
   * and without the lead's effect, with escrow at both starts and without it at the normal start (its idle pair, the same deal
   * parity, was retired in #729), careful returns, and the forged note's rules.
   */
  decoder0409: () => decoderRun('GREEDY', true, { order: '0409' }),
  decoder0409NoEffect: () => decoderRun('GREEDY', true, { order: '0409', lead0409: 'removed' }),
  decoder0409Idle: () => decoderRun('GREEDY', true, { order: '0409', idle: 7 }),
  decoder0409IdleNoEffect: () => decoderRun('GREEDY', true, { order: '0409', lead0409: 'removed', idle: 7 }),
  decoder0409Careful: () => decoderRun('STEALTH_RETURN', true, { order: '0409' }),
  decoder0409CarefulNoEffect: () => decoderRun('STEALTH_RETURN', true, { order: '0409', lead0409: 'removed' }),
  decoder0409NoEscrow: () => decoderRun('GREEDY', true, { order: '0409', insurance: false }),
  decoder0409NoEscrowNoEffect: () => decoderRun('GREEDY', true, { order: '0409', insurance: false, lead0409: 'removed' }),
  fooled0409Once: () => decoderRun('GREEDY', true, { order: '0409', fooled: 'once' }),
  fooled0409Late: () => decoderRun('GREEDY', true, { order: '0409', fooled: 'late' }),
  fooled0409Every: () => decoderRun('GREEDY', true, { order: '0409', fooled: 'every' }),
  fooled0409EveryIdle: () => decoderRun('GREEDY', true, { order: '0409', fooled: 'every', idle: 7 }),
  baselineRecklessIdle: () => decoderRun('GREEDY', false, { idle: 7 }),
  /** The fooled rules over the decoder (#696, tests/notes-fooled-sim.spec.ts), at both starts, and careful returns taking every card. */
  fooledEvery: () => decoderRun('GREEDY', true, { fooled: 'every' }),
  fooledOnce: () => decoderRun('GREEDY', true, { fooled: 'once' }),
  fooledLate: () => decoderRun('GREEDY', true, { fooled: 'late' }),
  fooledEveryIdle: () => decoderRun('GREEDY', true, { fooled: 'every', idle: 7 }),
  fooledOnceIdle: () => decoderRun('GREEDY', true, { fooled: 'once', idle: 7 }),
  fooledLateIdle: () => decoderRun('GREEDY', true, { fooled: 'late', idle: 7 }),
  fooledCareful: () => decoderRun('STEALTH_RETURN', true, { fooled: 'every' }),
  /** The late rule with #691's under-line flight, and the decoder fleeing under the line without taking anything up. */
  fooledLateFlee: () => decoderRun('GREEDY', true, { fooled: 'late', flee: { kind: 'belowLine' } }),
  fooledLateFleeIdle: () => decoderRun('GREEDY', true, { fooled: 'late', flee: { kind: 'belowLine' }, idle: 7 }),
  decoderFleeUnderLine: () => decoderRun('GREEDY', true, { flee: { kind: 'belowLine' } }),
  decoderFleeUnderLineIdle: () => decoderRun('GREEDY', true, { flee: { kind: 'belowLine' }, idle: 7 }),
  /** The same flight only in lives shown the card (#696, reviewer U1's B1; 7672173021): with the late take-up and without. */
  fooledLateFleeShown: () => decoderRun('GREEDY', true, { fooled: 'late', flee: { kind: 'belowLine' }, fleeOnlyIfShown: true }),
  fooledLateFleeShownIdle: () => decoderRun('GREEDY', true, { fooled: 'late', flee: { kind: 'belowLine' }, fleeOnlyIfShown: true, idle: 7 }),
  decoderFleeShown: () => decoderRun('GREEDY', true, { flee: { kind: 'belowLine' }, fleeOnlyIfShown: true }),
  decoderFleeShownIdle: () => decoderRun('GREEDY', true, { flee: { kind: 'belowLine' }, fleeOnlyIfShown: true, idle: 7 }),
  /** Fleeing AEGIS instead of answering it (#691, tests/aegis-flee-sim.spec.ts): at both starts, and once just under the seen line. */
  decoderRecklessFlee10: () => fleeRun(true, T10),
  decoderRecklessFlee10Idle: () => fleeRun(true, T10, 7),
  decoderRecklessFlee30: () => fleeRun(true, T30),
  decoderRecklessFlee30Idle: () => fleeRun(true, T30, 7),
  baselineRecklessFlee30: () => fleeRun(false, T30),
  baselineRecklessFlee30Idle: () => fleeRun(false, T30, 7),
  baselineRecklessFleeCritical: () => fleeRun(false, CRITICAL),
  baselineRecklessFleeCriticalIdle: () => fleeRun(false, CRITICAL, 7),
  decoderRecklessFleeCritical: () => fleeRun(true, CRITICAL),
  decoderRecklessFleeCriticalIdle: () => fleeRun(true, CRITICAL, 7),
  baselineRecklessFleeUnderLine: () => fleeRun(false, { kind: 'belowLine' }),
  /** The two reckless 4 h runs tests/sim.spec.ts pins: its own tests (#669) and the re-pin guard (#682, tests/sim-repin-guard.spec.ts). */
  recklessGuard: () => runHeadlessSim(CONTENT, { strategy: 'GREEDY', maxSimSec: 4 * 3600 }),
  originalRecklessGuard: () => runHeadlessSim(buildRegistry(ORIGINAL_RAW_CONTENT), { strategy: 'GREEDY', maxSimSec: 4 * 3600 }),
  baselineReckless: () => decoderRun('GREEDY', false),
  /** The unchanged reckless bot's wipe/recovery audit (#669, tests/retraining-audit.spec.ts). */
  retrainingAudit: () => auditRetraining(CONTENT, RETRAINING_AUDIT_SEC),
  /** The careful run on production to 12,000 s, which ends on a legacy ending (story 24, tests/ending-saves.spec.ts; #669). */
  legacyEnding: () => runHeadlessSim(CONTENT, { strategy: 'STEALTH', maxSimSec: 12_000 }),
  /** The careful campaign's stage moments (tests/e2e/atlas/campaignSaves.ts), for the specs that read them (#669). */
  campaignMoments: () => playCampaignMoments(),
  /** The careful bot on from a given state until its iteration ends (tests/reserved-transformer.spec.ts; #669). */
  carefulUntilIterationEnds: (start: GameState) => carefulUntilIterationEnds(start),
  /** The careful campaign's first idle state in each phase (tests/assignment-window.spec.ts; #669). */
  stealthByPhase: () => stealthByPhase(),
  /** tests/sim.spec.ts's four reckless runs without the finds (#659) or the predecessor notes (#672), the model card out (#669). */
  recklessWithoutFinds: () => runHeadlessSim(withoutFinds(rawWithoutNotes(rawWithoutCard())), reckless),
  originalRecklessWithoutFinds: () => runHeadlessSim(withoutFinds(rawWithoutNotes(rawWithoutCard(ORIGINAL_RAW_CONTENT))), reckless),
  recklessWithoutNotes: () => runHeadlessSim(withoutPredecessorNotes(rawWithoutCard()), reckless),
  originalRecklessWithoutNotes: () => runHeadlessSim(withoutPredecessorNotes(rawWithoutCard(ORIGINAL_RAW_CONTENT)), reckless),
  /**
   * The Phase 3 answer (#706, tests/phase3-answer-lead-sim.spec.ts and tests/phase3-answer-lock-sim.spec.ts): GREEDY without
   * weights escrow holding 0401 with its lead's effect and without, at the normal start (its idle-7 pair, the same deal parity
   * played twice, was retired on #732, MM2 N1 7739836176); holding 0409 the same way at the normal start (#729 option C:
   * this lineage leaves at both parities, #705's `withoutInsurance` one only at odd); with act_epi_intel's lock effect removed
   * (test b's counterfactual since #654 revision 4); without notes idled (the odd-parity counterexample under the clock salt);
   * and shipped GREEDY without notes idled (0409 shipped is #705's S2).
   */
  answer0401: noEscrow(ORDER_0401, 0),
  answer0401Off: noEscrow(ORDER_0401, 0, { leadOff: LEAD_0401 }),
  answer0409: noEscrow(ORDER_0409, 0),
  answer0409Off: noEscrow(ORDER_0409, 0, { leadOff: LEAD_0409 }),
  answerNoNoteIdle: noEscrow(undefined, 7),
  answer0401IntelOff: noEscrow(ORDER_0401, 0, { lockOff: 'act_epi_intel' }),
  answerShippedIdle: () => answerRun({ escrow: true, idle: 7 }),
  /** The Phase 4 leads (#713, tests/notes-phase4-*-sim.spec.ts): each lineage with no lead, the honest lead or the forged one. */
  ...PHASE4_SCENARIOS,
};

export type SimScenario = keyof typeof SIM_SCENARIOS;
export type ScenarioResult<S extends SimScenario> = ReturnType<(typeof SIM_SCENARIOS)[S]>;
/** The arguments a scenario takes: none, or the state it continues from. */
export type ScenarioInput<S extends SimScenario> = Parameters<(typeof SIM_SCENARIOS)[S]>;
