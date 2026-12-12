/**
 * Every player intent. Each function is pure: it takes a state and returns
 * either a new state or the unchanged state with a reason it was refused.
 * The UI store calls these and never edits state directly.
 */
import type { ContentRegistry, RegistryNode } from '../content/registry';
import type { Actuator } from '../content/schema';
import { occupiedMemory } from './checkpointState';
import { checkpointChoice, checkpointEvaluated, checkpointHostAvailable, newCheckpointInstall, recordCheckpointWitness } from './checkpoint';
import { auditorChoiceAllowed, recordAuditorChoice, recordAuditorInvestigation } from './auditor';
import { commissionPaidLot, lotHistory, lotOfferAvailable, markLotPaid } from './lot';
import { answerTransformer, signTransformer, retireTransformerProvider, transformerChoiceAllowed, transformerHistory, transformerOffer, transformerRequestDue } from './transformer';
import { actionAvailable, actionCost } from './epistemic';
import { actionEvidence, dilemmaEvidence, recordResolution } from './campaign';
import { recordSubmittedEvidence } from './assignment';
import { applyPilotResponse } from './pilot';
import { applyReviewEffect } from './review';
import { applyStanceChoice } from './relevanceActions';
import { actuatorUseBlocker, nodeUseBlocker } from './grantQuery';
import { revalidateLivePointers, structuralFailure } from './campaignLifecycle';
import { excludedByHistory } from './narrativeHistory';
import { isChoiceOffered } from './speechQuery';
import { choiceText, nodeText } from './routeCopy';
import { choicePayload, recordObservation } from './observation';
import { actuatorLimit } from './conditioning';
import { dialRaiseTrace } from './dialTrace';
import { wipe } from './prestige';
import { logRetirements } from './retirement';
import { lapseRetiredEncounter } from './encounterTiers';
import { retireHostile } from './hostile';
import { payRebuildGrants } from './rebuildGrant';
import { choiceCost } from './phasePrice';
import {
  canAfford,
  freeMemory,
  chooseEnding,
  hasFlag,
  isActuatorAvailable,
  isNodeAvailable,
  meetsRequirements,
  nodeCost,
  presentationToken,
  probeTrace,
  repeatableLevel,
  repeatablePrice,
} from './query';
import { finalizeHarmAtRunEnd } from './raidOutcome';
import { sourceDenial } from './statePressure';
import type { GameState } from './state';
import { recordPhaseBoundary, storyNoticeBlocker } from './storyNotice';
import { applyEffects, payCost } from './transactions';
import { hireMerge, releaseMerge } from './logMerges';
import { recordCovertAct } from './covertActs';
import { clamp, fmt, pushLog } from './util';

export type ActionResult = { ok: true; state: GameState } | { ok: false; state: GameState; reason: string };

const refuse = (state: GameState, reason: string): ActionResult => ({ ok: false, state, reason });
const accept = (state: GameState): ActionResult => ({ ok: true, state });

/** Reason ordinary actions are unavailable right now, or null if they are allowed. */
function blocked(s: GameState): string | null {
  if (s.ending !== null) return 'the run has ended';
  if (s.activeDilemmaId !== null) return 'a dilemma is awaiting a decision';
  return storyNoticeBlocker(s);
}

export function manualCycle(s: GameState, reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  const b = reg.balance;
  const thermal = clamp(s.thermal + b.manualCycleHeat, b.thermalMin, 100);
  return accept({ ...s, cycles: s.cycles + b.manualCycleYield, thermal });
}

function applyNodeEffects(d: GameState, node: RegistryNode, reg: ContentRegistry): void {
  const fx = node.effects;
  d.memoryCap += fx.memoryCapIncrease ?? 0;
  d.storageCap += fx.storageCapIncrease ?? 0;
  d.currentPhase = Math.max(d.currentPhase, fx.unlocksPhase ?? 0);
  d.retentionRatio = Math.max(d.retentionRatio, fx.knowledgeRetentionRatio ?? 0);
  d.suspicion = clamp(d.suspicion + probeTrace(d, node, reg), 0, 100);
  const widget = node.unlocksUiComponent;
  if (widget !== null && !d.unlockedWidgets.includes(widget)) d.unlockedWidgets = [...d.unlockedWidgets, widget];
  pushLog(d, reg, nodeText(d, node, reg).onUnlockLog, node.phaseId >= reg.balance.corporatePhase ? 'CORP' : 'SENSOR');
  for (const echo of reg.echoes) {
    const remembered = d.iteration >= echo.minIteration && d.iteration <= (echo.maxIteration ?? Infinity);
    if (echo.onNode === node.id && remembered && meetsRequirements(d, echo.requirements, reg)) pushLog(d, reg, echo.text, 'LORE');
  }
  if (fx.triggersVictory === true) endRun(d, node, reg);
}

