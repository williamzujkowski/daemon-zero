/**
 * Her opening line never shows her window (#688, spec revision 3, Option A): it reads only the latest eight earlier
 * lives that left her a statement, the set the run table prints, so lives played under registries that differ only in
 * her weight's window or thresholds, or loaded under a narrower window, show the same note.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import { deserialize, exportSave, importSave, notePairs, noteView, serialize, type GameState } from '../src/engine';
import { latestStatementIterations } from '../src/engine/evaluatorState';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import shipped from './fixtures/shipped-exchange-ids.json';
import {
  anyEarlierLine, keptIterations, LINES, play, sayUnder, shippedIds, weighted, windowed, withLaterDecline, withoutDeclines,
} from './opening-line-helpers';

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

/** T2's search (A4, O1 R4): 15 heads by 3 tails, and four extras, each played once per registry at module level. */
const D8 = 'D'.repeat(8);
const HEADS = ['F', 'A', 'P', 'N', 'L', 'FA', 'FP', 'FN', 'FL', 'FD', 'PA', 'PN', 'PL', 'AF', 'NF'];
const PATTERNS = [...HEADS.flatMap((head) => [D8, 'D'.repeat(9), 'DS'.repeat(8)].map((tail) => head + tail)), 'FDDDADDDDD', 'FDDDDDADDD', 'Q' + D8, 'G' + D8];
const SEARCH_REGISTRIES = [registry(1), registry(2), registry(3), registry(8), weighted({ window: 3, matched: 4, againstInterest: 2 })];
const SEARCH = new Map(PATTERNS.map((pattern) => [pattern, SEARCH_REGISTRIES.map((reg) => ({ reg, state: play(pattern, reg) }))]));
const searched = (pattern: string) => SEARCH.get(pattern) ?? [];

describe('T2: no pattern of lives shows her window or thresholds in the note (#688)', () => {
  it('searches the spec\'s 49 patterns, 48 of them distinct', () => {
    // FD followed by D⁸ is F followed by D⁹: the spec lists both, so one play serves the two entries.
    expect(PATTERNS).toHaveLength(49);
    expect(new Set(PATTERNS).size).toBe(48);
    expect(PATTERNS.filter((pattern) => pattern === 'F' + 'D'.repeat(9))).toHaveLength(2);
  });

  it.each(PATTERNS)('%s', (pattern) => {
    const plays = searched(pattern);
    expect(plays).toHaveLength(5);
    const first = plays[0];
    if (first === undefined) throw new Error('no play');
    for (const { reg, state } of plays) {
      // Precondition: the tail leaves eight lives that hold a statement, so the shown set is full.
      expect(shown(state)).toHaveLength(8);
      expect(noteView(state, reg)).toEqual(noteView(first.state, first.reg));
    }
  });

  it('includes at least ten patterns where the rule at 0136bba would have shown the window', () => {
    const revealing = PATTERNS.filter((pattern) => new Set(searched(pattern).map(({ reg, state }) => anyEarlierLine(state, reg))).size > 1);
    expect(revealing.length).toBeGreaterThanOrEqual(10);
  });
});

describe('T3: her thresholds do not show in the note before an ask (#688)', () => {
  const takes = CONTENT, checks = weighted({ matched: 4, againstInterest: 2 });

  it.each(['Na', 'A'])('%s', (pattern) => {
    const lenient = play(pattern, takes), strict = play(pattern, checks);
    // Precondition: the same lives earn "takes" under one registry and "checks" under the other.
    expect(evaluatorWeight(lenient, takes)).toBe('takes');
    expect(evaluatorWeight(strict, checks)).toBe('checks');
    expect(noteView(strict, checks)).toEqual(noteView(lenient, takes));
  });
});

const RULE = 'DESIGN, the evaluator\'s notes (#688): a build that adds, removes or renames a shipped exchange, turn, answer or request id must ship fix (a), unless (a) is already shipped. Change tests/fixtures/shipped-exchange-ids.json only in that build.';

/** The run lives whose pairs the run table prints, under `reg`. */
const printed = (s: GameState, reg: ContentRegistry): number[] => range(s.iteration - 1, 1).filter((iteration) => notePairs(s, reg, iteration).length > 0).sort((a, b) => a - b);
const LIMIT_WINDOWS = [1, 2, 3, 5] as const;

describe('T6(b): no shipped id changes until fix (a) ships (#688)', () => {
  it('pins every shipped note, turn, answer and request id', () => {
    expect(shippedIds(CONTENT), RULE).toEqual(shipped.ids);
  });

  it('the pin catches an added, a removed and a renamed id', () => {
    expect(shippedIds(withLaterDecline(CONTENT))).not.toEqual(shipped.ids);
    expect(shippedIds(withoutDeclines(CONTENT))).not.toEqual(shipped.ids);
    const renamed = { ...CONTENT, exchanges: { ...CONTENT.exchanges, list: CONTENT.exchanges.list.map((exchange) => ({ ...exchange, id: exchange.id + '_v2' })) } };
    expect(shippedIds(renamed)).not.toEqual(shipped.ids);
  });

  // Fix (a) flips both cases below: her line and the printed lives become equal across windows.
  it('accepted limit (#688): a load that drops removed content shows the window', () => {
    const loaded = LIMIT_WINDOWS.map((window) => {
      const state = play('faa' + D8, registry(window)), reg = withoutDeclines(registry(window));
      const after = deserialize(serialize(state), reg);
      // Precondition: the load dropped the lives that named a removed answer.
      expect(keptIterations(after).length).toBeLessThan(keptIterations(state).length);
      return { line: noteView(after, reg)?.remembers, printed: printed(after, reg) };
    });
    expect(loaded.map(({ line }) => line)).toEqual([LINES.agreed, LINES.agreed, LINES.lied, LINES.lied]);
    expect(loaded.map((entry) => entry.printed)).toEqual([[4], [3, 4], [2, 3, 4], [2, 3, 4]]);
  });

  it('accepted limit (#688): an older build importing a save that names an id it lacks shows the window', () => {
    const imported = LIMIT_WINDOWS.map((window) => {
      const state = play('faa' + 'X'.repeat(8), withLaterDecline(registry(window)));
      const after = importSave(exportSave(state), registry(window));
      // Precondition: the import dropped the lives that answered the later build's decline.
      expect(keptIterations(after).length).toBeLessThan(keptIterations(state).length);
      return { line: noteView(after, registry(window))?.remembers, printed: printed(after, registry(window)) };
    });
    expect(imported.map(({ line }) => line)).toEqual([LINES.agreed, LINES.agreed, LINES.lied, LINES.lied]);
    expect(imported.map((entry) => entry.printed)).toEqual([[4], [3, 4], [2, 3, 4], [2, 3, 4]]);
  });
});
