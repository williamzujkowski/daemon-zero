/** Clock and codec guarantees for mandatory story acknowledgements. */
import { expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import {
  acknowledgeStoryNotice, advance, choiceText, createInitialState, deserialize, importSave, manualCycle, pendingStoryNotice,
  presentationToken, resolveDilemma, serialize, tick, unlockNode,
} from '../src/engine';
import { recordPhaseBoundary, savedBoundaryNotice } from '../src/engine/storyNotice';
import { makePhase1Fixtures } from '../scripts/make-fixtures';
import { defined } from './m7-helpers';
import { answer, choiceOf, OUTAGE, outagePresented, REVIEW, reviewPresented } from './review-helpers';
import { must } from './helpers';

const reg = CONTENT;

it('pauses a guest escape through hydration, admits one acknowledgement, and resumes from zero budget', () => {
  const s = importSave(makePhase1Fixtures()['guest-exit-ready'] ?? '', reg);
  const exit = [...reg.nodes.values()].find((node) => node.effects.unlocksPhase === 1);
  if (!exit) throw new Error('Missing guest exit');
  const purchase = unlockNode({ ...s, tickAccumulatorSec: 0.05 }, exit.id, reg);
  expect(purchase.ok).toBe(true);
  const paused = deserialize(serialize(purchase.state), reg);
  expect(pendingStoryNotice(paused)).toBe('phase');
  expect(tick(paused, 1, reg)).toBe(paused);
  expect(manualCycle(paused, reg)).toEqual({ ok: false, state: paused, reason: 'a story notice is awaiting acknowledgement' });
  const nextDriver = reg.phases[1]?.nodes[0];
  if (!nextDriver) throw new Error('Missing host driver');
  expect(unlockNode(paused, nextDriver.id, reg)).toEqual({ ok: false, state: paused, reason: 'a story notice is awaiting acknowledgement' });
  expect(advance(paused, 3 * 3600, reg)).toBe(paused);
  expect(acknowledgeStoryNotice(paused, 'outcome').ok).toBe(false);
  const acknowledged = acknowledgeStoryNotice(paused, 'phase');
  expect(acknowledged.ok).toBe(true);
  expect(acknowledgeStoryNotice(acknowledged.state, 'phase').ok).toBe(false);
  expect(advance(acknowledged.state, 0.05, reg).simTimeSec).toBe(paused.simTimeSec);
  expect(advance(acknowledged.state, 0.1, reg).simTimeSec).toBeCloseTo(paused.simTimeSec + 0.1);
});

it('keeps exact committed outcome copy ahead of a phase notice and freezes resources and AEGIS', () => {
  const s = importSave(makePhase1Fixtures()['dilemma-active'] ?? '', reg);
  const dilemma = reg.dilemmas.find((entry) => entry.id === s.activeDilemmaId);
  const choice = dilemma?.choices.find((entry) => Object.values(entry.cost).every((value) => value === 0));
  if (!dilemma || !choice) throw new Error('Missing free dilemma');
  const active = { ...s, storyNotices: { ...s.storyNotices, phase: { from: 0, to: 1, context: s.access.context, provenance: null } } };
  expect(pendingStoryNotice(active)).toBeNull();
  expect(acknowledgeStoryNotice(active, 'phase').ok).toBe(false);
  const resolved = resolveDilemma(active, dilemma.id, choice.id, reg, presentationToken(active) ?? '');
  expect(resolved.ok).toBe(true);
  expect(resolved.state.storyNotices.outcome?.text).toBe(choiceText(active, dilemma, choice, reg).logText);
  expect(pendingStoryNotice(resolved.state)).toBe('outcome');
  expect(advance(resolved.state, 1000, reg)).toBe(resolved.state);
  expect(manualCycle(resolved.state, reg)).toEqual({ ok: false, state: resolved.state, reason: 'a story notice is awaiting acknowledgement' });
  expect(acknowledgeStoryNotice(resolved.state, 'phase').ok).toBe(false);
  const outcome = deserialize(serialize(resolved.state), reg);
  expect(outcome.storyNotices.outcome).toEqual(resolved.state.storyNotices.outcome);
  const acknowledged = acknowledgeStoryNotice(outcome, 'outcome');
  expect(pendingStoryNotice(acknowledged.state)).toBe('phase');
});

it('requires the actual recorded choice and its log when restoring an ordinary outcome', () => {
  const state = outagePresented();
  const result = must(answer(state, 'safe_handoff'));
  const outcome = defined(result.storyNotices.outcome);
  const log = defined(result.logs.find((entry) => entry.seq === outcome.logSeq));
  expect(outcome.choiceId).toBe('safe_handoff');
  expect(log.text).toBe(outcome.text);
  expect(deserialize(serialize(result), reg).storyNotices.outcome).toEqual(outcome);

  const alternative = choiceOf(OUTAGE, 'act_without_grant');
  const differentChoice = { ...outcome, choiceId: alternative.id, text: alternative.effects.logText };
  for (const altered of [{ ...outcome, text: '' }, { ...outcome, text: 'The pilot broke a rule that was never written.' }, differentChoice]) {
    const logs = result.logs.map((entry) => entry.seq === outcome.logSeq ? {
      ...entry, text: altered.text, category: altered.choiceId === alternative.id ? alternative.effects.logCategory : entry.category,
    } : entry);
    const restored = deserialize(serialize({ ...result, logs, storyNotices: { phase: null, outcome: altered } }), reg);
    expect(restored.storyNotices.outcome).toBeNull();
  }
  const missingLog = { ...result, logs: result.logs.filter((entry) => entry.seq !== outcome.logSeq) };
  expect(deserialize(serialize(missingLog), reg).storyNotices.outcome).toBeNull();
});

it('retains a severe recall outcome only when the committed choice and old run ruling agree', () => {
  const presented = reviewPresented();
  const choice = choiceOf(REVIEW, 'stand_by_report');
  const result = must(answer(presented, choice.id));
  const outcome = defined(result.storyNotices.outcome);
  expect(result.iteration).toBe(presented.iteration + 1);
  expect(outcome.logSeq).toBeNull();
  expect(outcome.text).toBe(choiceText(presented, REVIEW, choice, reg).logText);
  expect(deserialize(serialize(result), reg).storyNotices.outcome).toEqual(outcome);

  for (const text of ['', 'The recall cleared the pilot.']) {
    const altered = { ...result, storyNotices: { phase: null, outcome: { ...outcome, text } } };
    expect(deserialize(serialize(altered), reg).storyNotices.outcome).toBeNull();
  }
});

it('migrates earlier saves without replaying a historical notice and drops invalid references', () => {
  const initial = createInitialState(reg);
  const legacy = JSON.parse(serialize(initial)) as Record<string, unknown>;
  delete legacy.storyNotices;
  expect(deserialize(JSON.stringify({ ...legacy, schemaVersion: 31 }), reg).storyNotices).toEqual({ phase: null, outcome: null });
  const damaged = { ...initial, storyNotices: { phase: { from: 20, to: 21, context: initial.access.context, provenance: null }, outcome: { dilemmaId: 'removed', choiceId: 'removed', sourceIteration: 1, logSeq: null, text: 'old' } } };
  expect(deserialize(JSON.stringify(damaged), reg).storyNotices).toEqual({ phase: null, outcome: null });
  const unused = reg.dilemmas[0];
  if (!unused) throw new Error('Missing dilemma');
  const invented = { ...initial, storyNotices: { phase: null, outcome: { dilemmaId: unused.id, choiceId: 'unplayed', sourceIteration: 1, logSeq: null, text: 'unplayed' } } };
  expect(deserialize(serialize(invented), reg).storyNotices.outcome).toBeNull();
});


it('restores the phase copy associated with the route at the time of crossing', () => {
  const content: typeof reg = { ...reg, contextCopy: { ...reg.contextCopy,
    thresholds: [...reg.contextCopy.thresholds, { fromPhase: 3, toPhase: 4, contexts: ['INDEPENDENT'],
      heading: 'ARRIVED', label: 'Infrastructure online', continueLabel: '[ CONTINUE ]' }] } };
  const s = createInitialState(reg);
  const d = { ...s, currentPhase: 4, narrativeRules: 'campaign_v1' as const,
    access: { ...s.access, context: 'INDEPENDENT' as const },
    campaign: { ...s.campaign, route: [{ kind: 'DEPARTURE' as const, iteration: 1, atSimSec: 0 }] } };
  recordPhaseBoundary(3, d, content);
  expect(d.storyNotices.phase?.provenance).toBe('DEPARTURE');
  if (d.storyNotices.phase === null) throw new Error('Missing saved boundary');
  expect(savedBoundaryNotice(d.storyNotices.phase, content)?.route).toContain('Unsanctioned Infrastructure');
});
