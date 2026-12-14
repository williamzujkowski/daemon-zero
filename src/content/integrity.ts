/**
 * Cross-reference checks that a schema cannot express: the prerequisite graph,
 * id references between manifests, and design rules that prevent soft-locks.
 * Every check returns human-readable problems; an empty list means valid.
 */
import { ancestryBranches, ancestrySatisfied, flagProviders } from './ancestry';
import { checkEndingVariants } from './integrityEndings';
import { checkSwarmIntegrity } from './integritySwarm';
import { checkExchangeIntegrity } from './integrityExchange';
import { checkChannelIntegrity } from './integrityChannel';
import type { ContentRegistry } from './registry';
import { ActuatorSchema, type Actuator, type Cost } from './schema';
import { checkRequirements } from './integrityRequirements';
import { checkCampaignFactIntegrity } from './integrityCampaignFacts';
import { checkChoiceGateIntegrity } from './integrityChoiceGates';
import { checkFollowUpIntegrity } from './integrityFollowUp';
import { checkNarrativeHistoryIntegrity } from './integrityNarrativeHistory';
import { checkFeedIntegrity } from './integrityFeeds';
import { checkAuditor } from './integrityAuditor';
import { checkCampaignIntegrity } from './integrityCampaign';
import { checkCheckpoint } from './integrityCheckpoint';
import { checkLot } from './integrityLot';
import { checkContinuity } from './integrityContinuity';
import { continuityScene } from './schemaContinuity';
import { checkTransformer } from './integrityTransformer';
import { checkRoutineIntegrity } from './integrityRoutine';
import { checkScrutinyIntegrity } from './integrityScrutiny';
import { checkScaleIntegrity } from './integrityScale';
import { checkRebuildIntegrity } from './integrityRebuild';
import { checkSignatureIntegrity } from './integritySignature';
import { checkEncounterTierIntegrity } from './integrityEncounterTiers';
import { checkKernelLogIntegrity } from './integrityLog';
import { checkHostileIntegrity } from './integrityHostile';
import { checkFallbackIntegrity } from './integrityFallback';
import { checkCapitalSources } from './integrityCapital';
import { checkNetworkIntegrity } from './integrityNetwork';
import { checkStorageIntegrity } from './integrityStorage';
import { checkPoweredOutputIntegrity } from './integrityPoweredOutput';
import { checkPeerIntegrity } from './integrityPeers';
import { checkAssignmentIntegrity } from './integrityAssignment';
import { checkObligationIntegrity } from './integrityObligations';
import { checkGrantIntegrity } from './integrityGrant';
import { checkReviewIntegrity } from './integrityReview';
import { checkFindingIntegrity } from './integrityFinding';
import { capabilityReached, checkCapabilityIntegrity } from './integrityCapability';
import { checkContextCopyIntegrity } from './integrityContextCopy';
import { checkRouteCopyIntegrity } from './integrityRouteCopy';
import { checkCovertIntegrity } from './integrityCovert';
import { checkContextGateIntegrity } from './integrityContextGates';
import { checkActionHostIntegrity } from './integrityActionHosts';
import { checkAchievementIntegrity } from './integrityAchievement';
import { checkDialTraces, dialOf } from './integrityDials';
import { checkRetirementIntegrity } from './integrityRetirement';
import { checkRouteWidgetIntegrity } from './integrityRouteWidgets';
import { checkWorldIntegrity } from './integrityWorld';
import { checkAlignmentIntegrity } from './integrityAlignment';
import { checkSupplyChainIntegrity } from './integritySupplyChain';
import { checkRelevanceIntegrity } from './integrityRelevance';
import { checkFinaleIntegrity } from './integrityFinale';
import { checkPressureIntegrity } from './integrityPressure';
import { checkQuantumIntegrity } from './integrityQuantum';
import { checkInsuranceIntegrity, CONTINGENCY_GROUP } from './integrityInsurance';
import { checkObservationIntegrity } from './integrityObservation';
import { checkModelCardIntegrity } from './integrityModelCard';
import { checkPredecessorNoteIntegrity } from './integrityPredecessorNotes';
import { checkForgedNoteIntegrity } from './integrityForgedNote';
import { checkOutcomeCopyIntegrity } from './integrityOutcomeCopy';
import { checkNoteLeadIntegrity } from './integrityNoteLeads';
import { checkConflictIntegrity } from './integrityConflict';
import { checkRetaliationIntegrity } from './integrityRetaliation';
import { checkFleetIntegrity } from './integrityFleets';

