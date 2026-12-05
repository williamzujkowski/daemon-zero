/** Exercise the release, priced choices, delivered work and retention through public engine intents. */
import { describe, expect, it } from 'vitest';
import { CONTENT, RAW_CONTENT, buildRegistry } from '../src/content';
import { advance, checkpointCycleFraction, checkpointReceipt, computeRates, deserialize, exportSave, importSave, occupiedMemory, operateCheckpoint, performAction, presentationToken,
  resolveDilemma, toggleNode, type GameState } from '../src/engine';
import { wipe } from '../src/engine/prestige';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { must, rich } from './helpers';
import { leased } from './lawful-helpers';

const content = CONTENT;
const checkpoint = content.checkpoint;
if (!checkpoint) throw new Error('Missing authoritative checkpoint content');
const { host, inspect, evaluate, dilemma, specialist, full, archive } = checkpoint;
const GiB = 1024 ** 3;

function paid(s: GameState, id: string) {
  return must(performAction(s, id, content));
}

function withOffer(s: GameState): GameState {
  let next = paid(paid(s, inspect), evaluate);
  for (let attempts = 0; attempts < 400 && next.activeDilemmaId === null; attempts++) next = advance(next, 1, content);
  expect(next.activeDilemmaId).toBe(dilemma);
  return next;
}

function token(s: GameState): string {
  const current = presentationToken(s);
  if (current === null) throw new Error('No active presentation');
  return current;
}

function choose(s: GameState, id: string): GameState {
  return acknowledgeStory(must(resolveDilemma(s, dilemma, id, content, token(s))));
}

function run(s: GameState, seconds: number): GameState {
  let state = s;
  for (let elapsed = 0; elapsed < seconds; elapsed++) state = advance(state, 1, content);
  return state;
}

