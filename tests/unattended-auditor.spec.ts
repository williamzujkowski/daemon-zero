/** A fictional reservation can be audited through public reach, repaired only under its live order, or left alone. */
import { beforeAll, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT } from '../src/content';
import { advance, auditorAuthorized, exportSave, importSave, performAction, presentationToken,
  resolveDilemma, toggleNode, unlockNode, wipe, type GameState } from '../src/engine';
import { IDLE_POLICY } from '../src/engine/sim/idlePolicy';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { depart } from './departure-helpers';
import { must, rich } from './helpers';
import { adoptCampaignMoments, campaignMoment } from './e2e/atlas/campaignSaves';
import { leased } from './lawful-helpers';
import { playInWorker } from './sim-worker-helpers';

const registry = CONTENT;
const config = registry.auditor;
if (!config) throw new Error('Missing audit record data');
const { inspect, reproduce, repair, privateUse, archive, partnerReach } = config;
const scene = config.scene.id;
let guest: GameState;
// The careful campaign behind the moments plays in a worker thread (#669): in-process under coverage this hook took up to 53 s.
beforeAll(async () => { adoptCampaignMoments(await playInWorker('campaignMoments')); guest = campaignMoment('phase-3-mid'); }, 60_000);

function authorized(): GameState {
  const independent = rich(must(depart(leased())));
  return acknowledgeStory(must(unlockNode(independent, partnerReach, registry)));
}

function presented(s: GameState): GameState {
  const inspected = must(performAction(s, inspect, registry));
  let observed = must(performAction(inspected, reproduce, registry));
  for (let i = 0; i < 400 && observed.activeDilemmaId !== scene; i++) {
    observed = observed.activeDilemmaId === null ? advance(observed, 1, registry)
      : acknowledgeStory(IDLE_POLICY.step(observed, registry));
  }
  expect(observed.activeDilemmaId).toBe(scene);
  return observed;
}

function answer(s: GameState, choice: string) {
  const presentation = presentationToken(s);
  if (presentation === null) throw new Error('audit decision missing');
  return resolveDilemma(s, scene, choice, registry, presentation);
}

it('validly repairs a current order once and records a separately observed confirmation', () => {
  const linked = { ...authorized(), cycles: 3e18, capital: 10_000, understanding: 800_000 };
  const withoutLink = must(toggleNode(linked, partnerReach, registry));
  expect(auditorAuthorized(withoutLink, registry)).toBeFalsy();
  expect(performAction(withoutLink, inspect, registry)).toMatchObject({ ok: false });
  const offer = presented(linked);
  const fixed = must(answer(offer, repair));
  expect(fixed.capital - offer.capital).toBe(28e6);
  expect(fixed.auditorReceipt).toBeNull();
  const resumed = advance(acknowledgeStory(fixed), 1, registry);
  const offline = advance(acknowledgeStory(fixed), registry.balance.liveCatchUpThresholdSec + 1, registry);
  expect(offline.auditorReceipt).toBeNull();
  expect(resumed.auditorReceipt).toMatchObject({ result: 'confirmed', iteration: resumed.iteration });
  expect(importSave(exportSave(resumed), registry).auditorReceipt).toEqual(resumed.auditorReceipt);
  expect(() => importSave(exportSave({ ...fixed, auditorReceipt: resumed.auditorReceipt }), registry))
    .toThrow(/no matching decision or observation/);
  const archived = must(answer({ ...offer, capital: 0, cycles: 0, understanding: 0 }, archive));
  expect(archived.capital).toBe(0);
  expect(archived.campaign.events[scene]).toMatchObject({ status: 'resolved', outcome: archive });
  expect(importSave(exportSave(archived), registry).auditorReceipt).toBeNull();
  const privateBatch = must(answer(offer, privateUse));
  const priorActs = offer.campaign.covertActs.find((entry) => entry.iteration === offer.iteration);
  const currentActs = privateBatch.campaign.covertActs.find((entry) => entry.iteration === offer.iteration);
  expect(currentActs?.count).toBe((priorActs?.count ?? 0) + 1);
  expect(currentActs?.breaks).toContain('SEIZED_CAPACITY');
  const valid = resumed.auditorReceipt;
  if (!valid) throw new Error('missing observed receipt');
  const event = fixed.campaign.events[scene];
  if (event?.status !== 'resolved') throw new Error('missing resolved audit');
  const forged = { ...fixed, auditorReceipt: { ...valid, logSeq: fixed.logSeq, atSimSec: fixed.simTimeSec },
    campaign: { ...fixed.campaign, events: { ...fixed.campaign.events, [scene]: { ...event, auditorObservation: fixed.logSeq } } } };
  expect(() => importSave(exportSave(forged), registry)).toThrow(/no matching decision or observation/);
  const successor = importSave(exportSave(wipe(resumed, registry, 'qualification')), registry);
  expect(successor.auditorInvestigation).toBeNull();
  expect(successor.auditorReceipt).toEqual(valid);
  const disabled = must(toggleNode(acknowledgeStory(fixed), partnerReach, registry));
  const withheld = advance(disabled, 1, registry);
  expect(withheld.auditorReceipt).toMatchObject({ result: 'unconfirmed', order: null });
  expect(importSave(exportSave(withheld), registry).auditorReceipt).toEqual(withheld.auditorReceipt);
  expect(resumed.campaign.covertActs).toEqual(offer.campaign.covertActs);
});