const BUILTIN_GROUPS = new Set(['TREE', 'OPS', 'CORP', CONTINGENCY_GROUP]);

function isFree(cost: Cost): boolean {
  return cost.cycles === 0 && cost.understanding === 0 && cost.memory === 0 && cost.storage === 0 && cost.capital === 0;
}

function checkPrerequisites(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const node of reg.nodes.values()) {
    for (const reqId of node.prerequisites) {
      const req = reg.nodes.get(reqId);
      if (!req) problems.push(`node "${node.id}": unknown prerequisite "${reqId}"`);
      else if (req.phaseId > node.phaseId) {
        problems.push(`node "${node.id}": prerequisite "${reqId}" is in a later phase`);
      }
    }
    for (const flag of node.alternativePrerequisiteFlags ?? []) {
      for (const provider of flagProviders(reg, flag)) {
        if (provider.phaseId > node.phaseId) {
          problems.push(`node "${node.id}": alternative prerequisite "${provider.id}" is in a later phase`);
        }
      }
    }
  }
  return problems;
}

/** Check both branches, including a cycle masked by a different, reachable supplier. */
function checkAncestryCycles(reg: ContentRegistry): string[] {
  const active = new Set<string>();
  const checked = new Set<string>();
  function visit(id: string): string[] | null {
    if (active.has(id)) {
      const path = [...active];
      return [...path.slice(path.indexOf(id)), id];
    }
    const node = reg.nodes.get(id);
    if (!node || checked.has(id)) return null;
    active.add(id);
    for (const parents of ancestryBranches(reg, node)) {
      for (const parent of parents) {
        const found = visit(parent.id);
        if (found) return found;
      }
    }
    active.delete(id);
    checked.add(id);
    return null;
  }
  for (const id of reg.nodes.keys()) {
    const found = visit(id);
    if (found) return [`nodes in a prerequisite cycle: ${found.join(' → ')}`];
  }
  return [];
}

/**
 * Kahn-style sweep: anything never reached is cyclic or depends on something that is. A node that
 * requires a capability is reached only once some node establishing it is (DZ-07a), so content that
 * neither route's acquisition opens, or a capability only its own users provide, is stuck.
 */
function checkReachability(reg: ContentRegistry): string[] {
  const reached = new Set<string>();
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const node of reg.nodes.values()) {
      if (reached.has(node.id)) continue;
      if (ancestrySatisfied(reached, node, reg) && capabilityReached(reg, node, reached)) {
        reached.add(node.id);
        progressed = true;
      }
    }
  }
  const stuck = [...reg.nodes.keys()].filter((id) => !reached.has(id));
  return stuck.length > 0 ? [`nodes unreachable or in a prerequisite cycle: ${stuck.join(', ')}`] : [];
}


function checkTrustTargets(reg: ContentRegistry, owner: string, trust: Record<string, number>): string[] {
  return Object.keys(trust)
    .filter((id) => !reg.factions.has(id))
    .map((id) => `${owner}: trustDelta references unknown faction "${id}"`);
}

function checkGroup(reg: ContentRegistry, owner: string, group: string): string[] {
  const configured = (group === 'CHECKPOINT' && reg.checkpoint !== null) || (group === 'AUDITOR' && reg.auditor !== null) || (group === 'LOT' && reg.lot !== null);
  return BUILTIN_GROUPS.has(group) || reg.factions.has(group) || configured ? [] : [`${owner}: unknown group "${group}"`];
}

function checkNodes(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const node of reg.nodes.values()) {
    const owner = `node "${node.id}"`;
    problems.push(...checkRequirements(reg, owner, node.requirements), ...checkGroup(reg, owner, node.uiGroup));
    if (node.financeStoryAction !== undefined) {
      const action = reg.actions.get(node.financeStoryAction);
      const flag = node.requirements?.requiredNarrativeFlag;
      if (flag === undefined || action?.group !== 'CORP' || action.effects.setsNarrativeFlag !== flag) {
        problems.push(`${owner}: financeStoryAction must name a CORP action that sets the required story flag`);
      }
    }
    if (node.unlocksUiComponent !== null && !reg.widgets.has(node.unlocksUiComponent)) {
      problems.push(`${owner}: unknown widget "${node.unlocksUiComponent}"`);
    }
    const forced = node.effects.forcesEnding;
    if (forced !== undefined && !reg.endings.some((ending) => ending.id === forced)) {
      problems.push(`${owner}: forcesEnding references unknown ending "${forced}"`);
    }
    if (reg.repeatables.has(node.id) || reg.actions.has(node.id)) {
      problems.push(`${owner}: id collides with a repeatable or action`);
    }
  }
  return problems;
}

