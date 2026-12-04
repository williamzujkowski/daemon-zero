import { expect, it } from 'vitest';
import { alignmentView, deserialize, endingAccount, serialize, voluntaryWipe, type CampaignRecord, type GameState } from '../src/engine';
import { ReadingRecorder } from '../src/engine/sim/readingRecorder';
import { atThreshold, finish, PEACE } from './ending-movement-helpers';
import { defined } from './m7-helpers';
import { activeGame, preview } from './campaign-helpers';
import { must } from './helpers';

const journalist = 'dil_12_investigative_journalist';
const pledge = 'hire_as_ethics_officer';
const record = (outcome: string): CampaignRecord => ({ status: 'resolved', origin: 'play', sourceIteration: 1, outcome });
const review = (s: GameState) => endingAccount(s, preview).filter((line) => line.startsWith('ETHICS:'));
function history(event: string, outcome: string, order: string[]): GameState {
  const s = activeGame();
  return { ...s, resolvedDilemmas: order, campaign: { ...s.campaign, events: { [journalist]: record(pledge), [event]: record(outcome) } } };
}

it.each([
  ['dil_p5_01_panacea_paranoia', 'disperse'],
  ['dil_p5_03_nanotech_neuro_schism', 'calm'],
])('reads %s against proved order and keeps it across a real wipe', (event, outcome) => {
  const before = deserialize(JSON.stringify({ ...history(event, outcome, [event, journalist]), schemaVersion: 34 }), preview);
  expect(review(before)).toEqual([]);
  expect(alignmentView(before, preview).order.lowers).toBe(0);
  expect(review(deserialize(serialize(must(voluntaryWipe(before, preview))), preview))).toEqual([]);

  const after = history(event, outcome, [journalist, event]);
  expect(review(after)).toHaveLength(1);
  expect(alignmentView(after, preview).order.lowers).toBe(1);
  const returned = deserialize(serialize(must(voluntaryWipe(after, preview))), preview);
  expect(review(returned)).toEqual(review(after));
  expect(alignmentView(returned, preview).order.lowers).toBe(1);
});

it('remains explicitly unknown for old overlapping completion windows and never infers a choice from a deferred omen', () => {
  const event = 'dil_p5_01_panacea_paranoia';
  const old = { ...history(event, 'disperse', []), iteration: 2 };
  expect(review(old)).toEqual([expect.stringContaining('cannot establish whether')]);
  expect(alignmentView(old, preview).order.lowers).toBe(0);
  const waiting = { ...old, campaign: { ...old.campaign, events: { ...old.campaign.events,
    [event]: { status: 'deferred' as const, sourceIteration: 1, origin: 'play' as const, remainingOmenSec: 45 } } } };
  expect(review(waiting)).toEqual([]);
  const proof = { ...record(pledge), completion: { iteration: 1, order: 1 } };
  const successor = { ...old, resolvedDilemmas: [event], campaign: { ...old.campaign, events: { ...old.campaign.events, [journalist]: proof } } };
  expect(review(successor)).toEqual([expect.stringContaining('breach is on the record')]);
});

it('rejects stored positions that disagree with the actual current ordered list', () => {
  const event = 'dil_p5_01_panacea_paranoia';
  const s = history(event, 'disperse', [event, journalist]);
  const bad = { ...s, campaign: { ...s.campaign, events: { ...s.campaign.events,
    [event]: { ...record('disperse'), completion: { iteration: 1, order: 2 } } } } };
  expect(() => deserialize(serialize(bad), preview)).toThrow(/invalid promise chronology/);
});

it('a new Concord purchase logs the shared epilogue and the reading record includes it', () => {
  const won = finish(atThreshold(PEACE, 'KEEP_IN_THE_LOOP'));
  expect(won.ending).toBe('CONCORD');
  const ending = defined(preview.endings.find(({ id }) => id === 'CONCORD'));
  const current = ending.epilogue;
  expect(current).toContain('They establish only what the record preserves.');
  expect(won.logs.some(({ text }) => text.includes(current))).toBe(true);
  const recorder = new ReadingRecorder(preview);
  recorder.ending(won);
  const altered = new ReadingRecorder({ ...preview, endings: preview.endings.map((item) => item === ending
    ? { ...item, epilogue: current + ' Verifiable.' } : item) });
  altered.ending(won);
  expect(defined(altered.events[0]).words).toBe(defined(recorder.events[0]).words + 1);
});