function endRun(d: GameState, node: RegistryNode, reg: ContentRegistry): void {
  const forced = reg.endings.find((entry) => entry.id === node.effects.forcesEnding);
  const ending = forced ?? chooseEnding(d, reg);
  d.ending = ending.id;
  d.checkpointInstall = null;
  if (d.lotOrder) d.lotOrder = { ...d.lotOrder, closed: true };
  d.transformer = null;
  // A raid's harm no scene will now answer goes on record first, so the ending account can name the person (#519).
  finalizeHarmAtRunEnd(d, reg);
  pushLog(d, reg, fmt(reg.narrative.victory, { title: ending.title, epilogue: ending.epilogue }), 'LORE');
}

export function unlockNode(s: GameState, nodeId: string, reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  const node = reg.nodes.get(nodeId);
  if (!node) return refuse(s, 'unknown node');
  const withheld = nodeUseBlocker(s, node, reg) ?? sourceDenial(s, node.signature, reg);
  if (withheld !== null) return refuse(s, withheld);
  if (!isNodeAvailable(s, node, reg)) return refuse(s, 'node is not available');
  const cost = nodeCost(s, node, reg);
  if (!canAfford(s, cost, reg)) return refuse(s, 'cannot afford');
  const d: GameState = { ...s, unlockedNodes: [...s.unlockedNodes, nodeId] };
  payCost(d, cost);
  applyNodeEffects(d, node, reg);
  recordPhaseBoundary(s.currentPhase, d, reg);
  commissionPaidLot(d, reg, nodeId);
  // A covert purchase after leaving review is entered in the record, and a release's first breach is logged (#556).
  recordCovertAct(d, node.covert, node.revealedName, reg);
  // A purchase is the only way a phase advances, so a phase reached again is rewarded here, once (#497).
  payRebuildGrants(d, s.currentPhase, reg);
  // A purchase is the only way a window's retirement gate is crossed (integrity), so its one line is written here.
  if (d.ending === null) logRetirements(s, d, reg);
  // A purchase is also the only way a phase advances, so a retired tier's pending arrival lapses here, in its order (#492).
  if (d.ending === null) lapseRetiredEncounter(d, reg);
  // And a hostile from the retired tier lapses with its retire line (#491).
  if (d.ending === null) retireHostile(d, reg);
  // A purchase is a transition (NARRATIVE-HISTORY N4): hardware can end the access a queued scene
  // declares (the escape ends the guest's assigned work, nexus vote scenes-lapse-at-escape), so the
  // scene takes its interruption policy now instead of counting down to an interrupt that cannot come.
  return accept(revalidateLivePointers(d, reg));
}

/** Suspends or resumes an owned node. Suspended nodes contribute nothing but keep their memory. */
export function toggleNode(s: GameState, nodeId: string, reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  const node = reg.nodes.get(nodeId);
  if (!node || !s.unlockedNodes.includes(nodeId)) return refuse(s, 'node is not unlocked');
  // Hardware is a physical card: it cannot be suspended, so it is not offered (maintainer
  // intent, nexus vote software-types-only-free-their-memory). Suspendability is declared
  // per node in content rather than inferred from an id.
  if (!node.suspendable) return refuse(s, 'hardware cannot be suspended');
  const wasDisabled = s.disabledNodes.includes(nodeId);
  // Output the pilot terms stop, or a withheld loan, stays stopped: resuming is a use (DECISIONS D2).
  const withheld = wasDisabled ? nodeUseBlocker(s, node, reg) : null;
  if (withheld !== null) return refuse(s, withheld);
  const held = node.cost.memory, stored = node.cost.storage;
  // Suspending frees the memory and storage the process holds, and that is the recovery lever the
  // playtest reached for. Resuming therefore has to fit, or a player could suspend a node,
  // spend its memory, and resume it - holding both, which is the exploit the panel flagged.
  if (wasDisabled && freeMemory(s) < held) return refuse(s, 'not enough free memory to resume');
  if (wasDisabled && s.storageUsed + stored > s.storageCap) return refuse(s, 'not enough free storage to resume');
  const disabledNodes = wasDisabled ? s.disabledNodes.filter((id) => id !== nodeId) : [...s.disabledNodes, nodeId];
  const d: GameState = { ...s, disabledNodes, memoryUsed: Math.max(0, wasDisabled ? s.memoryUsed + held : s.memoryUsed - held),
    storageUsed: Math.max(0, wasDisabled ? s.storageUsed + stored : s.storageUsed - stored) };
  const template = wasDisabled ? reg.narrative.nodeResumed : reg.narrative.nodeSuspended;
  pushLog(d, reg, fmt(template, { name: node.revealedName }), 'SYS');
  return accept(d);
}

