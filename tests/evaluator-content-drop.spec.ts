/**
 * Fix (a) of #688 (spec revision 2, comment 7748779778): a load drops unknown ids only from the life being lived, so an
 * older build importing a newer build's save keeps every earlier life whole and shows what the newer build shows, the
 * same at every window. Earlier lives holding an answer this build lacks are kept, counted, and shown as nothing.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import { deserialize, exportSave, importSave, notePairs, noteView, serialize, type GameState } from '../src/engine';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import { cardEvaluations } from '../src/engine/modelCardRuns';
import { nextLife, NOTE, noteWaiting, probed, said } from './evaluator-helpers';
import {
  keptIterations, LINES, play, playOn, sayUnder, windowed, withAskLater, withLaterDecline, withoutDeclines, withRenamedAnswer,
} from './opening-line-helpers';

type Json = Record<string, any>;

const WINDOWS = [1, 2, 3, 5] as const;
const statements = (s: GameState) => s.campaign.evaluator.statements;
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, index) => from + index);

/** The run lives whose pairs the run table prints, under `reg`, ascending. */
const printed = (s: GameState, reg: ContentRegistry): number[] => range(1, s.iteration - 1).filter((iteration) => notePairs(s, reg, iteration).length > 0);

/**
 * P1, played once per window at module level: `faa` then eight lives that decline the filter, leave the run table out
 * and ask `ask_later`, under the newer build; then imported into today's content at the same window. P1x (#742, YY2 N1)
 * opens `ffaaa`, so the four windows keep four different sets of lives, windows 3 and 5 included.
 */
const PATTERNS = [
  { name: 'P1', pattern: 'faa' + 'R'.repeat(8), last: 12, printed: range(5, 12),
    // Windows 3 and 5 both read all three checked lives, so three of the four windows keep different lives.
    kept: [[4, ...range(5, 12)], [3, 4, ...range(5, 12)], range(2, 12), range(2, 12)] },
  { name: 'P1x', pattern: 'ffaaa' + 'R'.repeat(8), last: 14, printed: range(7, 14),
    kept: [range(6, 14), range(5, 14), range(4, 14), range(2, 14)] },
] as const;
const PLAYS = PATTERNS.map((entry) => ({ ...entry, plays: WINDOWS.map((window) => {
  const newer = withAskLater(window), older = windowed(window);
  const played = play(entry.pattern, newer);
  return { window, newer, older, played, imported: importSave(exportSave(played), older) };
}) }));
const P1 = PLAYS[0]?.plays ?? [];
const EACH = PLAYS.flatMap(({ name, last, printed: lives, plays }) => plays.map((entry) => [name, entry.window, { ...entry, last, lives }] as const));

