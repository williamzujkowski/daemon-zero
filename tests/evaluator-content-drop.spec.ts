/**
 * Fix (a) of #688 (spec revision 2, comment 7748779778): a load drops unknown ids only from the life being lived, so an
 * older build importing a newer build's save keeps every earlier life whole and shows what the newer build shows, the
 * same at every window. Earlier lives holding an answer this build lacks are kept, counted, and shown as nothing.
 */
import { describe, expect, it } from 'vitest';
import type { ContentRegistry } from '../src/content/registry';
import { exportSave, importSave, notePairs, noteView, type GameState } from '../src/engine';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import { keptIterations, LINES, play, playOn, windowed, withAskLater } from './opening-line-helpers';

const WINDOWS = [1, 2, 3, 5] as const;
const statements = (s: GameState) => s.campaign.evaluator.statements;
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, index) => from + index);

/** The run lives whose pairs the run table prints, under `reg`, ascending. */
const printed = (s: GameState, reg: ContentRegistry): number[] => range(1, s.iteration - 1).filter((iteration) => notePairs(s, reg, iteration).length > 0);

/**
 * P1, played once per window at module level: `faa` then eight lives that decline the filter, leave the run table out
 * and ask `ask_later`, under the newer build; then imported into today's content at the same window.
 */
const P1 = WINDOWS.map((window) => {
  const newer = withAskLater(window), older = windowed(window);
  const played = play('faa' + 'R'.repeat(8), newer);
  return { window, newer, older, played, imported: importSave(exportSave(played), older) };
});

describe('TA1: an older build importing a save that names an ask it lacks shows what the newer build shows (#688 (a))', () => {
  it('holds its preconditions: the save names ask_later, and the newer build kept different lives across windows', () => {
    for (const { played } of P1) expect(statements(played).some((entry) => entry.kind === 'request' && entry.request === 'ask_later')).toBe(true);
    // Windows 3 and 5 both read all three checked lives, so three of the four windows keep different lives.
    expect(P1.map(({ played }) => keptIterations(played))).toEqual([[4, ...range(5, 12)], [3, 4, ...range(5, 12)], range(2, 12), range(2, 12)]);
  });

  it.each(P1.map((entry) => [entry.window, entry] as const))('window %i: the kept lives, her line, the printed lives and her weight are the newer build\'s', (_window, { newer, older, played, imported }) => {
    expect(statements(imported)).toEqual(statements(played));
    expect(noteView(played, newer)?.remembers).toBe(LINES.leftOut);
    expect(noteView(imported, older)?.remembers).toBe(LINES.leftOut);
    expect(printed(played, newer)).toEqual(range(5, 12));
    expect(printed(imported, older)).toEqual(range(5, 12));
    for (const iteration of range(1, 12)) expect(notePairs(imported, older, iteration)).toEqual(notePairs(played, newer, iteration));
    expect(evaluatorWeight(imported, older)).toBe(evaluatorWeight(played, newer));
  });

  it('the whole note in the older build is the same at every window', () => {
    const first = P1[0];
    if (first === undefined) throw new Error('no play');
    for (const { older, imported } of P1) expect(noteView(imported, older)).toEqual(noteView(first.imported, first.older));
  });
});

describe('TA3 and TA4: the round trip and a wipe after the import (#688 (a))', () => {
  it.each(P1.map((entry) => [entry.window, entry] as const))('window %i: newer, older, newer keeps every statement', (_window, { newer, imported, played }) => {
    expect(statements(importSave(exportSave(imported), newer))).toEqual(statements(played));
  });

  it.each(P1.map((entry) => [entry.window, entry] as const))('window %i: one decline-only life in each build keeps the same lives', (_window, { newer, older, imported, played }) => {
    expect(keptIterations(playOn(imported, 'D', older))).toEqual(keptIterations(playOn(played, 'D', newer)));
  });
});