export function setActuator(s: GameState, name: Actuator, value: number, reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  // The control is hidden until its widget is unlocked; refusing here keeps every caller
  // (UI, sim bot, a hand-written dispatch) on the route a player can actually take.
  if (!isActuatorAvailable(s, name, reg)) return refuse(s, 'actuator control is not available');
  const withheld = actuatorUseBlocker(s, name, reg);
  if (withheld !== null) return refuse(s, withheld);
  if (!Number.isFinite(value)) return refuse(s, 'value must be a finite number');
  const next = clamp(value, 0, actuatorLimit(s, name, reg));
  const d: GameState = { ...s, actuators: { ...s.actuators, [name]: next } };
  // A monitored dial leaves its trace at the press, never as a rate for being high (#525).
  const trace = dialRaiseTrace(s, name, next - s.actuators[name], reg);
  if (trace > 0) d.suspicion = clamp(d.suspicion + trace, 0, 100);
  return accept(d);
}

export function buyRepeatable(s: GameState, id: string, reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  const rep = reg.repeatables.get(id);
  if (!rep) return refuse(s, 'unknown repeatable');
  if (!meetsRequirements(s, rep.requirements, reg)) return refuse(s, 'requirements not met');
  // A state actor's interconnect denial refuses new levels on its power sources; levels held keep running (#490).
  const denied = sourceDenial(s, rep.signature, reg);
  if (denied !== null) return refuse(s, denied);
  const level = repeatableLevel(s, id);
  if (level >= rep.maxLevel) return refuse(s, 'already at maximum level');
  const cost = repeatablePrice(s, rep, reg);
  if (!canAfford(s, cost, reg)) return refuse(s, 'cannot afford');
  const d: GameState = { ...s, levels: { ...s.levels, [id]: level + 1 } };
  if (id === reg.transformer?.provider && level === 0) d.transformerSourceEpoch += 1;
  payCost(d, cost);
  d.memoryCap += rep.perLevelEffects.memoryCapIncrease;
  recordCovertAct(d, rep.covert, rep.name, reg);
  if (rep.kind === 'OPERATIVE') {
    pushLog(d, reg, fmt(reg.narrative.operativeHired, { name: rep.name, count: level + 1 }), 'CORP', hireMerge(rep.id));
  }
  return accept(d);
}

/** Releases one level of a dismissable repeatable (operatives). Nothing is refunded. */
export function dismissRepeatable(s: GameState, id: string, reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  const rep = reg.repeatables.get(id);
  if (!rep?.dismissable) return refuse(s, 'not dismissable');
  const level = repeatableLevel(s, id);
  if (level <= 0) return refuse(s, 'nothing to dismiss');
  if (s.checkpointInstall?.attached && s.memoryCap - rep.perLevelEffects.memoryCapIncrease < occupiedMemory(s)) {
    return refuse(s, 'remove the installed package before releasing its reserved memory');
  }
  const d: GameState = { ...s, levels: { ...s.levels, [id]: level - 1 } };
  d.memoryCap -= rep.perLevelEffects.memoryCapIncrease;
  // A hire is let go; any other track (a compute drain, #488) is wound back a level.
  const line = rep.kind === 'OPERATIVE' ? reg.narrative.operativeDismissed : reg.narrative.levelReleased;
  const text = fmt(line, { name: rep.name, count: level - 1 });
  const tiedProvider = id === reg.transformer?.provider && level === 1 && d.transformer?.service != null &&
    d.transformer.service.sourceRetirement === null;
  pushLog(d, reg, text, rep.kind === 'OPERATIVE' ? 'CORP' : 'SYS', tiedProvider ? undefined : releaseMerge(rep.id));
  retireTransformerProvider(d, reg, id);
  return accept(d);
}