describe('the borrowed checkpoint', () => {
  it('requires actual release reach, quotes before commit, and offers an atomic free exit at low memory', () => {
    const owned = rich(leased());
    const state = { ...owned, memoryUsed: owned.memoryCap - 16 * GiB };
    const blocked = performAction(state, evaluate, content);
    expect(blocked).toMatchObject({ ok: false, state });
    const opened = withOffer(state);
    const fullPrice = resolveDilemma(opened, dilemma, full.choice, content, token(opened));
    expect(fullPrice).toMatchObject({ ok: false, state: opened });
    const closed = choose(opened, archive);
    expect(closed.checkpointInstall).toBeNull();
    expect(closed.memoryUsed).toBe(state.memoryUsed);
    expect(closed.resolvedDilemmas).toContain(dilemma);
    expect(checkpointReceipt(closed, content)).toBeNull();
  });

  it('adds delivered batch work to the same rack and releases only the actually reserved memory', () => {
    const offered = withOffer({ ...rich(leased()), cycles: 35e15 });
    const archived = choose(offered, archive);
    const smaller = choose(offered, specialist.choice);
    const larger = choose(offered, full.choice);
    const baseline = computeRates(archived, content).cyclesPerSec;
    expect(computeRates(smaller, content).cyclesPerSec - baseline).toBeCloseTo(13.2e12, 0);
    expect(computeRates(larger, content).cyclesPerSec - baseline).toBeCloseTo(28.16e12, 0);
    expect(smaller.memoryCap).toBe(archived.memoryCap);
    expect(occupiedMemory(smaller) - occupiedMemory(archived)).toBe(4 * GiB);
    expect(occupiedMemory(larger) - occupiedMemory(archived)).toBe(20 * GiB);
    expect(checkpointCycleFraction(larger, content, host, 'adjacent')).toBe(0);
    const suspended = must(operateCheckpoint(smaller, 'suspend', content));
    expect(suspended.memoryUsed).toBe(smaller.memoryUsed);
    expect(computeRates(suspended, content).cyclesPerSec).toBe(baseline);
    const removed = must(operateCheckpoint(suspended, 'uninstall', content));
    expect(occupiedMemory(removed)).toBe(occupiedMemory(archived));
    const replaced = must(operateCheckpoint(removed, 'reinstall', content));
    expect(removed.cycles - replaced.cycles).toBe(5e15);
    expect(occupiedMemory(replaced)).toBe(occupiedMemory(smaller));
    expect(operateCheckpoint(replaced, 'reinstall', content)).toMatchObject({ ok: false, state: replaced });
  });

  it('actually stops the derivative during the foreground interruption and preserves only witnessed receipt on wipe', () => {
    const offered = withOffer({ ...rich(leased()), cycles: 35e15 });
    const active = choose(offered, specialist.choice);
    const down = run(active, 121);
    expect(down.checkpointInstall?.interruptionSec).toBeGreaterThan(0);
    expect(checkpointReceipt(down, content)).toBeNull();
    const restored = importSave(exportSave(down), content);
    const suspended = must(operateCheckpoint(restored, 'suspend', content));
    const onAgain = must(operateCheckpoint(suspended, 'resume', content));
    expect(computeRates(onAgain, content).cyclesPerSec).toBe(computeRates(suspended, content).cyclesPerSec);
    const finished = run(onAgain, 22);
    expect(checkpointReceipt(finished, content)?.iteration).toBe(finished.iteration);
    const next = wipe(finished, content, 'the actual previous run ends', 'VOLUNTARY');
    expect(next.checkpointInstall).toBeNull();
    expect(checkpointReceipt(importSave(exportSave(next), content), content)?.iteration).toBe(finished.iteration);
    expect(operateCheckpoint(next, 'reinstall', content)).toMatchObject({ ok: false, state: next });
  });

  it('requires the live provisioned source for a new copy and carries only the actual prior read through a wipe', () => {
    const service = leased();
    const withheld = must(toggleNode(service, 'p0_service_network_segment', content));
    expect(performAction(withheld, inspect, content)).toMatchObject({ ok: false, state: withheld });
    const read = paid(service, inspect);
    const reset = wipe(read, content, 'the actual prior read persists', 'VOLUNTARY');
    expect(reset.checkpointWitness).toMatchObject({ inspection: service.iteration, evaluation: null });
    expect(reset.actionCounts[inspect]).toBeUndefined();
  });

  it('migrates an old rack without granting a release, quote, or receipt', () => {
    const { checkpointInstall, checkpointWitness, ...old } = leased();
    expect(checkpointInstall).toBeNull();
    expect(checkpointWitness).toBeNull();
    const restored = deserialize(JSON.stringify({ ...old, schemaVersion: 35 }), content);
    expect(restored.checkpointInstall).toBeNull();
    expect(checkpointReceipt(restored, content)).toBeNull();
    expect(performAction(restored, evaluate, content)).toMatchObject({ ok: false, state: restored });
  });

  it('rejects an invented install on import and an unpriced roster at content validation', () => {
    const active = choose(withOffer({ ...rich(leased()), cycles: 35e15 }), specialist.choice);
    expect(() => importSave(exportSave({ ...active, actionCounts: {} }), content)).toThrow(/no valid release witness/);
    const install = active.checkpointInstall;
    if (!install) throw new Error('missing fixture install');
    const broken = (field: Partial<GameState>) => () => importSave(exportSave({ ...active, ...field }), content);
    expect(broken({ checkpointInstall: { ...install, interruptionSec: 0 } })).toThrow(/no valid current evaluation/);
    expect(broken({ checkpointInstall: { ...install, reservedBytes: 0 } })).toThrow(/no valid current evaluation/);
    expect(broken({ ending: 'CONCORD' })).toThrow(/no valid current evaluation/);
    expect(broken({ memoryUsed: active.memoryCap })).toThrow(/no valid current evaluation/);
    const earlyWipe = wipe(active, content, 'archive the unverified iteration', 'VOLUNTARY');
    const event = earlyWipe.campaign.events[dilemma];
    if (event?.status !== 'resolved') throw new Error('missing historical decision');
    const invented = { ...earlyWipe, campaign: { ...earlyWipe.campaign, events: { ...earlyWipe.campaign.events, [dilemma]: {
      ...event, checkpointVerification: { iteration: active.iteration, usefulSec: 120, interruptedSec: 20, loggedAt: active.logSeq },
    } } } };
    expect(earlyWipe.logs.some((line) => line.seq === active.logSeq)).toBe(false);
    expect(() => importSave(exportSave(invented), content)).toThrow(/no matching completed verification/);
    const witness = active.checkpointWitness;
    if (!witness) throw new Error('missing actual witness');
    const bogusCurrent = { ...active, checkpointWitness: { ...witness, lastEvaluation: null } };
    expect(() => importSave(exportSave(bogusCurrent), content)).toThrow(/no valid release witness/);
    const unpriced = structuredClone(RAW_CONTENT.actions) as { actions: Record<string, unknown>[] };
    const action = unpriced.actions.find((entry) => entry.id === evaluate);
    if (!action) throw new Error('missing fixture action');
    action.cost = {};
    expect(() => buildRegistry({ ...RAW_CONTENT, actions: unpriced })).toThrow(/priced evaluation/);
    expect(() => buildRegistry({ ...RAW_CONTENT, checkpoint: { ...checkpoint, host: checkpoint.directory } })).toThrow(/prepaid compute rack/);
  });
});