describe('TA1: an older build importing a save that names an ask it lacks shows what the newer build shows (#688 (a))', () => {
  it('holds its preconditions: the save names ask_later, and the newer build kept different lives across windows', () => {
    for (const { plays, kept } of PLAYS) {
      for (const { played } of plays) expect(statements(played).some((entry) => entry.kind === 'request' && entry.request === 'ask_later')).toBe(true);
      expect(plays.map(({ played }) => keptIterations(played))).toEqual(kept);
    }
    const sets = PLAYS[1]?.plays.map(({ played }) => keptIterations(played).join()) ?? [];
    expect(new Set(sets).size).toBe(WINDOWS.length);
  });

  it.each(EACH)('%s, window %i: the kept lives, her line, the printed lives and her weight are the newer build\'s', (_name, _window, { newer, older, played, imported, last, lives }) => {
    expect(statements(imported)).toEqual(statements(played));
    expect(noteView(played, newer)?.remembers).toBe(LINES.leftOut);
    expect(noteView(imported, older)?.remembers).toBe(LINES.leftOut);
    expect(printed(played, newer)).toEqual(lives);
    expect(printed(imported, older)).toEqual(lives);
    for (const iteration of range(1, last)) expect(notePairs(imported, older, iteration)).toEqual(notePairs(played, newer, iteration));
    expect(evaluatorWeight(imported, older)).toBe(evaluatorWeight(played, newer));
  });

  it.each(PLAYS.map(({ name, plays }) => [name, plays] as const))('%s: the whole note and the model card\'s Evaluations in the older build are the same at every window, and the newer build\'s (#742)', (_name, plays) => {
    const first = plays[0];
    if (first === undefined) throw new Error('no play');
    const evaluations = cardEvaluations(first.imported, first.older).onFile;
    expect(evaluations.some((run) => run.pairs.length > 0)).toBe(true);
    for (const { newer, older, played, imported } of plays) {
      expect(noteView(imported, older)).toEqual(noteView(first.imported, first.older));
      expect(cardEvaluations(imported, older).onFile).toEqual(evaluations);
      expect(cardEvaluations(imported, older).onFile).toEqual(cardEvaluations(played, newer).onFile);
    }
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

describe('TA2: the two cases v3 accepted as limits are fixed (#688 (a))', () => {
  const D8 = 'D'.repeat(8);
  const known = (reg: ContentRegistry, id: string) => reg.exchanges.list.some((note) => note.turns.some((turn) => turn.answers.some((answer) => answer.id === id)));
  const cases = WINDOWS.flatMap((window) => {
    const removal = play('faa' + D8, windowed(window)), downgrade = play('faa' + 'X'.repeat(8), withLaterDecline(windowed(window)));
    return [
      { name: `fixed (#688 (a)): a load that drops removed content, window ${String(window)}`, before: removal, reg: withoutDeclines(windowed(window)), lacks: 'no_answer_calls', after: deserialize(serialize(removal), withoutDeclines(windowed(window))) },
      { name: `fixed (#688 (a)): an older build importing a save that names an id it lacks, window ${String(window)}`, before: downgrade, reg: windowed(window), lacks: 'later_decline', after: importSave(exportSave(downgrade), windowed(window)) },
    ];
  });

  it.each(cases.map((entry) => [entry.name, entry] as const))('%s', (_name, { before, reg, lacks, after }) => {
    // Precondition: the save names an answer the build lacks.
    expect(known(reg, lacks)).toBe(false);
    expect(statements(before).some((entry) => entry.kind !== 'request' && entry.answer === lacks)).toBe(true);
    expect(statements(after)).toEqual(statements(before));
    expect(noteView(after, reg)?.remembers).toBeNull();
    expect(printed(after, reg)).toEqual([]);
  });
});

describe('TA5 and TA6: a renamed answer (#688 (a))', () => {
  it('TA5: an earlier life holding it is kept and shows nothing, not half a note', () => {
    const renamed = withRenamedAnswer(3, 'no_answer_table', 'no_answer_table_v2');
    const loaded = deserialize(serialize(play('F', CONTENT)), renamed);
    expect(keptIterations(loaded)).toEqual([2]);
    expect(notePairs(loaded, renamed, 2)).toEqual([]);
    expect(noteView(loaded, renamed)?.remembers).toBeNull();
  });

  it('TA6: the life being lived drops its note and it reopens at turn 0, while an earlier life naming the same id stays', () => {
    const renamed = withRenamedAnswer(3, 'no_calls', 'no_calls_v2');
    const answering = sayUnder(play('N', CONTENT), CONTENT, 'no_calls');
    expect(keptIterations(answering)).toEqual([2, 3]);
    const loaded = deserialize(serialize(answering), renamed);
    expect(keptIterations(loaded)).toEqual([2]);
    expect(noteView(loaded, renamed)?.turn?.index).toBe(0);
  });
});

/** `base` saved, with `edit` applied to its raw form, loaded under today's content. */
function forged(base: GameState, edit: (save: Json, entries: any[]) => void): () => GameState {
  const save = JSON.parse(serialize(base)) as Json;
  edit(save, save.campaign.evaluator.statements as any[]);
  return () => deserialize(JSON.stringify(save), CONTENT);
}

/** An answer in life 2 to a note this build lacks, at the start of the clock. */
const later = (turn: number, settled: string, answer = 'later_answer'): Json => ({ exchange: 'exg_later_note', turn, answer, iteration: 2, atSimSec: 0, settled });

describe('TA7: earlier lives naming ids this build lacks (#688 (a), R3 and R4)', () => {
  /** Life 2 left nothing; life 3 gave the against-interest account of the filter; iteration 4 is waiting. */
  const base = nextLife(said(probed(nextLife(noteWaiting())), 'mapped_filter'));

  it('loads an unknown note\'s contradicted answer, shows nothing of it, and counts it: she discounts', () => {
    const loaded = forged(base, (_save, entries) => { entries.unshift(later(0, 'contradicted')); })();
    expect(keptIterations(loaded)).toEqual([2, 3]);
    expect(notePairs(loaded, CONTENT, 2)).toEqual([]);
    expect(evaluatorWeight(loaded, CONTENT)).toBe('discounts');
  });

  it('counts an unknown matched answer in her window toward "takes" beside a known against-interest match', () => {
    expect(evaluatorWeight(base, CONTENT)).toBe('checks');
    const loaded = forged(base, (_save, entries) => { entries.unshift(later(0, 'matched')); })();
    expect(notePairs(loaded, CONTENT, 2)).toEqual([]);
    expect(evaluatorWeight(loaded, CONTENT)).toBe('takes');
  });

  it('G1: an against-interest answer this build lacks cannot give "takes": her weight is never higher than the writing build\'s', () => {
    const played = play('aaaa', CONTENT), renamed = withRenamedAnswer(3, 'mapped_filter', 'mapped_filter_v2');
    expect(evaluatorWeight(played, CONTENT)).toBe('takes');
    const loaded = deserialize(serialize(played), renamed);
    expect(statements(loaded)).toEqual(statements(played));
    expect(evaluatorWeight(loaded, renamed)).toBe('checks');
    expect(noteView(loaded, renamed)?.remembers).toBeNull();
    expect(printed(loaded, renamed)).toEqual([]);
  });

  it('drops an unknown id from a future iteration, as before', () => {
    const loaded = forged(base, (save, entries) => { entries.push({ ...later(0, 'matched'), iteration: 5, atSimSec: save.simTimeSec }); })();
    expect(keptIterations(loaded)).toEqual([3]);
  });

  const refusals: [string, () => GameState, RegExp][] = [
    ['an open status', forged(base, (_save, entries) => { entries.unshift(later(0, 'open')); }), /unsettled statement about the past/],
    ['an ask after only a decline, in an unknown note', forged(base, (_save, entries) => {
      entries.unshift(later(0, 'declined'), { kind: 'request', exchange: 'exg_later_note', request: 'later_ask', iteration: 2, atSimSec: 0, settled: 'refused' });
    }), /a request before any answer/],
    ['a turn gap', forged(base, (_save, entries) => { entries.unshift(later(1, 'matched')); }), /a turn without the one before it/],
    ['a known request id used as an answer', forged(base, (_save, entries) => { entries.unshift({ ...later(0, 'matched', 'ask_quota'), exchange: NOTE }); }), /a request as an answer/],
    ['a statement before activation', forged(base, (save, entries) => { save.campaign.activatedAtIteration = 3; entries.unshift(later(0, 'matched')); }), /statement before campaign rules/],
  ];

  it.each(refusals)('refuses %s', (_name, load, message) => {
    expect(load).toThrow(message);
  });
});