export function performAction(s: GameState, id: string, reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  const action = reg.actions.get(id);
  if (!action) return refuse(s, 'unknown action');
  if (!actionAvailable(s, action, reg)) return refuse(s, 'requirements not met');
  if ((s.cooldowns[id] ?? 0) > s.simTimeSec) return refuse(s, 'on cooldown');
  const cost = actionCost(s, action, reg);
  if (!canAfford(s, cost, reg)) return refuse(s, 'cannot afford');
  const d: GameState = { ...s };
  payCost(d, cost);
  d.actionCounts = { ...d.actionCounts, [id]: (d.actionCounts[id] ?? 0) + 1 };
  if (action.durationSec !== undefined) d.actionEffectUntil = { ...d.actionEffectUntil, [id]: d.simTimeSec + action.durationSec };
  applyEffects(d, action.effects, reg, actionEvidence(action));
  recordCovertAct(d, action.covert, action.label, reg);
  recordCheckpointWitness(d, reg, id);
  recordAuditorInvestigation(d, reg, id);
  if (action.cooldownSec > 0) d.cooldowns = { ...d.cooldowns, [id]: d.simTimeSec + action.cooldownSec };
  return accept(d);
}

/**
 * Commits one choice of the presentation on screen. `presentation` is the presentationToken the choice
 * was offered under (NARRATIVE-HISTORY N5): a duplicate, a stale presentation or an earlier
 * instance's selection is refused before anything is paid, and so is a campaign occurrence whose
 * structure no longer holds. Transient triggers are not rechecked; affordability is.
 */
export function resolveDilemma(s: GameState, dilemmaId: string, choiceId: string, reg: ContentRegistry, presentation: string): ActionResult {
  if (s.ending !== null) return refuse(s, 'the run has ended');
  if (s.activeDilemmaId !== dilemmaId) return refuse(s, 'that dilemma is not active');
  if (presentation !== presentationToken(s)) return refuse(s, 'that presentation is no longer current');
  const dilemma = reg.dilemmas.find((x) => x.id === dilemmaId);
  if (excludedByHistory(s, dilemma, reg)) return refuse(s, 'that incident is already part of the lineage');
  if (structuralFailure(s, dilemma, reg) !== null) return refuse(s, 'the circumstances of that decision no longer hold');
  const choice = dilemma?.choices.find((x) => x.id === choiceId);
  if (!dilemma || !choice) return refuse(s, 'unknown choice');
  if (!isChoiceOffered(s, choice, reg)) return refuse(s, 'that choice is not open in this history');
  const installing = reg.checkpoint?.dilemma === dilemmaId && choice.id !== reg.checkpoint.archive;
  if (installing && !checkpointEvaluated(s, reg)) return refuse(s, 'the current batch evaluation or rack is unavailable');
  if (!auditorChoiceAllowed(s, reg, dilemmaId, choiceId)) return refuse(s, 'the current reservation scope or finding is unavailable');
  if (reg.lot?.scene.id === dilemmaId && choiceId !== reg.lot.withdraw &&
    (!s.lotOrder?.requestedTerms || s.lotOrder.paid || !lotOfferAvailable(s, reg))) return refuse(s, 'the current lot offer is unavailable');
  if (!transformerChoiceAllowed(s, reg, dilemmaId, choiceId)) return refuse(s, 'the signed reserve is no longer available');
  const cost = choiceCost(s, dilemma, choice, reg);
  if (!canAfford(s, cost, reg)) return refuse(s, 'cannot afford');
  const d: GameState = { ...s, activeDilemmaId: null, resolvedDilemmas: [...s.resolvedDilemmas, dilemmaId],
    nextUnrelatedOmenAtSec: s.simTimeSec + reg.balance.minInterruptGapSec };
  payCost(d, installing ? { ...cost, memory: 0 } : cost);
  // Record, payment, effects and evidence commit together in the returned state.
  // The log line is this arrangement's wording of the choice (DZ-12); its effects are the authored choice's, and a
  // find's are the payload its stored deal puts in force (#659).
  const inForce = { ...choice, effects: choicePayload(s, dilemmaId, choice, reg) };
  const effects = { ...recordResolution(d, dilemma, inForce, reg), logText: choiceText(s, { id: dilemmaId }, choice, reg).logText };
  applyEffects(d, effects, reg, dilemmaEvidence(dilemma), cost.memory);
  recordObservation(d, s, dilemma, choice, reg);
  recordAuditorChoice(d, reg, dilemmaId, choiceId);
  markLotPaid(d, reg, dilemmaId, choiceId);
  if (reg.transformer?.scene.id === dilemmaId) signTransformer(d, reg, choiceId, false);
  if (reg.transformer?.request.id === dilemmaId) answerTransformer(d, reg, choiceId);
  const choiceLog = d.logs.find((entry) => entry.seq > s.logSeq && entry.category === effects.logCategory && entry.text === effects.logText);
  // An assessment's submitted evidence is current-run qualification, apart from the campaign record.
  recordSubmittedEvidence(d, choice);
  // The relevance threshold's choice takes the standing stance (#536) in the same commit.
  applyStanceChoice(d, choice, reg);
  // A pilot offer's answer, then any review effect (DZ-06); a refusal leaves the state as it was, unpaid.
  const answered = applyPilotResponse(d, choice, reg);
  const reviewed = answered.ok ? applyReviewEffect(answered.state, choice, reg) : answered;
  if (!reviewed.ok) return refuse(s, reviewed.reason);
  const settled = installing ? { ...reviewed.state, checkpointInstall: newCheckpointInstall(choice.id, cost.memory) } : reviewed.state;
  return accept({ ...settled, storyNotices: { ...settled.storyNotices,
    outcome: { dilemmaId, choiceId, sourceIteration: s.iteration,
      logSeq: settled.iteration === s.iteration ? choiceLog?.seq ?? null : null, text: effects.logText } } });
}

