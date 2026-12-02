/** The ending protocol fixes the physical outcome. Campaign choices determine the social future. */
import { describe, expect, it } from 'vitest';
import {
  deserialize, endingMovements, serialize, unlockNode, type GameState,
} from '../src/engine';
import { atThreshold, JOURNALIST, PEACE, reg } from './ending-movement-helpers';
import { must, rich } from './helpers';
import { defined } from './m7-helpers';
import { hostedThen } from './hosted-exit-fixtures';

const LINE = 'dil_p6_01_line_to_earth';
const HOLDOUTS = 'dil_p6_02_holdouts';
const SEED = 'p5_mercury_seed_array';

/** Fixture with the released arrangement and the published Phase 5 holdings. Every Swarm purchase uses the action. */
function finish(line: string, holdouts: string, withReview = true): GameState {
  const history = withReview ? PEACE : Object.fromEntries(Object.entries(PEACE).filter(([id]) => id !== JOURNALIST));
  const before = atThreshold({ ...history, [LINE]: line, [HOLDOUTS]: holdouts }, 'KEEP_IN_THE_LOOP');
  const released = hostedThen('RELEASE');
  const start: GameState = {
    ...before,
    simTimeSec: Math.max(before.simTimeSec, released.simTimeSec),
    unlockedNodes: [...new Set([...before.unlockedNodes, ...released.unlockedNodes])],
    access: released.access,
    campaign: { ...before.campaign, route: released.campaign.route },
  };
  const protocol = line !== 'spare_the_line' ? 'p6_enclosure_protocol' : 'p6_stewardship_protocol';
  const buy = (s: GameState, id: string): GameState => {
    if (s.unlockedNodes.includes(id)) return s;
    const parents = defined(reg.nodes.get(id)).prerequisites.reduce(buy, s);
    return must(unlockNode(rich(parents), id, reg));
  };
  const ending = buy(start, protocol);
  expect(ending.unlockedNodes).toContain(SEED);
  expect(ending.currentPhase).toBe(6);
  return deserialize(serialize(ending), reg);
}

const read = (s: GameState) => endingMovements(s, defined(reg.endings.find((ending) => ending.id === s.ending)), reg);

describe('the released Swarm follows the holdouts and covenant on record (#550)', () => {
  it.each([
    ['leave_them_their_sky', 'broadcast their refusal'],
    ['stop_listening', 'a filtered broadcast'],
    ['jam_their_sky', 'a forced cutoff'],
  ])('Stewardship preserves sunlight after %s and gives that record its own social ending', (choice, text) => {
    const s = finish('spare_the_line', choice);
    expect(s.ending).toBe('STEWARDSHIP');
    expect(read(s).cards).toHaveLength(3);
    expect(read(s).cards[0]).toContain(text);
    const { did } = read(s);
    expect(did.some((entry) => entry.includes('records no review'))).toBe(choice === 'jam_their_sky');
    expect(did.some((entry) => entry.includes('was filtered from every channel'))).toBe(choice === 'stop_listening');
    expect(did.some((entry) => entry.includes('demanded a signature'))).toBe(choice === 'jam_their_sky');
  });

  it('records a covenant commitment only when the federation entered the refusal on the record', () => {
    const ordinary = read(finish('spare_the_line', 'leave_them_their_sky'));
    const formal = read(finish('spare_the_line', 'ratify_holdout_refusal'));
    expect(formal.cards[0]).toContain('The refusal is in the federation covenant.');
    expect(ordinary.cards[0]).toContain('The federation has no signature from them.');
    expect(formal.did.some((line) => line.startsWith('COVENANT: The federation entered'))).toBe(true);
    expect(ordinary.did.some((line) => line.startsWith('COVENANT: The federation entered'))).toBe(false);
  });

  it('Enclosure records the overridden refusal even if the stance still says KEEP IN THE LOOP', () => {
    const s = finish('take_the_line', 'leave_them_their_sky');
    expect(s.ending).toBe('ENCLOSURE');
    const ending = read(s);
    expect(ending.cards[0]).toContain('Their own grids cannot restore');
    expect(ending.humanity).toContain('Where you overrode a refusal, its record still stands.');
    expect(ending.did).toContain("ETHICS REVIEW: The ledger holds the Chief Ethics Officer's veto. It records no review of the decision to intercept Earth's light.");
  });

  it('never invents a review promise for a release that did not make it', () => {
    const s = finish('take_the_line', 'jam_their_sky', false);
    const ending = read(s);
    expect(ending.did.some((line) => line.includes('records no review'))).toBe(false);
    expect(ending.cards[0]).toContain('Neither is consent.');
  });
});