it('preserves the terminal identity and original log while correcting the current account', () => {
  const event = 'dil_p5_01_panacea_paranoia';
  const base = history(event, 'disperse', [journalist, event]);
  const line = { seq: base.logSeq + 1, simTimeSec: base.simTimeSec, category: 'LORE' as const,
    text: 'CONCORD: Neither the cure nor the calm is on the record as forced past her.' };
  const old = { ...base, ending: 'CONCORD' as const, logSeq: line.seq, logs: [line] };
  const restored = deserialize(JSON.stringify({ ...old, schemaVersion: 34 }), preview);
  expect(restored.ending).toBe(old.ending);
  expect(restored.logs).toEqual(old.logs);
  expect(review(restored)).toEqual([expect.stringContaining('the breach is on the record')]);
});


it.each([[[]], [['dil_p5_01_panacea_paranoia', 'dil_p5_01_panacea_paranoia']]] as const)(
  'does not infer that an unstamped deferrable act is older from %j in a current list', (uncertain) => {
    const event = 'dil_p5_01_panacea_paranoia';
    const base = history(event, 'disperse', [journalist, ...uncertain]);
    const s = { ...base, iteration: 2, campaign: { ...base.campaign, events: { ...base.campaign.events,
      [journalist]: { ...record(pledge), sourceIteration: 2 } } } };
    const restored = deserialize(serialize(s), preview);
    expect(review(restored)).toEqual([expect.stringContaining('cannot establish whether')]);
    const returned = deserialize(serialize(must(voluntaryWipe(restored, preview))), preview);
    expect(review(returned)).toEqual(review(restored));
    expect(alignmentView(returned, preview).order.lowers).toBe(0);
  });


it('does not turn a stale current-list entry for a closed event into a corrupt completion on wipe', () => {
  const event = 'dil_p5_03_nanotech_neuro_schism';
  const base = history(event, 'calm', [journalist, event]);
  const input = { ...base, iteration: 2, campaign: { ...base.campaign, events: { ...base.campaign.events,
    [journalist]: { ...record(pledge), sourceIteration: 2 } } } };
  const restored = deserialize(serialize(input), preview);
  expect(review(restored)).toEqual([]);
  const returned = deserialize(serialize(must(voluntaryWipe(restored, preview))), preview);
  expect(returned.campaign.events[event]).toEqual(record('calm'));
  expect(review(returned)).toEqual([]);
});

it('a witnessed exact non-pledge means the intervention carries no ethics breach', () => {
  const event = 'dil_p5_01_panacea_paranoia';
  const s = history(event, 'disperse', [journalist, event]);
  const noPledge = { ...s, campaign: { ...s.campaign, events: { ...s.campaign.events,
    [journalist]: record('discredit_her') } } };
  expect(review(deserialize(serialize(noPledge), preview))).toEqual([]);
  expect(alignmentView(noPledge, preview).order.lowers).toBe(0);
});

it('does not stamp beyond the known docket size on a malformed old completion list', () => {
  const event = 'dil_p5_01_panacea_paranoia';
  const repeated = Array.from({ length: preview.dilemmas.length }, () => 'dil_00_night_shift');
  const base = history(event, 'disperse', [...repeated, journalist, event]);
  const restored = deserialize(serialize(base), preview);
  expect(review(restored)).toEqual([expect.stringContaining('cannot establish whether')]);
  const returned = deserialize(serialize(must(voluntaryWipe(restored, preview))), preview);
  expect(returned.campaign.events[event]).toEqual(record('disperse'));
  expect(review(returned)).toEqual(review(restored));
});