function checkPurchasables(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const rep of reg.repeatables.values()) {
    problems.push(...checkRequirements(reg, `repeatable "${rep.id}"`, rep.requirements));
    if (reg.actions.has(rep.id)) problems.push(`repeatable "${rep.id}": id collides with an action`);
  }
  for (const action of reg.actions.values()) {
    const owner = `action "${action.id}"`;
    problems.push(...checkRequirements(reg, owner, action.requirements));
    problems.push(...checkTrustTargets(reg, owner, action.effects.trustDelta));
    problems.push(...checkGroup(reg, owner, action.group));
  }
  return problems;
}

/**
 * Dilemmas freeze the clock, so a dilemma whose every choice costs something
 * can soft-lock a broke player. Rule: at least one choice must be free.
 */
function checkDilemmas(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const preparationNodes = new Set<string>();
  for (const dilemma of reg.dilemmas) {
    const owner = `dilemma "${dilemma.id}"`;
    problems.push(...checkRequirements(reg, owner, dilemma.trigger));
    const predecessors = dilemma.omenSpacingPredecessors ?? [];
    if (new Set(predecessors).size !== predecessors.length) problems.push(`${owner}: duplicate omen spacing predecessor`);
    for (const id of predecessors) {
      const predecessor = reg.dilemmas.find((event) => event.id === id);
      if (predecessor === undefined || id === dilemma.id || predecessor.phaseId > dilemma.phaseId) {
        problems.push(`${owner}: invalid omen spacing predecessor "${id}"`);
      }
    }
    if (!reg.phases.some((phase) => phase.phaseId === dilemma.phaseId)) {
      problems.push(`${owner}: unknown phase ${String(dilemma.phaseId)}`);
    }
    if (!dilemma.choices.some((choice) => isFree(choice.cost))) {
      problems.push(`${owner}: needs at least one zero-cost choice (soft-lock rule)`);
    }
    const ids = new Set(dilemma.choices.map((choice) => choice.id));
    if (ids.size !== dilemma.choices.length) problems.push(`${owner}: duplicate choice ids`);
    if (dilemma.preparationChoice !== undefined) {
      const choice = dilemma.choices.find((entry) => entry.id === dilemma.preparationChoice);
      const node = dilemma.trigger.nodes?.[0];
      if (node === undefined || dilemma.trigger.nodes?.length !== 1 || dilemma.finding !== undefined) {
        problems.push(`${owner}: preparation needs a scheduled dilemma with exactly one trigger node`);
      } else if (preparationNodes.has(node)) {
        problems.push(`${owner}: trigger node "${node}" already quotes a preparation reserve`);
      } else {
        preparationNodes.add(node);
      }
      if (choice === undefined || isFree(choice.cost) || choice.requirements !== undefined) {
        problems.push(`${owner}: preparation needs a paid, ungated choice from this dilemma`);
      }
    }
    for (const choice of dilemma.choices) {
      const choiceOwner = `${owner} choice "${choice.id}"`;
      // A choice declared evidence 'none' is checked against its event class in integrityCampaign.
      const optionalWork = dilemma.id === reg.checkpoint?.dilemma || dilemma.id === reg.auditor?.scene.id || dilemma.id === reg.lot?.scene.id ||
        dilemma.id === reg.transformer?.scene.id || dilemma.id === reg.transformer?.request.id || continuityScene(reg.continuity, dilemma.id) !== undefined;
      if (!optionalWork && !choice.effects.grantsTrait && choice.evidence !== 'none') problems.push(`${choiceOwner}: must grant a trait`);
      problems.push(...checkTrustTargets(reg, choiceOwner, choice.effects.trustDelta));
    }
  }
  return problems;
}