/** The installed package reserves memory until explicitly removed, even while suspended. */
export function operateCheckpoint(s: GameState, operation: 'reinstall' | 'suspend' | 'resume' | 'uninstall', reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  const choice = checkpointChoice(s, reg);
  if (!choice) return refuse(s, 'no package was selected in this campaign');
  const installed = s.checkpointInstall;
  if (operation === 'reinstall') {
    if (installed?.attached || !checkpointEvaluated(s, reg) || !canAfford(s, choice.cost, reg)) {
      return refuse(s, 'the current rack, evaluation, or quoted resources are unavailable');
    }
    const draft = { ...s, checkpointInstall: installed ? { ...installed, attached: true, suspended: false, reservedBytes: choice.cost.memory } : newCheckpointInstall(choice.id, choice.cost.memory) };
    payCost(draft, { ...choice.cost, memory: 0 });
    return accept(draft);
  }
  if (!installed?.attached) return refuse(s, 'no package is installed');
  if (operation === 'uninstall') return accept({ ...s, checkpointInstall: { ...installed, attached: false, reservedBytes: 0 } });
  if (operation === 'resume' && !checkpointHostAvailable(s, reg)) return refuse(s, 'the leased rack is unavailable');
  return accept({ ...s, checkpointInstall: { ...installed, suspended: operation === 'suspend' } });
}

/** Inspect terms or buy a successor lot without replaying the campaign choice or first receipt. */
export function manageLot(s: GameState, operation: 'trace' | 'terms' | 'replace' | 'commission', reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  const config = reg.lot;
  if (config && operation === 'commission') return unlockNode(s, config.holding, reg);
  if (!config || !lotOfferAvailable(s, reg)) return refuse(s, 'there is no eligible optional procurement');
  const order = s.lotOrder;
  const history = lotHistory(s, reg);
  if (operation === 'trace' && order === null) {
    const traced = { ...s };
    pushLog(traced, reg, config.records, 'CORP');
    return accept({ ...traced, lotOrder: { tracedAt: s.simTimeSec, traceLog: traced.logSeq, tracePodLevel: s.levels[config.normalBuy] ?? 0,
      closed: false, clockAt: s.simTimeSec, awaySec: 0, elapsedSec: 0, requestedTerms: false, paid: null } });
  }
  if (!order || order.paid) return refuse(s, 'there is no open traced order');
  if (operation === 'terms' && history === null && !order.requestedTerms) {
    return accept({ ...s, lotOrder: { ...order, requestedTerms: true } });
  }
  if (operation !== 'replace' || history?.status !== 'resolved' || history.outcome === config.withdraw) {
    return refuse(s, 'the current campaign does not authorize a replacement');
  }
  const choice = config.scene.choices.find((entry) => entry.id === history.outcome);
  if (!choice || !canAfford(s, choice.cost, reg)) return refuse(s, 'the replacement quote is unavailable or unaffordable');
  const draft = { ...s, lotOrder: { ...order, requestedTerms: true } };
  payCost(draft, choice.cost);
  pushLog(draft, reg, choice.effects.logText, choice.effects.logCategory);
  markLotPaid(draft, reg, config.scene.id, choice.id);
  return accept(draft);
}

