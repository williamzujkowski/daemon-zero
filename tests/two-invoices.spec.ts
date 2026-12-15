/** The charged lot bypasses the published hold only on the documented independent line. */
import { beforeAll, expect, it } from 'vitest';
import { buildRegistry, CONTENT, RAW_CONTENT } from '../src/content';
import { advance, buyRepeatable, computeRates, cycleContributions, dismissRepeatable, exportSave, importSave, lotCanCommission, lotDelay, manageLot, powerSignature, presentationToken,
  resolveDilemma, unlockNode, wipe, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { IDLE_POLICY } from '../src/engine/sim/idlePolicy';
import { adoptCampaignMoments, campaignMoment } from './e2e/atlas/campaignSaves';
import { must } from './helpers';
import { playInWorker } from './sim-worker-helpers';

const reg = CONTENT;
const config = reg.lot;
if (!config) throw new Error('missing lot');
const { scene, normalBuy, holding, shared, independent, withdraw } = config;

let observed: GameState;
// The careful campaign behind the moments plays in a worker thread (#669): in-process under coverage this hook took up to 56 s.
beforeAll(async () => { adoptCampaignMoments(await playInWorker('campaignMoments')); observed = campaignMoment('phase-4-mid'); }, 60_000);

function base(): GameState {
  const funded = { ...observed, capital: 696e6 };
  return (funded.levels[normalBuy] ?? 0) > 0 ? funded : must(buyRepeatable(funded, normalBuy, reg));
}

function offered(s: GameState): GameState {
  let game = must(manageLot(s, 'terms', reg));
  for (let i = 0; i < 180 && game.activeDilemmaId !== scene.id; i++) {
    game = game.activeDilemmaId === null ? advance(game, 1, reg) : acknowledgeStory(IDLE_POLICY.step(game, reg));
  }
  expect(game.activeDilemmaId).toBe(scene.id);
  return game;
}

function choose(s: GameState, choice: string): GameState {
  const presentation = presentationToken(s);
  if (presentation === null) throw new Error('missing lot choice');
  return acknowledgeStory(must(resolveDilemma(s, scene.id, choice, reg, presentation)));
}

it('traces the real 25/75-second hold without losing the ordinary vendor or paying on inspection', () => {
  const start = base();
  const trace = must(manageLot(start, 'trace', reg));
  expect(trace.capital).toBe(start.capital);
  expect(lotDelay(trace, reg, shared)).toBe(15);
  if (!trace.lotOrder) throw new Error('missing inspected lot');
  let knownHold = trace;
  for (let i = 0; i < 12; i++) knownHold = advance(knownHold, 1, reg);
  expect(lotDelay(knownHold, reg, shared)).toBeCloseTo(63);
  expect(lotDelay(knownHold, reg, independent)).toBe(30);
  const current = offered(knownHold);
  const withoutOrdinaryPod = { ...current, levels: { ...current.levels, [normalBuy]: 0 } };
  expect(lotCanCommission(withoutOrdinaryPod, reg)).toBe(false);
  const cancelled = choose(withoutOrdinaryPod, withdraw);
  expect(cancelled.capital).toBe(current.capital);
  expect(cancelled.lotOrder?.paid).toBeNull();
  const historic = importSave(exportSave(wipe(cancelled, reg, 'qualification')), reg);
  expect(historic.campaign.events[scene.id]).toMatchObject({ outcome: withdraw, lotWithdrawal: { iteration: cancelled.iteration } });
  const withoutWitness = { ...historic, lotWithdrawalReceipt: null };
  expect(() => importSave(exportSave(withoutWitness), reg)).toThrow(/lot withdrawal has no observed decision/);
  const fake = { ...start, campaign: { ...start.campaign, events: { ...start.campaign.events,
    [scene.id]: { status: 'resolved' as const, outcome: withdraw, sourceIteration: start.iteration, origin: 'play' as const } } } };
  expect(() => importSave(exportSave(fake), reg)).toThrow(/lot withdrawal has no observed decision/);
  const fictitiousPointer = importSave(exportSave({ ...start, activeDilemmaId: scene.id, presentationSeq: start.presentationSeq + 1 }), reg);
  expect(fictitiousPointer.activeDilemmaId).toBeNull();
  expect(fictitiousPointer.campaign.events[scene.id]).toBeUndefined();
  const falsePending = importSave(exportSave({ ...start, pendingDilemma: { id: scene.id, firesAtSimSec: start.simTimeSec + 1 } }), reg);
  expect(falsePending.pendingDilemma).toBeNull();
  expect(falsePending.campaign.events[scene.id]).toBeUndefined();
  expect(unlockNode(cancelled, holding, reg)).toMatchObject({ ok: false, state: cancelled });
});

it('pays for and commissions one actual imported lot after a foreground release', () => {
  const trace = must(manageLot(base(), 'trace', reg));
  const current = offered(trace);
  const paid = choose(current, independent);
  expect(current.capital - paid.capital).toBe(285e6);
  expect(paid.unlockedNodes).not.toContain(holding);
  const order = paid.lotOrder;
  const settlement = order?.paid;
  if (!order || !settlement) throw new Error('missing paid lot');
  expect(() => importSave(exportSave({ ...paid, lotOrder: { ...order,
    paid: { ...settlement, releaseAtSec: settlement.releaseAtSec - 2 } } }), reg))
    .toThrow(/recorded source or settlement/);
  const dormant = advance(paid, reg.balance.liveCatchUpThresholdSec + 40, reg);
  expect(lotCanCommission(dormant, reg)).toBe(false);
  const dormantOrder = dormant.lotOrder;
  const dueAt = dormantOrder?.paid?.releaseAtSec;
  if (dueAt === undefined || !dormantOrder) throw new Error('missing dormant lot');
  expect(() => importSave(exportSave({ ...dormant, lotOrder: { ...dormantOrder,
    elapsedSec: dueAt } }), reg)).toThrow(/invalid trace history/);
  const woundUp = importSave(exportSave(wipe(paid, reg, 'qualification')), reg);
  expect(woundUp.lotOrder).toBeNull();
  expect(woundUp.campaign.events[scene.id]).toMatchObject({ outcome: independent,
    lotPurchase: { choice: independent, commissionedLog: null } });
  expect(woundUp.unlockedNodes).not.toContain(holding);
  const oldRecord = woundUp.campaign.events[scene.id];
  if (oldRecord?.status !== 'resolved' || !oldRecord.lotPurchase) throw new Error('missing original payment');
  const forged = { ...woundUp, campaign: { ...woundUp.campaign, events: { ...woundUp.campaign.events,
    [scene.id]: { ...oldRecord, lotPurchase: { ...oldRecord.lotPurchase, commissionedLog: woundUp.logSeq } },
  } } };
  expect(() => importSave(exportSave(forged), reg)).toThrow(/lot commission has no retained receipt/);
  const forgedPair = { ...forged, lotReceipt: { iteration: paid.iteration, logSeq: woundUp.logSeq,
    atSimSec: woundUp.simTimeSec, text: config.independentReceipt } };
  expect(() => importSave(exportSave(forgedPair), reg)).toThrow(/lot receipt has no matching commission/);
  expect(lotCanCommission(paid, reg)).toBe(false);
  let withoutNormalPods = paid;
  while ((withoutNormalPods.levels[normalBuy] ?? 0) > 0) withoutNormalPods = must(dismissRepeatable(withoutNormalPods, normalBuy, reg));
  let later = importSave(exportSave(withoutNormalPods), reg);
  expect(later.levels[normalBuy]).toBe(0);
  expect(later.lotOrder?.tracePodLevel).toBeGreaterThan(0);
  for (let i = 0; i < 150 && !lotCanCommission(later, reg); i++) {
    later = later.activeDilemmaId === null ? advance(later, 1, reg) : acknowledgeStory(IDLE_POLICY.step(later, reg));
  }
  const commissioned = must(unlockNode(later, holding, reg));
  expect(commissioned.capital).toBe(later.capital);
  expect(commissioned.unlockedNodes).toContain(holding);
  expect(commissioned.lotOrder?.paid?.commissioned).toBe(true);
  expect(unlockNode(commissioned, holding, reg)).toMatchObject({ ok: false, state: commissioned });
  const restored = importSave(exportSave(commissioned), reg);
  expect(restored.lotOrder?.paid?.commissioned).toBe(true);
  expect(cycleContributions(restored, reg).some(({ id, cyclesPerSec }) => id === holding && cyclesPerSec > 0)).toBe(true);
  const noSupply = { ...restored, levels: {}, unlockedNodes: [holding] };
  expect(cycleContributions(noSupply, reg).some(({ id }) => id === holding)).toBe(false);
  expect(powerSignature(noSupply, computeRates(noSupply, reg), reg)?.terms.some(({ classId }) => classId === 'evaporative_towers')).toBe(false);
  const source = reg.repeatables.get('rep_p4_grid_interconnect');
  if (!source) throw new Error('missing grid provider');
  const throttled = { ...reg, repeatables: new Map(reg.repeatables).set(source.id, { ...source, perLevel: { ...source.perLevel, wattsDelta: 1e6 } }) };
  const someSupply = { ...noSupply, levels: { [source.id]: 1 } };
  const partial = computeRates(someSupply, throttled);
  expect(powerSignature(someSupply, partial, throttled)?.terms.find(({ classId }) => classId === 'evaporative_towers')?.watts).toBeCloseTo(1e6);
  expect(restored.campaign.events[scene.id]).toMatchObject({ lotPurchase: { commissionedLog: expect.any(Number) } });
  const afterWipe = importSave(exportSave(wipe(restored, reg, 'qualification')), reg);
  expect(afterWipe.lotReceipt).toEqual(restored.lotReceipt);
});

it('rejects a reversed hold window or a nonexistent paid holding', () => {
  const raw = RAW_CONTENT.lot as typeof config;
  expect(() => buildRegistry({ ...RAW_CONTENT, lot: { ...raw, holdEnd: 20 } })).toThrow(/two distinct priced release schedules/);
  expect(() => buildRegistry({ ...RAW_CONTENT, lot: { ...raw, holding: 'missing-holding' } })).toThrow(/prepaid powered physical holding/);
  const fraudulent = raw.scene.choices.map((choice) => choice.id === shared
    ? { ...choice, effects: { ...choice.effects, capitalDelta: 1e9 } } : choice);
  expect(() => buildRegistry({ ...RAW_CONTENT, lot: { ...raw, scene: { ...raw.scene, choices: fraudulent } } }))
    .toThrow(/choices may only record their authored receipt/);
});

it('keeps the earlier shared quote and a throttled Hall purchase real, with paid hold timing immutable', () => {
  const start = base();
  const traced = must(manageLot(start, 'trace', reg));
  let later = traced;
  for (let i = 0; i < 12; i++) later = advance(later, 1, reg);
  const terms = offered(later);
  const quote = lotDelay(terms, reg, shared);
  expect(quote).toBeGreaterThan(30);
  const paid = choose(terms, shared);
  expect(terms.capital - paid.capital).toBe(210e6);
  const order = paid.lotOrder;
  const settlement = order?.paid;
  if (!order || !settlement) throw new Error('missing paid hold');
  expect(settlement.releaseAtSec).toBeCloseTo(75);
  const expedited = { ...paid, lotOrder: { ...order, paid: { ...settlement, orderedAtSec: 10, releaseAtSec: 25 } } };
  expect(() => importSave(exportSave(expedited), reg)).toThrow(/recorded source or settlement/);
  const hall = 'rep_p4_tensor_halls';
  const retained = must(buyRepeatable(paid, hall, reg));
  expect(retained.levels[hall]).toBe((paid.levels[hall] ?? 0) + 1);
  expect(retained.lotOrder?.paid?.choice).toBe(shared);
});
