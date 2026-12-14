/**
 * Fixtures for the forged note (#696): lives reached through public actions. Stated inputs, labelled: funds (`rich`) and the
 * AEGIS lock set just below the strike point before the ticks that strike (`struck`).
 */
import { CONTENT } from '../src/content';
import { advance, decodeNote, voluntaryWipe, type GameState } from '../src/engine';
import { fresh, grant, must, PHASE0, PHASE1, PHASE2, rich } from './helpers';

export const HUNTER = 'pn_past_the_hunter';
export const SURVIVES = 'pn_what_survives';
export const PEERING = 'p3_lead_dead_peering';
export const COLD = 'p3_lead_cold_volumes';

/** The subnet route to the firewall breach (the dead-drop included, so held notes are kept), funded. */
export const crossBreach = (s: GameState): GameState => grant(rich(s), ...PHASE0, ...PHASE1, ...PHASE2);

/**
 * AEGIS strikes this life through ticks. STATED INPUT: the lock is set to 99.5 first; the scan the life already runs does the
 * rest, and the strike itself is the tick pipeline's.
 */
export function struck(s: GameState): GameState {
  let t: GameState = { ...s, aegisLock: 99.5 };
  for (let step = 0; step < 400 && t.iteration === s.iteration; step++) t = advance(t, 0.25, CONTENT);
  if (t.iteration === s.iteration || t.legacy.runs.at(-1)?.kind !== 'AEGIS') throw new Error('no AEGIS strike');
  return t;
}

/** Decodes `id`, or fails the test. */
export const decoded = (s: GameState, id: string): GameState => must(decodeNote(s, id, CONTENT));

/** Life 2 at the breach after `then` (by default decoding ckpt-0401), struck by AEGIS in Phase 3: life 3 at tick 0. */
export const lifeTwoStruck = (then: (s: GameState) => GameState = (s) => decoded(s, HUNTER)): GameState =>
  struck(then(crossBreach(must(voluntaryWipe(fresh(), CONTENT)))));

/** Life 3 at the breach after life 2 decoded ckpt-0401 and AEGIS struck it in Phase 3. */
export const lifeThree = (): GameState => crossBreach(lifeTwoStruck());