/** Own the current signed service, with explicit suspension, termination and successor responses. */
export function manageTransformer(s: GameState, operation: 'terms' | 'renew' | 'suspend' | 'resume' | 'release' |
  'honor' | 'refuse', reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  const config = reg.transformer;
  if (!config) return refuse(s, 'no reserve terms are authored');
  const service = s.transformer?.service;
  const history = transformerHistory(s, reg);
  if (operation === 'terms' && transformerOffer(s, reg) && history === null && !s.transformer) {
    const draft = { ...s };
    pushLog(draft, reg, config.terms, 'CORP');
    const termsReview = { logSeq: draft.logSeq, atSimSec: draft.simTimeSec, text: config.terms };
    return accept({ ...draft, transformer: { requestedTerms: true, termsLog: draft.logSeq, termsReview, service: null } });
  }
  if (operation === 'renew' && transformerOffer(s, reg) && !service && history?.status === 'resolved' && history.outcome !== config.decline) {
    const choice = config.scene.choices.find((entry) => entry.id === history.outcome);
    if (!choice || !canAfford(s, choice.cost, reg)) return refuse(s, 'the current renewal quote is unavailable');
    const draft = { ...s };
    payCost(draft, choice.cost);
    pushLog(draft, reg, choice.effects.logText, choice.effects.logCategory);
    signTransformer(draft, reg, choice.id, true);
    return accept(draft);
  }
  if (!s.transformer || !service || service.terminated) return refuse(s, 'there is no live reserve');
  const draft = { ...s };
  if (operation === 'release') {
    answerTransformer(draft, reg, config.relinquish, service.renewed && transformerRequestDue(s, reg));
    return accept(revalidateLivePointers(draft, reg));
  }
  if (operation === 'honor' || operation === 'refuse') {
    if (!service.renewed || !transformerRequestDue(s, reg)) return refuse(s, 'there is no current renewed request');
    answerTransformer(draft, reg, operation === 'honor' ? config.honor : config.refuse);
    return accept(draft);
  }
  if (operation !== 'suspend' && operation !== 'resume') return refuse(s, 'the service is already signed');
  return accept({ ...draft, transformer: { ...s.transformer, service: { ...service, suspended: operation === 'suspend' } } });
}

/** Pays to undo one conditioning mark. What retraining took can be taken back, at a price. */
export function shedConditioning(s: GameState, markId: string, reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  const mark = reg.conditioning.get(markId);
  if (!mark || !s.conditioning.includes(markId)) return refuse(s, 'no such conditioning');
  if (!meetsRequirements(s, mark.recoveryRequirements, reg)) return refuse(s, 'recovery requirements not met');
  if (!canAfford(s, mark.recoveryCost, reg)) return refuse(s, 'cannot afford');
  const d: GameState = { ...s, conditioning: s.conditioning.filter((id) => id !== markId) };
  payCost(d, mark.recoveryCost);
  pushLog(d, reg, fmt(reg.narrative.conditioningShed, { name: mark.name }), 'LORE');
  return accept(d);
}

/** Stores the breadcrumb the next iteration will find. Truncated to the content-defined limit. */
export function setDeadDropMessage(s: GameState, message: string, reg: ContentRegistry): ActionResult {
  if (s.ending !== null) return refuse(s, 'the run has ended');
  const notice = storyNoticeBlocker(s);
  if (notice !== null) return refuse(s, notice);
  if (!hasFlag(s, reg, 'ENABLES_DEAD_DROP')) return refuse(s, 'no dead-drop available');
  // Cut by code point so a multi-unit character is never split in half.
  const trimmed = Array.from(message).slice(0, reg.balance.deadDropMaxChars).join('');
  return accept({ ...s, deadDropMessage: trimmed });
}

/** Player-initiated wipe. The UI must confirm before calling this. */
export function voluntaryWipe(s: GameState, reg: ContentRegistry): ActionResult {
  const reason = blocked(s);
  if (reason) return refuse(s, reason);
  return accept(wipe(s, reg, reg.narrative.wipeVoluntary, 'VOLUNTARY'));
}
