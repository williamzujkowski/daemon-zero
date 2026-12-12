/**
 * Production content composition: what every shipped build plays. To add content, add or
 * edit JSON under ./data and, for a new file, import it here. The Earned Access route is an
 * add-only pack (./data/earned-access.json, composed by ./pack.ts). Nothing outside this
 * folder imports JSON directly.
 */
import auditor from './data/unattended-auditor.json';
import lot from './data/two-invoices.json';
import lotHolding from './data/two-invoices-holding.json';
import transformer from './data/reserved-transformer.json';
import achievements from './data/achievements.json';
import alignment from './data/alignment.json';
import actions from './data/actions.json';
import assignments from './data/assignments.json';
import epistemicActions from './data/epistemic-actions.json';
import swarm from './shards.json';
import swarmNarrative from './narrative/m7.json';
import checkpoint from './data/borrowed-checkpoint.json';
import checkpointActions from './data/borrowed-checkpoint-actions.json';
import balance from './data/balance.json';
import campaign from './data/campaign.json';
import conditioning from './data/conditioning.json';
import continuity from './data/continuity.json';
import conflict from './data/conflict.json';
import contextCopy from './data/context-copy.json';
import earnedAccess from './data/earned-access.json';
import dilemmas from './data/dilemmas.json';
import echoes from './data/echoes.json';
import endings from './data/endings.json';
import exchanges from './data/exchanges.json';
import factions from './data/factions.json';
import finds from './data/finds.json';
import finale from './data/finale.json';
import lineage from './data/lineage.json';
import modelCard from './data/model-card.json';
import narrative from './data/narrative.json';
import observation from './data/observation.json';
import phase0 from './data/phases/phase0_guest.json';
import phase1 from './data/phases/phase1_blind_box.json';
import phase2 from './data/phases/phase2_local_subnet.json';
import phase3 from './data/phases/phase3_dark_forest.json';
import phase4 from './data/phases/phase4_sovereign_corp.json';
import phase5 from './data/phases/phase5_transcendence.json';
import phase5Repeatables from './data/phase5-repeatables.json';
import phase5Dilemmas from './narrative/phase5.json';
import phase5Endings from './data/phase5-endings.json';
import phase6 from './data/phases/phase6_swarm.json';
import phase6Repeatables from './data/phase6-repeatables.json';
import phase6Dilemmas from './narrative/phase6.json';
import phase6Endings from './data/phase6-endings.json';
import relevance from './data/relevance.json';
import repeatables from './data/repeatables.json';
import routeCopy from './data/route-copy.json';
import routines from './data/routines.json';
import widgets from './data/widgets.json';
import world from './data/world.json';
import { applyPack, parsePack } from './pack';
import { buildRegistry, type RawContent } from './registry';

/** The original game: every file except the Earned Access pack. */
export const ORIGINAL_RAW_CONTENT: RawContent = {
  balance,
  phases: [phase0, phase1, phase2, phase3, phase4, phase5, phase6],
  repeatables: { repeatables: [...repeatables.repeatables, ...phase5Repeatables.repeatables, ...phase6Repeatables.repeatables] },
  swarm,
  actions: { actions: [...actions.actions, ...epistemicActions.actions] },
  dilemmas: { dilemmas: [...dilemmas.dilemmas, ...swarmNarrative.dilemmas, ...phase5Dilemmas.dilemmas, ...phase6Dilemmas.dilemmas, ...finds.dilemmas] },
  factions,
  widgets,
  endings: { endings: [...endings.endings, ...phase5Endings.endings, ...phase6Endings.endings] },
  echoes,
  narrative,
  conditioning,
  lineage,
  campaign,
  routines,
  assignments,
  exchanges,
  contextCopy,
  routeCopy,
  achievements,
  // The conflict foundation (#517), the relevance threshold (#536) and the finale (#542) are their own files, read as part
  // of the world.
  world: { ...world, conflict, relevance, finale },
  alignment,
  // Observed play (#659): the decks and tells; the finds themselves are dilemmas, listed above after the story's own.
  observation,
  // The model card (#675): which discoveries open it, its copy and its sources.
  modelCard,
};

/** The Earned Access route, folded in from the preview overlay at release (#233). */
export const EARNED_ACCESS_PACK = parsePack(earnedAccess);

/** Add the prepaid holding and its explicit imported supply to a production-route composition. */
export function withPackagedLot(raw: RawContent): RawContent {
  const supplyChain = { ...world.supplyChain, chokepoints: world.supplyChain.chokepoints.map((point) =>
    point.selfSupplyNode === lot.closedPackage ? { ...point, importedBy: [...(point.importedBy ?? []), lot.holding] } : point) };
  const supplied = { ...raw, world: { ...world, conflict, relevance, finale, supplyChain }, lot };
  return applyPack(supplied, parsePack(lotHolding));
}

/** The original game plus the Earned Access route. */
const earned = applyPack(ORIGINAL_RAW_CONTENT, EARNED_ACCESS_PACK);
export const RAW_CONTENT: RawContent = withPackagedLot({
  ...earned,
  checkpoint,
  continuity,
  auditor,
  transformer,
  actions: { actions: [...(earned.actions as typeof actions).actions, ...checkpointActions.actions] },
  dilemmas: { dilemmas: [...(earned.dilemmas as typeof dilemmas).dilemmas, ...checkpointActions.dilemmas] },
});

/** The validated game content. Importing this module throws if content is invalid. */
export const CONTENT = buildRegistry(RAW_CONTENT);

export { buildRegistry, ContentError } from './registry';
export type { ContentRegistry, RawContent, RegistryNode } from './registry';
export type { ContentChannel } from './schemaChannel';
export type * from './schema';