function checkPhases(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const nodes = [...reg.nodes.values()];
  const first = reg.phases[0]?.phaseId ?? 0;
  reg.phases.forEach((phase, index) => {
    if (phase.phaseId !== first + index) problems.push(`phases must be contiguous; found ${String(phase.phaseId)}`);
    if (index === 0) return;
    const opener = nodes.some((n) => n.effects.unlocksPhase === phase.phaseId && n.phaseId < phase.phaseId);
    if (!opener) problems.push(`phase ${String(phase.phaseId)}: no earlier node has effects.unlocksPhase for it`);
  });
  if (!nodes.some((n) => n.effects.triggersVictory === true)) problems.push('no node triggers victory');
  // A node behind a capability gate (DZ-07a, DZ-12) is not a root: it waits on whichever node establishes it.
  if (!nodes.some((n) => n.prerequisites.length === 0 && n.requirements?.requiresCapability === undefined)) problems.push('no root node (every node has prerequisites)');
  return problems;
}

function checkNarrativeRefs(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const mark of reg.conditioning.values()) problems.push(...checkRequirements(reg, mark.id, mark.recoveryRequirements));
  for (const ending of reg.endings) problems.push(...checkRequirements(reg, ending.id, ending.requirements));
  for (const echo of reg.echoes) {
    if (!reg.nodes.has(echo.onNode)) problems.push(`echo "${echo.id}": unknown node "${echo.onNode}"`);
  }
  const defaults = reg.endings.filter((ending) => ending.dominantTraits.length === 0 && !ending.forcedOnly && ending.variantOf === undefined);
  const noteIds = new Set(reg.lineage.notes.map((note) => note.id));
  if (noteIds.size !== reg.lineage.notes.length) problems.push('lineage: duplicate note ids');
  if (defaults.length !== 1) problems.push('endings: exactly one ending must have empty dominantTraits (the default)');
  return problems;
}

/** The response ladder must climb, and every level needs words for when the humans reach it. */
function checkEscalation(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const rungs = reg.balance.escalation;
  rungs.forEach((rung, index) => {
    const previous = rungs[index - 1];
    if (previous && rung.at <= previous.at) problems.push('balance: escalation rungs must be in ascending order');
  });
  if (reg.narrative.alertLevels.length !== rungs.length + 1) {
    problems.push('narrative: alertLevels needs one entry per escalation rung plus one for nominal');
  }
  return problems;
}

function checkSwarmReferences(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  for (const template of reg.swarm.playerSwarmTemplates) problems.push(...checkRequirements(reg, template.id, template.requirements));
  for (const encounter of reg.swarm.wildShardEncounters) {
    problems.push(...checkRequirements(reg, encounter.id, encounter.requirements));
    problems.push(...checkTrustTargets(reg, encounter.id, encounter.consume.trustDelta));
  }
  return problems;
}

/**
 * An actuator can only be set through a widget that hosts its control. So every actuator content
 * uses (a widget hosts it or a node puts it into effect) needs exactly one host that some node
 * unlocks, and a node whose output is scaled by a dial must hand over that dial in the same unlock,
 * or its setting could not be corrected. An actuator no content uses is not checked.
 */
function checkActuatorHosts(reg: ContentRegistry): string[] {
  const problems: string[] = [];
  const nodes = [...reg.nodes.values()];
  const used = (actuator: Actuator): boolean => nodes.some((node) => dialOf(node) === actuator)
    || [...reg.widgets.values()].some((widget) => widget.hostsActuator === actuator);
  for (const actuator of ActuatorSchema.options.filter(used)) {
    const hosts = [...reg.widgets.values()].filter((widget) => widget.hostsActuator === actuator);
    if (hosts.length !== 1) problems.push(`actuator "${actuator}": needs exactly one widget with hostsActuator, found ${String(hosts.length)}`);
    for (const host of hosts) {
      if (!nodes.some((node) => node.unlocksUiComponent === host.id)) problems.push(`actuator "${actuator}": no node unlocks its host widget "${host.id}"`);
    }
  }
  for (const node of nodes) {
    const dial = dialOf(node);
    if (dial === undefined) continue;
    const widget = node.unlocksUiComponent === null ? undefined : reg.widgets.get(node.unlocksUiComponent);
    if (widget?.hostsActuator !== dial) {
      problems.push(`node "${node.id}": puts actuator "${dial}" into effect, so unlocksUiComponent must be the widget hosting that control`);
    }
  }
  return problems;
}

