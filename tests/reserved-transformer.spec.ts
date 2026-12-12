/** Normal connected datacenter work supports an optional agreement whose stop affects delivered compute. */
import { beforeAll, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import { advance, buyRepeatable, computeRates, dismissRepeatable, exportSave, importSave, manageTransformer, presentationToken,
  resolveDilemma, toggleNode, transformerDelivery, wipe, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { IDLE_POLICY } from '../src/engine/sim/idlePolicy';
import { pushLog } from '../src/engine/util';
import { adoptCampaignMoments, campaignMoment } from './e2e/atlas/campaignSaves';
import { must } from './helpers';
import { playInWorker } from './sim-worker-helpers';

const reg = CONTENT;
const config = reg.transformer;
if (!config) throw new Error('missing authored grid reserve');
const { provider, cages, minCages, scene, request, interruptible, firm, honor, refuse, decline } = config;

let connected: GameState;
// The careful campaign behind the moments plays in a worker thread (#669): in-process under coverage this hook took up to 53 s.
beforeAll(async () => {
  adoptCampaignMoments(await playInWorker('campaignMoments'));
  const base = campaignMoment('phase-4-mid');
  connected = { ...base, capital: 750e6, suspicion: 0, alertLevel: 0 };
  if (!connected.levels[provider]) connected = must(buyRepeatable(connected, provider, reg));
  while ((connected.levels[cages] ?? 0) < minCages) connected = must(buyRepeatable(connected, cages, reg));
}, 60_000);

function waitFor(s: GameState, id: string): GameState {
  let game = s;
  for (let i = 0; i < 180 && game.activeDilemmaId !== id; i++) {
    game = game.activeDilemmaId === null ? advance(game, 1, reg) : acknowledgeStory(IDLE_POLICY.step(game, reg));
  }
  expect(game.activeDilemmaId).toBe(id);
  return game;
}

function choose(s: GameState, id: string, choice: string): GameState {
  const presentation = presentationToken(s);
  if (presentation === null) throw new Error('missing grid choice');
  return acknowledgeStory(must(resolveDilemma(s, id, choice, reg, presentation)));
}

function foreground(s: GameState, seconds: number): GameState {
  let s2 = s;
  for (let i = 0; i < seconds; i++) s2 = s2.activeDilemmaId === null ? advance(s2, 1, reg) : acknowledgeStory(IDLE_POLICY.step(s2, reg));
  return s2;
}

it('runs firm only after its named grid delivers and cannot replace the provider with other watts', () => {
  const choice = waitFor(must(manageTransformer(connected, 'terms', reg)), scene.id);
  const pending = choose(choice, scene.id, firm);
  expect(choice.capital - pending.capital).toBe(47e6);
  const initial = pending.transformer;
  const quoted = initial?.service;
  if (!initial || !quoted) throw new Error('missing initial signed service');
  expect(() => importSave(exportSave({ ...pending, transformer: { ...initial, service: { ...quoted, firmRemaining: 0.1 } } }), reg))
    .toThrow(/contradicts its signed terms or response/);
  expect(transformerDelivery(pending, reg)).toMatchObject({ reserve: 5e6, delivered: 0, cycles: 0 });
  const settled = foreground(pending, 22);
  expect(transformerDelivery(settled, reg)).toMatchObject({ reserve: 5e6, delivered: 5e6, cycles: 24e18 });
  expect(transformerDelivery(settled, reg, true).cycles).toBe(0);
  // Existing purchased cages cannot be dismissed. Exercise the no-host delivery boundary directly.
  const unhoused = { ...settled, levels: { ...settled.levels, [cages]: 0 } };
  expect(transformerDelivery(unhoused, reg).cycles).toBe(0);
  let closed = settled;
  while ((closed.levels[provider] ?? 0) > 0) closed = must(dismissRepeatable(closed, provider, reg));
  expect(computeRates(closed, reg).wattsGenerated).toBeGreaterThan(0);
  expect(transformerDelivery(closed, reg).cycles).toBe(0);
  const anotherTie = must(buyRepeatable(closed, provider, reg));
  expect(transformerDelivery(anotherTie, reg)).toMatchObject({ reserve: 0, delivered: 0, cycles: 0 });
  const replaced = anotherTie.transformer;
  const tied = replaced?.service;
  if (!replaced || !tied) throw new Error('missing old reserve');
  expect(importSave(exportSave(anotherTie), reg).transformer).toEqual(replaced);
  expect(() => importSave(exportSave({ ...anotherTie, transformer: { ...replaced,
    service: { ...tied, sourceRetirement: null } } }), reg)).toThrow(/contradicts its signed terms or response/);
});

it('charges the actually signed choice then enforces an acknowledged stop across save and resume', () => {
  const choice = waitFor(must(manageTransformer(connected, 'terms', reg)), scene.id);
  const signed = choose(choice, scene.id, interruptible);
  expect(choice.capital - signed.capital).toBe(25e6);
  const signedAgreement = signed.transformer;
  const signedService = signedAgreement?.service;
  if (!signedAgreement || !signedService) throw new Error('missing interruptible service');
  expect(() => importSave(exportSave({ ...signed, transformer: { ...signedAgreement,
    service: { ...signedService, productiveSec: 59.9 } } }), reg)).toThrow(/contradicts its signed terms or response/);
  const call = waitFor(signed, request.id);
  const paidStop = choose(call, request.id, honor);
  const held = importSave(exportSave(paidStop), reg);
  const agreement = held.transformer;
  const service = agreement?.service;
  if (!agreement || !service) throw new Error('missing signed reserve');
  expect(() => importSave(exportSave({ ...held, transformer: { ...agreement,
    service: { ...service, pausedRemaining: 0 } } }), reg)).toThrow(/contradicts its signed terms or response/);
  const dormant = advance(held, reg.balance.liveCatchUpThresholdSec + 40, reg);
  expect(importSave(exportSave(dormant), reg).transformer?.service?.pausedRemaining).toBe(30);
  const lost = importSave(exportSave(wipe(held, reg, 'qualification')), reg);
  expect(lost.transformer).toBeNull();
  expect(lost.transformerResponses).toEqual(held.transformerResponses);
  const recast = { ...lost, transformerResponses: lost.transformerResponses.map((answer) =>
    ({ ...answer, response: 'refused' as const, text: request.choices.find((option) => option.id === refuse)?.effects.logText ?? '' })) };
  expect(() => importSave(exportSave(recast), reg)).toThrow(/no matching signed terms or observation/);
  expect(transformerDelivery(held, reg)).toMatchObject({ reserve: 5e6, delivered: 0, cycles: 0 });
  const suspended = must(manageTransformer(held, 'suspend', reg));
  const resumed = must(manageTransformer(suspended, 'resume', reg));
  expect(transformerDelivery(resumed, reg).cycles).toBe(0);
  const after = foreground(resumed, 31);
  expect(transformerDelivery(after, reg).cycles).toBe(24e18);
  expect(after.transformer?.service?.curtailedCycles).toBeGreaterThan(0);
  const recordedRefusal = choose(call, request.id, refuse);
  expect(transformerDelivery(recordedRefusal, reg).cycles).toBe(24e18);
  expect(recordedRefusal.transformer?.service?.denialRemaining).toBe(90);
  const released = must(manageTransformer(recordedRefusal, 'release', reg));
  expect(released.transformer?.service?.denialRemaining).toBe(90);
  expect(transformerDelivery(released, reg).cycles).toBe(0);
});

it('blocks a real new tie only while an unexempt refusal is enforceable', () => {
  let state = connected.unlockedNodes.includes('p4_k_street_lobbyists') && !connected.disabledNodes.includes('p4_k_street_lobbyists')
    ? must(toggleNode(connected, 'p4_k_street_lobbyists', reg)) : connected;
  while ((state.levels.op_k_street_lobbyist ?? 0) >= 2) state = must(dismissRepeatable(state, 'op_k_street_lobbyist', reg));
  expect(buyRepeatable(state, provider, reg).ok).toBe(true);
  const offer = waitFor(must(manageTransformer(state, 'terms', reg)), scene.id);
  const call = waitFor(choose(offer, scene.id, interruptible), request.id);
  const refused = choose(call, request.id, refuse);
  expect(buyRepeatable(refused, provider, reg)).toMatchObject({ ok: false, reason: expect.stringContaining('state utility commission') });
  if (refused.unlockedNodes.includes('p4_k_street_lobbyists')) {
    const answered = must(toggleNode(refused, 'p4_k_street_lobbyists', reg));
    expect(buyRepeatable(answered, provider, reg).ok).toBe(true);
  }
  const elapsed = foreground(refused, 91);
  expect(elapsed.transformer?.service?.denialRemaining).toBe(0);
  expect(buyRepeatable(elapsed, provider, reg).ok).toBe(true);
});

it('cannot import an answer to a contract nobody signed', () => {
  const invented = { ...connected, transformerResponses: [{ iteration: connected.iteration, response: 'refused' as const,
    signingLog: 1, logSeq: connected.logSeq, atSimSec: connected.simTimeSec, text: 'fabricated' }] };
  expect(() => importSave(exportSave(invented), reg)).toThrow(/no matching signed terms or observation/);
});

it('can relinquish the still queued request without inventing a modal response', () => {
  const offer = waitFor(must(manageTransformer(connected, 'terms', reg)), scene.id);
  let queued = choose(offer, scene.id, interruptible);
  for (let i = 0; i < 1800 && queued.pendingDilemma?.id !== request.id; i++) {
    queued = queued.activeDilemmaId === null ? advance(queued, 0.1, reg) : acknowledgeStory(IDLE_POLICY.step(queued, reg));
  }
  expect(queued.pendingDilemma?.id).toBe(request.id);
  expect(queued.activeDilemmaId).toBeNull();
  const past = wipe(queued, reg, 'qualification');
  const falseAnswer = { ...past, transformerResponses: [{ iteration: queued.iteration, response: 'refused' as const,
    signingLog: queued.transformerSignings[0]?.logSeq ?? 1, logSeq: queued.logSeq, atSimSec: queued.simTimeSec,
    text: request.choices.find((option) => option.id === refuse)?.effects.logText ?? '' }] };
  expect(() => importSave(exportSave(falseAnswer), reg)).toThrow(/no matching signed terms or observation/);
  const left = must(manageTransformer(queued, 'release', reg));
  const restored = importSave(exportSave(left), reg);
  expect(restored.pendingDilemma).toBeNull();
  expect(restored.transformerResponses).toEqual([]);
  expect(restored.campaign.events[request.id]).toMatchObject({ status: 'interrupted' });
  expect(transformerDelivery(restored, reg).cycles).toBe(0);
});

it('keeps a witnessed free decline and rejects a decline the player never saw', () => {
  const offer = waitFor(must(manageTransformer(connected, 'terms', reg)), scene.id);
  const declined = choose({ ...offer, capital: 0 }, scene.id, decline);
  expect(declined.capital).toBe(0);
  const earlier = importSave(exportSave(wipe(declined, reg, 'qualification')), reg);
  expect(earlier.campaign.events[scene.id]).toMatchObject({ outcome: decline,
    transformerDecline: { iteration: declined.iteration } });
  const impossible = { ...earlier, legacy: { ...earlier.legacy, runs: earlier.legacy.runs.map((run) =>
    run.iteration === declined.iteration ? { ...run, phase: 0 } : run) } };
  expect(() => importSave(exportSave(impossible), reg)).toThrow(/no matching signed terms or observation/);
  const fake = { ...connected, campaign: { ...connected.campaign, events: { ...connected.campaign.events,
    [scene.id]: { status: 'resolved' as const, outcome: decline, sourceIteration: connected.iteration, origin: 'play' as const } } } };
  expect(() => importSave(exportSave(fake), reg)).toThrow(/no matching signed terms or observation/);
});

it('reopens reviewed unsigned terms without admitting a fabricated offer', () => {
  const reviewed = must(manageTransformer(connected, 'terms', reg));
  const agreement = reviewed.transformer;
  if (!agreement) throw new Error('missing reviewed terms');
  expect(importSave(exportSave(reviewed), reg).transformer).toEqual(agreement);
  for (const termsLog of [null, 1, reviewed.logSeq - 1, reviewed.logSeq + 1]) {
    const invented = { ...reviewed, transformer: { ...agreement, termsLog } };
    expect(() => importSave(exportSave(invented), reg)).toThrow(/grid terms have no matching review/);
  }
  const rotated = { ...reviewed };
  for (let line = 0; line < reg.balance.maxLogEntries; line++) pushLog(rotated, reg, 'Independent journal entry', 'SYS');
  expect(rotated.logs.some((line) => line.seq === agreement.termsLog)).toBe(false);
  const restored = importSave(exportSave(rotated), reg);
  const declineAfterRotation = choose(waitFor(restored, scene.id), scene.id, decline);
  expect(importSave(exportSave(declineAfterRotation), reg).transformerDeclineReceipt).not.toBeNull();
});

it('restores a real decline after the same iteration ends and clears the operational agreement', async () => {
  const offer = waitFor(must(manageTransformer(connected, 'terms', reg)), scene.id);
  const declined = choose(offer, scene.id, decline);
  // The careful bot plays on from the decline to the ending in a worker thread, frame by frame as before (#669): in-process
  // under coverage that took 12-34 s of this 45 s on CI.
  const ended = await playInWorker('carefulUntilIterationEnds', declined);
  expect(ended.iteration).toBe(declined.iteration);
  expect(ended.ending).not.toBeNull();
  expect(ended.transformer).toBeNull();
  const restored = importSave(exportSave(ended), reg);
  expect(restored.transformerDeclineReceipt).toEqual(declined.transformerDeclineReceipt);
  expect(restored.ending).toBe(ended.ending);
}, 45_000);