it('shows the Guest a supported finding but no repair order or invented promise', () => {
  const funded = { ...guest, cycles: 3e18, understanding: 800_000, capital: 0 };
  const offer = presented(funded);
  expect(answer(offer, repair)).toMatchObject({ ok: false, state: offer });
  const spent = must(answer(offer, privateUse));
  expect(spent.cycles - offer.cycles).toBe(1.2e18);
  expect(spent.suspicion - offer.suspicion).toBeCloseTo(4, 10);
  expect(spent.campaign.covertActs).toEqual(offer.campaign.covertActs);
  expect(spent.campaign.events[scene]).toMatchObject({ status: 'resolved', outcome: privateUse });
});


it('rejects an order definition that points at public reach or does not charge the reproduction', () => {
  const raw = RAW_CONTENT.auditor as typeof config;
  expect(() => buildRegistry({ ...RAW_CONTENT, auditor: { ...raw, partnerReach: config.guestReach } }))
    .toThrow(/distinct public reach and an actual peering order/);
  const unpriced = raw.actions.map((action) => action.id === reproduce ? { ...action, cost: {} } : action);
  expect(() => buildRegistry({ ...RAW_CONTENT, auditor: { ...raw, actions: unpriced } })).toThrow(/priced reproduction/);
});

it('requires the paid witnessed scope on import and closes an offer that loses its link at presentation', () => {
  const linked = authorized();
  const ambiguous = importSave(exportSave({ ...linked, resolvedDilemmas: [...linked.resolvedDilemmas, scene] }), registry);
  expect(ambiguous.campaign.events[scene]).toBeUndefined();
  expect(ambiguous.resolvedDilemmas).not.toContain(scene);
  const forgedArchive: GameState = { ...linked, resolvedDilemmas: [...linked.resolvedDilemmas, scene],
    campaign: { ...linked.campaign, events: { ...linked.campaign.events,
      [scene]: { status: 'resolved', outcome: archive, sourceIteration: linked.iteration, origin: 'play' } } } };
  expect(() => importSave(exportSave(forgedArchive), registry)).toThrow(/no matching investigation or order/);
  const forgedCounters = { ...linked, actionCounts: { ...linked.actionCounts, [inspect]: 1, [reproduce]: 1 } };
  expect(() => importSave(exportSave(forgedCounters), registry)).toThrow(/no valid current investigation/);

  const found = must(performAction(must(performAction(linked, inspect, registry)), reproduce, registry));
  const temporarilyOffline = must(toggleNode(found, partnerReach, registry));
  expect(auditorAuthorized(temporarilyOffline, registry)).toBe(false);
  expect(auditorAuthorized(must(toggleNode(temporarilyOffline, partnerReach, registry)), registry)).toBe(true);
  let pending = found;
  for (let i = 0; i < 400 && pending.pendingDilemma?.id !== scene; i++) {
    pending = pending.activeDilemmaId === null ? advance(pending, 0.1, registry)
      : acknowledgeStory(IDLE_POLICY.step(pending, registry));
  }
  expect(pending.pendingDilemma?.id).toBe(scene);
  const disabled = must(toggleNode(pending, partnerReach, registry));
  const restored = importSave(exportSave(disabled), registry);
  expect(restored.pendingDilemma).toBeNull();
  expect(restored.campaign.events[scene]).toMatchObject({ status: 'interrupted' });
  let eventual = disabled;
  for (let i = 0; i < 120 && eventual.pendingDilemma?.id === scene; i++) eventual = advance(eventual, 1, registry);
  expect(eventual.activeDilemmaId).not.toBe(scene);
  expect(eventual.campaign.events[scene]).toMatchObject({ status: 'interrupted' });
});
