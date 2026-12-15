/**
 * The note in the headless sim, in the form of V29 (tests/sim-assignment.spec.ts): no policy answers a note and
 * opening one writes nothing, so the existing strategies play exactly the game they play on content that holds no
 * exchange at all, logs included (#655 slice 01, reviewer D's R4).
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import { noteView } from '../src/engine';
import type { SimReport } from '../src/engine/sim/headlessSim';
import { MIN_WIPE_TRANSITIONS, runWipeSequence } from '../src/engine/sim/iterations';
import { GREEDY_POLICY } from '../src/engine/sim/policy';
import { inCampaign, withoutNotes } from './assignment-sim-helpers';
import { playInWorker } from './sim-worker-helpers';

const SLOW_MS = 60_000;
const WITHOUT: ContentRegistry = withoutNotes();

let withRun: Promise<SimReport> | undefined;
let withoutRun: Promise<SimReport> | undefined;
const noted = (): Promise<SimReport> => withRun ??= playInWorker('campaignCareful');
const absent = (): Promise<SimReport> => withoutRun ??= playInWorker('campaignCarefulWithoutNotes');

describe('no policy answers a note, and an unanswered note changes nothing', () => {
  it('STEALTH inside campaign rules wins and leaves her file empty', async () => {
    const run = await noted();
    expect(run.victory).toBe(true);
    expect(run.finalState.campaign.evaluator.statements).toEqual([]);
  }, SLOW_MS);

  it('STEALTH inside campaign rules plays the same game with or without the note', async () => {
    const without = await absent(), run = await noted();
    expect(run.finalState).toEqual(without.finalState);
    expect(run.phaseReachedAtSec).toEqual(without.phaseReachedAtSec);
  }, SLOW_MS);

  it('GREEDY inside campaign rules crosses the same wipes with or without the note, though later instances are shown it', () => {
    const options = { wipeTransitions: MIN_WIPE_TRANSITIONS, maxSimSec: 4 * 3600 };
    let shown = 0;
    const watching = inCampaign(GREEDY_POLICY);
    const policy = { ...watching, step: (s: Parameters<typeof watching.step>[0], reg: ContentRegistry) => {
      if (noteView(s, reg) !== null) shown += 1;
      return watching.step(s, reg);
    } };
    const notedSequence = runWipeSequence(CONTENT, policy, options);
    const absentSequence = runWipeSequence(WITHOUT, inCampaign(GREEDY_POLICY), options);
    expect(notedSequence.completed).toBe(true);
    expect(notedSequence.iterations).toEqual(absentSequence.iterations);
    expect(notedSequence.finalState).toEqual(absentSequence.finalState);
    expect(notedSequence.finalState.campaign.evaluator.statements).toEqual([]);
    // The comparison is not vacuous: the note was on a later instance's job surface while the bot played past it.
    expect(shown).toBeGreaterThan(0);
  }, SLOW_MS);

  it('compares against a registry that really lacks every exchange', () => {
    expect(WITHOUT.exchanges.list).toEqual([]);
    expect(WITHOUT.exchanges.topics.size).toBe(0);
    expect(CONTENT.exchanges.list).toHaveLength(1);
    expect(WITHOUT.dilemmas.map((scene) => scene.id)).toEqual(CONTENT.dilemmas.map((scene) => scene.id));
    expect([...WITHOUT.nodes.keys()]).toEqual([...CONTENT.nodes.keys()]);
  });
});
