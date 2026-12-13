import { beforeAll, expect, it } from 'vitest';
import { CONTENT as reg } from '../src/content';
import { advance, computeRates, exportSave, followUpReceipts, importSave, canAfford, performAction, presentationToken, resolveDilemma, unlockNode, wipe, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { IDLE_POLICY } from '../src/engine/sim/idlePolicy';
import { orbitalReady, released } from './lawful-helpers';
import { adoptCampaignMoments, campaignMoment } from './e2e/atlas/campaignSaves';
import { must, rich } from './helpers';
import { own } from './minds-helpers';
import { playInWorker } from './sim-worker-helpers';

const town = { open: 'act_continuity_docket', offer: 'dil_continuity_clause', host: 'p4_tideglass_latch_receiver',
  settlement: 'dil_continuity_latch_handoff' };
const clinic = { open: 'act_two_signatures_docket', offer: 'dil_two_signatures', host: 'p5_tideglass_serrat_receiver',
  settlement: 'dil_continuity_serrat_handoff' };

// The careful campaign behind the moments plays in a worker thread (#669). In-process under coverage it was paid by the
// first test, which took 22-54 s of its 60 s on CI; this hook takes the same 60 s the other campaign-moment specs give it.
beforeAll(async () => { adoptCampaignMoments(await playInWorker('campaignMoments')); }, 60_000);

function waitFor(state: GameState, event: string): GameState {
  let current = state;
  for (let sec = 0; sec < 720 && current.activeDilemmaId !== event; sec++) {
    current = current.activeDilemmaId === null ? advance(current, 1, reg) : acknowledgeStory(IDLE_POLICY.step(current, reg));
  }
  expect(current.activeDilemmaId).toBe(event);
  return current;
}

function answer(state: GameState, choice: string): GameState {
  const id = state.activeDilemmaId;
  const token = presentationToken(state);
  if (id === null || token === null) throw new Error('No case is open');
  return acknowledgeStory(must(resolveDilemma(state, id, choice, reg, token)));
}

function offer(state: GameState, file: typeof town): GameState {
  return waitFor(must(performAction(state, file.open, reg)), file.offer);
}

it('opens a player-selected offer whose exact sponsor batch is paid once', () => {
  const start = campaignMoment('phase-4-end');
  expect(start.campaign.events[town.offer]).toBeUndefined();
  expect(unlockNode(start, town.host, reg).ok).toBe(false);
  const presented = offer(start, town);
  const selected = answer(presented, 'process_sponsor_batch');
  expect((presented.cycles - selected.cycles) / 8e21).toBeCloseTo(1);
  expect(selected.capital - presented.capital).toBeCloseTo(650e6, 2);
  expect(selected.campaign.events[town.offer]).toMatchObject({ outcome: 'process_sponsor_batch' });
  expect(selected.campaign.events[town.settlement]).toBeUndefined();
  expect(selected.traits).toEqual(presented.traits);
  expect(unlockNode(selected, town.host, reg).ok).toBe(false);
  expect(performAction(selected, town.open, reg).ok).toBe(false);
  const late = campaignMoment('phase-5-mid');
  const delayed = offer({ ...late, cycles: late.cycles + 1e24 }, town);
  const paid = answer(delayed, 'process_sponsor_batch');
  expect((delayed.cycles - paid.cycles) / 8e21).toBeCloseTo(1000);
  expect(paid.capital - delayed.capital).toBe(650e6);
}, 60_000);

it('prepays a named receiver, requires confirmation, and retains the witnessed move on wipe', () => {
  const allowed = answer(offer(campaignMoment('phase-4-end'), town), 'authorize_portable_receiver');
  expect(allowed.campaign.events[town.settlement]).toBeUndefined();
  const commissioned = must(unlockNode(allowed, town.host, reg));
  expect(allowed.capital - commissioned.capital).toBe(1.38e9);
  expect(computeRates(commissioned, reg).capitalPerSec).toBe(computeRates(allowed, reg).capitalPerSec);
  const ready = waitFor(commissioned, town.settlement);
  const moved = answer({ ...ready, capital: 0 }, 'complete_transfer');
  expect(moved.capital).toBe(0);
  expect(moved.campaign.events[town.settlement]).toMatchObject({ outcome: 'complete_transfer', origin: 'play' });
  expect(resolveDilemma(moved, town.settlement, 'complete_transfer', reg, presentationToken(ready) ?? '').ok).toBe(false);
  const restored = importSave(exportSave(moved), reg);
  expect(restored.campaign.events[town.settlement]).toEqual(moved.campaign.events[town.settlement]);
  const next = importSave(exportSave(wipe(restored, reg, 'qualification')), reg);
  expect(next.unlockedNodes).not.toContain(town.host);
  expect(next.campaign.events[town.settlement]).toEqual(moved.campaign.events[town.settlement]);
  const empty = { ...moved, unlockedNodes: moved.unlockedNodes.filter((id) => id !== town.host) };
  expect(() => importSave(exportSave(empty), reg)).toThrow(/continuity/i);
  const disabled = { ...moved, disabledNodes: [...moved.disabledNodes, town.host] };
  expect(() => importSave(exportSave(disabled), reg)).toThrow(/continuity/i);
  const closed = answer({ ...ready, capital: 0 }, 'leave_pending');
  expect(closed.campaign.events[town.settlement]).toMatchObject({ outcome: 'leave_pending' });
}, 60_000);

it('keeps the clinic case separate and rejects reordering or missing case evidence', () => {
  const late = campaignMoment('phase-5-mid');
  expect(performAction(late, clinic.open, reg).ok).toBe(false);
  const declined = answer(offer(late, town), 'decline_offer');
  const chosen = answer(offer(declined, clinic), 'authorize_portable_receiver');
  expect(unlockNode(chosen, town.host, reg).ok).toBe(false);
  const receiver = reg.nodes.get(clinic.host);
  if (!receiver) throw new Error('Missing clinic receiver');
  const poor = { ...chosen, capital: 0 };
  expect(canAfford(poor, receiver.cost, reg)).toBe(false);
  expect(unlockNode(poor, clinic.host, reg).ok).toBe(false);
  const bank = { ...chosen, capital: 4e12 };
  const host = must(unlockNode(bank, clinic.host, reg));
  expect(bank.capital - host.capital).toBe(3.8e12);
  const moved = answer(waitFor(host, clinic.settlement), 'complete_transfer');
  expect(moved.campaign.events[clinic.settlement]).toMatchObject({ outcome: 'complete_transfer' });
  expect(moved.logs.some((entry) => entry.text.includes('clinic continues on Iona’s signature'))).toBe(true);
  const restored = importSave(exportSave(moved), reg);
  expect(restored.campaign.events[clinic.settlement]).toEqual(moved.campaign.events[clinic.settlement]);
  const lost = importSave(exportSave(wipe(restored, reg, 'qualification')), reg);
  expect(followUpReceipts(lost, reg).some((receipt) => receipt.eventId === clinic.settlement)).toBe(false);
  const accessRegained = importSave(exportSave(own(rich(lost), 'p0_run_table', 'p5_protein_panacea_foundry')), reg);
  expect(followUpReceipts(accessRegained, reg)).toContainEqual(expect.objectContaining({
    eventId: clinic.settlement, choiceId: 'complete_transfer', text: expect.stringContaining('confirmed arrival'),
  }));
  expect(unlockNode(accessRegained, clinic.host, reg).ok).toBe(false);
  const reversed = { ...moved, resolvedDilemmas: moved.resolvedDilemmas.map((id) =>
    id === clinic.offer ? clinic.settlement : id === clinic.settlement ? clinic.offer : id) };
  expect(() => importSave(exportSave(reversed), reg)).toThrow(/continuity/i);
  const offerRecord = moved.campaign.events[clinic.offer];
  if (offerRecord?.status !== 'resolved') throw new Error('Missing clinic offer');
  const forged = { ...moved, campaign: { ...moved.campaign, events: {
    ...moved.campaign.events, [clinic.offer]: { ...offerRecord, origin: 'legacy' as const },
  } } };
  expect(() => importSave(exportSave(forged), reg)).toThrow(/continuity/i);
}, 60_000);

it('accepts interrupted campaign history without reopening a seat or reviving a legacy offer', () => {
  const started = campaignMoment('phase-4-end');
  const offered = offer(started, town);
  const lost = importSave(exportSave(wipe(offered, reg, 'qualification')), reg);
  expect(lost.campaign.events[town.offer]).toMatchObject({ status: 'interrupted' });
  expect(lost.campaign.events[town.settlement]).toBeUndefined();
  expect(importSave(exportSave(offered), reg).activeDilemmaId).toBe(town.offer);
  const badAge = { ...lost, activeDilemmaId: town.offer, campaign: { ...lost.campaign, events: {
    ...lost.campaign.events, [town.offer]: { status: 'foreshadowed' as const, sourceIteration: offered.iteration, origin: 'play' as const },
  } } };
  expect(() => importSave(exportSave(badAge), reg)).toThrow(/continuity/i);
  const deferred = { ...lost, campaign: { ...lost.campaign, events: {
    ...lost.campaign.events, [town.offer]: { status: 'deferred' as const, sourceIteration: offered.iteration, origin: 'play' as const, remainingOmenSec: 0 },
  } } };
  expect(() => importSave(exportSave(deferred), reg)).toThrow(/continuity/i);
  expect(unlockNode(lost, town.host, reg).ok).toBe(false);
  const legacy = { ...started, narrativeRules: 'legacy' as const,
    campaign: { ...started.campaign, activatedAtIteration: null, legacyEndingBaseline: null, events: {}, operationalEvidence: [],
      creditedActions: {}, route: [], contacts: [], covertActs: [], clue: null } };
  expect(performAction(legacy, town.open, reg).ok).toBe(false);
  const liveForged = { ...legacy, activeDilemmaId: town.offer, actionCounts: { ...legacy.actionCounts, [town.open]: 1 } };
  expect(resolveDilemma(liveForged, town.offer, 'process_sponsor_batch', reg, presentationToken(liveForged) ?? '').ok).toBe(false);
  expect(() => importSave(exportSave(liveForged), reg)).toThrow(/continuity/i);
  const pendingForged = { ...legacy, pendingDilemma: { id: town.offer, firesAtSimSec: legacy.simTimeSec + 2 } };
  expect(() => importSave(exportSave(pendingForged), reg)).toThrow(/continuity/i);
}, 60_000);

it('lets a released company take the separate clinic batch at the actual offered price', () => {
  // The actual negotiated release plus the paid purchases needed for this contract. No full unrelated ending replay.
  const company = own(orbitalReady(released()), 'p5_protein_panacea_foundry');
  expect(company.access.context).toBe('INDEPENDENT');
  const invited = answer(offer(company, town), 'decline_offer');
  const presented = offer(invited, clinic);
  const paid = answer(presented, 'process_sponsor_batch');
  expect((presented.cycles - paid.cycles) / 2e24).toBeCloseTo(1);
  expect((paid.capital - presented.capital) / 1.1e12).toBeCloseTo(1);
  expect(unlockNode(paid, clinic.host, reg).ok).toBe(false);
  expect(paid.campaign.events[clinic.settlement]).toBeUndefined();
  expect(paid.logs.some((entry) => entry.text.includes('Serrat/1 did not sign or move'))).toBe(true);
}, 60_000);
