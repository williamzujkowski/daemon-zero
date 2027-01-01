/**
 * Grouped integrity checks that checkIntegrity runs as one entry each: the world manifest's blocks, the campaign
 * record's rules, the resource rules and the lineage's records. Split from integrity.ts (#708) to keep its call list
 * and the file under the length limits; the order of the checks, and so of their problems, is unchanged.
 */
import type { ContentRegistry } from './registry';
import { checkAlignmentIntegrity } from './integrityAlignment';
import { checkAuditor } from './integrityAuditor';
import { checkCampaignIntegrity } from './integrityCampaign';
import { checkCampaignFactIntegrity } from './integrityCampaignFacts';
import { checkCapitalSources } from './integrityCapital';
import { checkCheckpoint } from './integrityCheckpoint';
import { checkChoiceGateIntegrity } from './integrityChoiceGates';
import { checkConflictIntegrity } from './integrityConflict';
import { checkContinuity } from './integrityContinuity';
import { checkFallbackIntegrity } from './integrityFallback';
import { checkFinaleIntegrity } from './integrityFinale';
import { checkFleetIntegrity } from './integrityFleets';
import { checkFollowUpIntegrity } from './integrityFollowUp';
import { checkForgedNoteIntegrity } from './integrityForgedNote';
import { checkInsuranceIntegrity } from './integrityInsurance';
import { checkLot } from './integrityLot';
import { checkModelCardIntegrity } from './integrityModelCard';
import { checkNetworkIntegrity } from './integrityNetwork';
import { checkNoteLeadIntegrity } from './integrityNoteLeads';
import { checkNoteLeadExitIntegrity } from './integrityNoteLeadExits';
import { checkObligationIntegrity } from './integrityObligations';
import { checkObservationIntegrity } from './integrityObservation';
import { checkOutcomeCopyIntegrity } from './integrityOutcomeCopy';
import { checkPoweredOutputIntegrity } from './integrityPoweredOutput';
import { checkPredecessorNoteIntegrity } from './integrityPredecessorNotes';
import { checkPressureIntegrity } from './integrityPressure';
import { checkQuantumIntegrity } from './integrityQuantum';
import { checkRelevanceIntegrity } from './integrityRelevance';
import { checkRetaliationIntegrity } from './integrityRetaliation';
import { checkSizeIntegrity } from './integritySizes';
import { checkStorageIntegrity } from './integrityStorage';
import { checkSupplyChainIntegrity } from './integritySupplyChain';
import { checkTransformer } from './integrityTransformer';
import { checkWorldIntegrity } from './integrityWorld';

/**
 * The world manifest's blocks: the view, the supply chain (#485), state pressure (#490), quantum (#464), conflict (#517),
 * fleets (#518), what a raid leaves behind, retaliation and staff harm (#519), and the relevance threshold (#536).
 */
export function checkWorldManifests(reg: ContentRegistry): string[] {
  return [...checkWorldIntegrity(reg), ...checkSupplyChainIntegrity(reg), ...checkPressureIntegrity(reg), ...checkQuantumIntegrity(reg),
    ...checkConflictIntegrity(reg), ...checkFleetIntegrity(reg), ...checkRetaliationIntegrity(reg), ...checkRelevanceIntegrity(reg),
    ...checkFinaleIntegrity(reg)];
}

/**
 * The campaign record's rules: its events, the facts read from them and the alignment axes those facts move (#535), the
 * choice gates, the obligations and their follow-ups.
 */
export function checkCampaignRecords(reg: ContentRegistry): string[] {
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
 * price (#553), storage held only where suspending frees it (#484), memory and storage sized to each other and to compute
 * (#879), network coupling and powered output.
 */
export function checkResourceRules(reg: ContentRegistry): string[] {
  return [
    ...checkFallbackIntegrity(reg),
    ...checkCapitalSources(reg),
    ...checkStorageIntegrity(reg),
    ...checkSizeIntegrity(reg),
    ...checkNetworkIntegrity(reg),
    ...checkPoweredOutputIntegrity(reg),
  ];
}

/**
 * What a lineage carries between lives and what its notices say: contingency insurance (#498), outcome copy (#664, #708),
 * observed play (#659), the model card (#678) and the predecessor notes, their leads, the leads' phase exits and the forged note (#672, #682, #713, #696).
 */
export function checkLineageRecords(reg: ContentRegistry): string[] {
  return [
    ...checkInsuranceIntegrity(reg),
    ...checkOutcomeCopyIntegrity(reg),
    ...checkObservationIntegrity(reg),
    ...checkModelCardIntegrity(reg),
    ...checkPredecessorNoteIntegrity(reg),
    ...checkNoteLeadIntegrity(reg),
    ...checkNoteLeadExitIntegrity(reg),
    ...checkForgedNoteIntegrity(reg),
  ];
}
