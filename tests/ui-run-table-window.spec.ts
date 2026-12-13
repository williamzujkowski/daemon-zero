// @vitest-environment happy-dom
/**
 * The run table never shows her window (#687, model card spec revision 5 change B0): the same lives played under two
 * registries that differ only in how many lives her weight reads keep different statements, yet print the same table,
 * and the model card built from them is the same in its view and in every section (revision 5 I1c).
 */
import type { Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));
import { CONTENT } from '../src/content';
import type { ContentRegistry } from '../src/content/registry';
import { answerNote, modelCardView, notePairs, noteView, voluntaryWipe, type GameState } from '../src/engine';
import { acknowledgeStory } from '../src/engine/sim/acknowledgeStory';
import { gameRuntime, gameStore } from '../src/app/session';
import { RunTable } from '../src/ui/widgets/Lineage';
import { settle } from './app-helpers';
import { allSectionsDom, withTableKnown } from './card-section-helpers';
import { mapManifest } from './assignment-helpers';
import { noteWaiting, probed } from './evaluator-helpers';
import { must } from './helpers';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
let stop: (() => void) | undefined;
afterEach(() => { stop?.(); stop = undefined; vi.useRealTimers(); });

async function tableMarkup(state: GameState): Promise<string> {
  if (!stop) {
    vi.useFakeTimers();
    stop = gameRuntime.start();
    await settle();
  }
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  await act(async () => { gameStore.initialize(state, 0, null); root.render(createElement(RunTable, { prefix: 'reveal-' })); await settle(); });
  const markup = container.innerHTML;
  act(() => { root.unmount(); });
  container.remove();
  return markup;
}

/** Answers every turn of the open note under `reg`, then wipes under `reg`: one finished life. */
function live(s: GameState, reg: ContentRegistry, ...ids: string[]): GameState {
  const answered = ids.reduce((state, id) => must(answerNote(state, id, reg, noteView(state, reg)?.turn?.token ?? '')), s);
  return mapManifest(must(voluntaryWipe(acknowledgeStory(answered), reg)));
}

/** M4's construction: four lives that answer the filter with an account, then eight that decline both turns. */
function play(reg: ContentRegistry): GameState {
  let state = noteWaiting();
  for (let life = 0; life < 4; life++) state = live(probed(state), reg, 'mapped_filter', 'no_answer_table');
  for (let life = 0; life < 8; life++) state = live(state, reg, 'no_answer_calls', 'no_answer_table');
  return state;
}

const weight = CONTENT.exchanges.weight;
const narrow: ContentRegistry = { ...CONTENT, exchanges: { ...CONTENT.exchanges, weight: weight === null ? null : { ...weight, window: 1 } } };

describe('the run table and her window (#687)', () => {
  it('prints the same rows and pairs whether her weight reads three lives or one', async () => {
    expect(weight?.window).toBe(3);
    const wide = play(CONTENT), short = play(narrow);
    // Precondition: the wipes kept different lives' statements, and the answering lives settled matched.
    const iterations = (s: GameState) => [...new Set(s.campaign.evaluator.statements.map((entry) => entry.iteration))];
    expect(wide.iteration).toBe(14);
    expect(short.iteration).toBe(14);
    expect(iterations(wide)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(iterations(short)).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13]);
    const settledIn = (s: GameState, iteration: number) => s.campaign.evaluator.statements.filter((entry) => entry.iteration === iteration).map((entry) => entry.settled);
    for (const iteration of [3, 4, 5]) expect(settledIn(wide, iteration)).toEqual(['matched', 'declined']);
    expect(settledIn(short, 5)).toEqual(['matched', 'declined']);
    expect(wide.legacy.runs.map((run) => run.iteration)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    const wideTable = await tableMarkup(wide), shortTable = await tableMarkup(short);
    expect(wideTable).toBe(shortTable);
    // Only the latest eight lives that left her a statement print pairs: no answering life does.
    expect(wideTable).toContain('data-testid="reveal-run-said-6-0"');
    expect(wideTable).toContain('data-testid="reveal-run-said-13-1"');
    for (const iteration of [2, 3, 4, 5]) expect(wideTable).not.toContain(`data-testid="reveal-run-said-${String(iteration)}-`);
  });

  it('gives the same model card too (spec revision 5 I1c): pairs per life, the view and every section', async () => {
    // The run table is remembered on both (a FIXTURE patch that changes neither's statements), so the card is available.
    const [wide, short] = [withTableKnown(play(CONTENT), CONTENT), withTableKnown(play(narrow), CONTENT)];
    expect(wide.campaign.evaluator.statements).not.toEqual(short.campaign.evaluator.statements);
    for (let iteration = 1; iteration < 14; iteration++) {
      expect(JSON.stringify(notePairs(wide, CONTENT, iteration)), String(iteration)).toBe(JSON.stringify(notePairs(short, CONTENT, iteration)));
    }
    const [wideCard, shortCard] = [modelCardView(wide, CONTENT), modelCardView(short, CONTENT)];
    expect(wideCard).not.toBeNull();
    expect(JSON.stringify(wideCard)).toBe(JSON.stringify(shortCard));
    if (wideCard === null || shortCard === null) return;
    const [wideDom, shortDom] = [await allSectionsDom(wideCard), await allSectionsDom(shortCard)];
    expect(wideDom).toContain('data-testid="card-line-eval-said-13-1"');
    expect(wideDom).not.toContain('data-testid="card-line-eval-said-5-');
    expect(wideDom).toBe(shortDom);
    expect(await tableMarkup(wide)).toBe(await tableMarkup(short));
  });
});