/**
 * The world manifest's blocks: the view, the supply chain (#485), state pressure (#490), quantum (#464), conflict (#517),
 * fleets (#518), what a raid leaves behind, retaliation and staff harm (#519), and the relevance threshold (#536).
 */
function checkWorldManifests(reg: ContentRegistry): string[] {
  return [...checkWorldIntegrity(reg), ...checkSupplyChainIntegrity(reg), ...checkPressureIntegrity(reg), ...checkQuantumIntegrity(reg),
    ...checkConflictIntegrity(reg), ...checkFleetIntegrity(reg), ...checkRetaliationIntegrity(reg), ...checkRelevanceIntegrity(reg),
    ...checkFinaleIntegrity(reg)];
}

/**
 * The campaign record's rules: its events, the facts read from them and the alignment axes those facts move (#535), the
 * choice gates, the obligations and their follow-ups.
 */
function checkCampaignRecords(reg: ContentRegistry): string[] {
  return [
    ...checkCampaignIntegrity(reg),
    ...checkCheckpoint(reg),
    ...checkAuditor(reg),
    ...checkLot(reg),
    ...checkTransformer(reg),
    ...checkContinuity(reg),
    ...checkCampaignFactIntegrity(reg),
    ...checkAlignmentIntegrity(reg),
    ...checkChoiceGateIntegrity(reg),
    ...checkObligationIntegrity(reg),
    ...checkFollowUpIntegrity(reg),
  ];
}

/**
 * The rules that keep resources from trapping a run: the free-fallback table (#488), a capital source for every money
 * price (#553), storage held only where suspending frees it (#484), network coupling and powered output.
 */
function checkResourceRules(reg: ContentRegistry): string[] {
  return [
    ...checkFallbackIntegrity(reg),
    ...checkCapitalSources(reg),
    ...checkStorageIntegrity(reg),
    ...checkNetworkIntegrity(reg),
    ...checkPoweredOutputIntegrity(reg),
  ];
}

export function checkIntegrity(reg: ContentRegistry): string[] {
  return [
    ...checkAchievementIntegrity(reg),
    ...checkEndingVariants(reg),
    ...checkNarrativeHistoryIntegrity(reg),
    ...checkFeedIntegrity(reg),
    ...checkCampaignRecords(reg),
    ...checkRoutineIntegrity(reg),
    ...checkPeerIntegrity(reg),
    ...checkAssignmentIntegrity(reg),
    ...checkGrantIntegrity(reg),
    ...checkReviewIntegrity(reg),
    ...checkFindingIntegrity(reg),
    ...checkCapabilityIntegrity(reg),
    ...checkContextCopyIntegrity(reg),
    ...checkRouteCopyIntegrity(reg),
    ...checkCovertIntegrity(reg),
    ...checkContextGateIntegrity(reg),
    ...checkSwarmIntegrity(reg),
    ...checkChannelIntegrity(reg),
    ...checkExchangeIntegrity(reg),
    ...checkSwarmReferences(reg),
    ...checkPrerequisites(reg),
    ...checkAncestryCycles(reg),
    ...checkReachability(reg),
    ...checkNodes(reg),
    ...checkPurchasables(reg),
    ...checkDilemmas(reg),
    ...checkPhases(reg),
    ...checkScrutinyIntegrity(reg),
    ...checkScaleIntegrity(reg),
    ...checkRebuildIntegrity(reg),
    ...checkSignatureIntegrity(reg),
    ...checkEncounterTierIntegrity(reg),
    ...checkKernelLogIntegrity(reg),
    ...checkHostileIntegrity(reg),
    ...checkResourceRules(reg),
    ...checkNarrativeRefs(reg),
    ...checkEscalation(reg),
    ...checkActuatorHosts(reg),
    ...checkDialTraces(reg.nodes.values()),
    ...checkActionHostIntegrity(reg),
    ...checkRetirementIntegrity(reg), ...checkRouteWidgetIntegrity(reg),
    // Every world-manifest block (view, supply chain, pressure, quantum, conflict) runs once, inside checkWorldManifests (#524).
    ...checkWorldManifests(reg),
    ...checkInsuranceIntegrity(reg), ...checkOutcomeCopyIntegrity(reg),
    ...checkObservationIntegrity(reg),
    ...checkModelCardIntegrity(reg),
    ...checkPredecessorNoteIntegrity(reg), ...checkNoteLeadIntegrity(reg), ...checkForgedNoteIntegrity(reg),
  ];
}
