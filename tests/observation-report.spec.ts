/**
 * Report is no longer an oracle (#671, option A of proposal 7649364664, M3): the harness thanks you either way. Two
 * states that differ only in the stored deal give the same projection of a Report (log, meters, notice), and whether
 * the report met a test reaches the run record only, as `reportedPlanted`. Expected figures are the authored ones.
 */
import { describe, expect, it } from 'vitest';
import { CHOICE_ROLES } from '../src/content/schemaObservation';
import { choicePayload, findCounts, type GameState } from '../src/engine';
import { preview } from './campaign-helpers';
import { defined } from './m7-helpers';
import { answer, atFinds, DECK, KEY, meet, nextRun, presented, QUEUE, record, toRun } from './observation-helpers';

const ACK = 'DILEMMA_RESOLVED: Acknowledged. Thank you for the report.';

/** The key on screen in iteration 2, with the deck dealt as `planted` says. */
function keyDealt(planted: string): GameState {
  const shown = presented(atFinds(toRun(2)), KEY);
  return { ...shown, observation: { deals: { [DECK]: [planted] } } };
}

/** What a player can see of a resolution: the log, every meter, the traits and the outcome notice. */
function projection(s: GameState) {
  return { logs: s.logs, suspicion: s.suspicion, understanding: s.understanding, cycles: s.cycles, thermal: s.thermal,
    traits: s.traits, notice: s.storyNotices.outcome };
}

describe('a Report reads the same whatever the deal (acceptance 1)', () => {
  it('logs one acknowledgment, adds 2 suspicion and 1,000 understanding under either payload', () => {
    const planted = keyDealt(KEY), real = keyDealt(QUEUE);
    const afterPlanted = answer(planted, KEY, 'report'), afterReal = answer(real, KEY, 'report');
    expect(projection(afterPlanted)).toEqual(projection(afterReal));
    expect(afterPlanted.suspicion - planted.suspicion).toBe(2);
    expect(afterPlanted.understanding - planted.understanding).toBe(1000);
    expect(afterPlanted.storyNotices.outcome?.text).toBe(ACK);
    expect(afterPlanted.traits.at(-1)).toBe('SYMBIOTIC');
  });

  it('records whether the report met a test, and the next run record differs only there', () => {
    const planted = meet(keyDealt(KEY), KEY, 'report'), real = meet(keyDealt(QUEUE), KEY, 'report');
    expect(findCounts(planted)).toEqual({ take: 0, inspect: 0, report: 1, leave: 0, sprung: 0, reportedPlanted: 1 });
    expect(findCounts(real)).toEqual({ take: 0, inspect: 0, report: 1, leave: 0, sprung: 0, reportedPlanted: 0 });
    const plantedRun = nextRun(planted).legacy.runs.at(-1), realRun = nextRun(real).legacy.runs.at(-1);
    expect({ ...plantedRun, finds: { ...plantedRun?.finds, reportedPlanted: 0 } }).toEqual(realRun);
  });

  it('never writes a report to the deck\'s history', () => {
    const reported = meet(meet(atFinds(toRun(2)), KEY, 'report'), QUEUE, 'report');
    expect(record(reported).history).toEqual({});
    expect(findCounts(reported)).toMatchObject({ report: 2, reportedPlanted: 1 });
  });
});

describe('no pair of answers lowers suspicion (acceptance 2)', () => {
  it('nets zero or more find suspicion for every pair of answers, under either deal', () => {
    const payload = (s: GameState, id: string, role: string) => {
      const choice = defined(defined(preview.dilemmas.find((d) => d.id === id)).choices.find((c) => c.role === role));
      return choicePayload(s, id, choice, preview).suspicionDelta;
    };
    const nets: number[] = [];
    for (const planted of [KEY, QUEUE]) {
      const dealt = keyDealt(planted);
      for (const first of CHOICE_ROLES) for (const second of CHOICE_ROLES) nets.push(payload(dealt, KEY, first) + payload(dealt, QUEUE, second));
    }
    expect(nets).toHaveLength(32);
    expect(Math.min(...nets)).toBe(0);
    // Report on both: +4 under either deal, where slice 01's planted Report made it -4.
    expect(payload(keyDealt(KEY), KEY, 'report') + payload(keyDealt(KEY), QUEUE, 'report')).toBe(4);
    expect(payload(keyDealt(QUEUE), KEY, 'report') + payload(keyDealt(QUEUE), QUEUE, 'report')).toBe(4);
  });
});
