/**
 * Her opening line never shows her window (#688, spec revision 3, Option A): it reads only the latest eight earlier
 * lives that left her a statement, the set the run table prints, so lives played under registries that differ only in
 * her weight's window or thresholds, or loaded under a narrower window, show the same note.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import { deserialize, exportSave, importSave, noteView, serialize, type GameState } from '../src/engine';
import { latestStatementIterations } from '../src/engine/evaluatorState';
import { anyEarlierLine, keptIterations, LINES, play, sayUnder, windowed } from './opening-line-helpers';

const WINDOWS = [1, 2, 3, 5, 8] as const;
const REGISTRIES = new Map(WINDOWS.map((window) => [window, windowed(window)]));
const registry = (window: number): ContentRegistry => {
  const reg = REGISTRIES.get(window as (typeof WINDOWS)[number]);
  if (reg === undefined) throw new Error(`no registry for window ${String(window)}`);
  return reg;
};

/** T1's constructions (W1, 7664774663 N1), played once per window at module level: no `it` builds a play. */
const T1_PATTERNS = ['FADDDDDDDD', 'FAPDDDDDDDD'] as const;
const T1 = new Map(T1_PATTERNS.map((pattern) => [pattern, new Map(WINDOWS.map((window) => [window, play(pattern, registry(window))]))]));
const t1 = (pattern: (typeof T1_PATTERNS)[number], window: number): GameState => {
  const state = T1.get(pattern)?.get(window as (typeof WINDOWS)[number]);
  if (state === undefined) throw new Error(`no play for ${pattern} under window ${String(window)}`);
  return state;
};

const shown = (s: GameState): number[] => latestStatementIterations(s.campaign.evaluator.statements, s.iteration);
const range = (from: number, to: number): number[] => Array.from({ length: from - to + 1 }, (_, index) => from - index);

describe('T0: her line reads exactly the latest eight lives that left a statement (#688)', () => {
  const eight = play('ADDDDDDD', CONTENT), nine = play('ADDDDDDDD', CONTENT);

  it('still remembers the eighth life back, and an answer in this life changes nothing', () => {
    expect(eight.iteration).toBe(10);
    expect(shown(eight)).toEqual(range(9, 2));
    expect(noteView(eight, CONTENT)?.remembers).toBe(LINES.agreed);
    const answering = sayUnder(eight, CONTENT, 'no_answer_calls');
    expect(answering.campaign.evaluator.statements.some((entry) => entry.iteration === 10)).toBe(true);
    expect(noteView(answering, CONTENT)?.remembers).toBe(LINES.agreed);
  });

  it('forgets the ninth life back aloud, though a wipe keeps it for her window', () => {
    expect(nine.iteration).toBe(11);
    expect(shown(nine)).toEqual(range(10, 3));
    // Precondition: the matched life is still on file (her window keeps it), so main's rule would name it.
    expect(keptIterations(nine)).toContain(2);
    expect(anyEarlierLine(nine, CONTENT)).toBe(LINES.agreed);
    expect(noteView(nine, CONTENT)?.remembers).toBe(LINES.declined);
  });
});

describe('T1: the same lives under windows 1, 2, 3, 5 and 8 show the same note (#688)', () => {
  it.each(T1_PATTERNS)('%s', (pattern) => {
    const narrow = t1(pattern, 1), wide = t1(pattern, 8);
    // Preconditions: the wipes kept different lives, and the wider state holds the lie outside the shown set.
    expect(keptIterations(narrow)).not.toEqual(keptIterations(wide));
    expect(keptIterations(wide)).toContain(2);
    expect(shown(wide)).not.toContain(2);
    expect(wide.campaign.evaluator.statements.some((entry) => entry.iteration === 2 && entry.settled === 'contradicted')).toBe(true);
    for (const window of WINDOWS) {
      const state = t1(pattern, window);
      expect(state.iteration).toBe(narrow.iteration);
      expect(noteView(state, registry(window))).toEqual(noteView(narrow, registry(1)));
    }
    expect(noteView(narrow, registry(1))?.remembers).toBe(LINES.declined);
  });
});

describe('T4: a load under a narrower window leaves the note as it was (#688)', () => {
  const wide = T1_PATTERNS.flatMap((pattern) => WINDOWS.filter((window) => window > 1).map((window) => [pattern, window] as const));

  it.each(wide)('%s played under window %i', (pattern, window) => {
    const state = t1(pattern, window), before = noteView(state, registry(window));
    // Precondition: the window-1 load evicted at least one iteration.
    const one = importSave(exportSave(state), registry(1));
    expect(keptIterations(one).length).toBeLessThan(keptIterations(state).length);
    expect(noteView(one, registry(1))).toEqual(before);
    for (const narrower of WINDOWS.filter((candidate) => candidate < window)) {
      expect(noteView(importSave(exportSave(state), registry(narrower)), registry(narrower))).toEqual(before);
    }
  });

  it.each(T1_PATTERNS.flatMap((pattern) => WINDOWS.map((window) => [pattern, window] as const)))('%s reloads unchanged under its own window %i', (pattern, window) => {
    const state = t1(pattern, window);
    expect(noteView(deserialize(serialize(state), registry(window)), registry(window))).toEqual(noteView(state, registry(window)));
  });
});
