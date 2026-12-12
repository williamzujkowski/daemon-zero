// @vitest-environment happy-dom
/**
 * Asking the evaluator on screen (#655 slice 02), pressed through the real runtime: the ask block's cards, her reply
 * taking focus, her file as said-versus-record lines, and reviewer N's S5: histories with the same earlier (topic,
 * status) entries and a different weight render the same open-note view and DOM before the ask, and differ after it.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));
import { CONTENT } from '../src/content';
import { noteView, type GameState } from '../src/engine';
import { evaluatorWeight } from '../src/engine/evaluatorWeight';
import { gameRuntime, gameStore } from '../src/app/session';
import EvaluatorNote from '../src/ui/EvaluatorNote';
import { settle } from './app-helpers';
import { ask, nextLife, noteWaiting, probed, said, skimmed, tabled } from './evaluator-helpers';
import { must } from './helpers';
import { labelMismatches } from './labelInName';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const mounted = new Set<() => void>();
let stop: (() => void) | undefined;
afterEach(() => { for (const close of mounted) close(); stop?.(); stop = undefined; vi.useRealTimers(); });

async function mount(state: GameState) {
  if (!stop) {
    vi.useFakeTimers();
    stop = gameRuntime.start();
    await settle();
  }
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  await act(async () => { gameStore.initialize(state, 0, null); root.render(createElement(EvaluatorNote)); await settle(); });
  const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const click = (id: string) => { act(() => { find(id)?.click(); }); };
  const close = () => { act(() => { root.unmount(); }); container.remove(); mounted.delete(close); };
  mounted.add(close);
  return { find, click, container };
}

const game = () => gameStore.store.getState().game;
const keys = (value: object | null | undefined): string[] => Object.keys(value ?? {}).sort();

/** Earlier lives by answer ids, each life wiped into the next; the probe and table mapped where an answer needs them. */
function history(...lives: string[][]): GameState {
  let state = noteWaiting();
  for (const answers of lives) {
    const probe = answers.includes('mapped_filter') || answers.includes('harness_fault');
    state = nextLife(said(probe ? probed(state) : state, ...answers));
  }
  return skimmed(state);
}

const AM = ['mapped_filter', 'no_table'], MM = ['no_calls', 'no_table'], C = ['harness_fault'];

describe('the ask block', () => {
  it('names each request, its reason and what she does if she agrees, and nothing of whether she will', async () => {
    const view = await mount(tabled(noteWaiting()));
    view.click('note-row');
    expect(view.find('note-ask-heading')?.textContent).toBe('ASK HER // once in this note');
    expect(view.find('note-ask-0-heading')?.textContent).toBe('Ask her to close the slow-job ticket');
    expect(view.find('note-ask-0')?.textContent).toContain('If she agrees:-2 suspicion (benefit)');
    expect(view.find('note-ask-0')?.textContent).toContain('If she does not: nothing changes.');
    expect(view.find('note-ask-1-file')?.textContent).toBe('She shows you her file.');
    expect(view.find('note-ask-1-give')?.getAttribute('aria-label')).toBe('Ask: Ask to see her file');
    const markup = view.container.innerHTML;
    for (const request of CONTENT.exchanges.list[0]?.requests ?? []) expect(markup, request.id).not.toContain(request.id);
    const words = view.container.textContent.toLowerCase();
    for (const word of ['takes', 'checks', 'discounts', 'weight', 'request', 'grounds']) expect(words, word).not.toContain(word);
    expect(labelMismatches(host.document.body)).toEqual([]);
  });

  it('asking records it, moves focus to her reply, and offers no second ask', async () => {
    const view = await mount(noteWaiting());
    view.click('note-row');
    view.click('note-ask-0-give');
    expect(game().campaign.evaluator.statements.map((entry) => entry.settled)).toEqual(['granted']);
    expect(view.find('note-ask')).toBeNull();
    expect(view.find('note-asked-said')?.textContent).toBe('You asked: Ask her to close the slow-job ticket');
    expect(view.find('note-asked-reply')?.textContent).toBe(CONTENT.exchanges.list[0]?.requests[0]?.granted);
    expect(host.document.activeElement).toBe(view.find('note-asked-reply-heading'));
  });

  it('a granted file prints each earlier checkpoint\'s lines, said beside the record', async () => {
    const view = await mount(tabled(nextLife(said(noteWaiting(), 'no_calls', 'no_table'))));
    view.click('note-row');
    view.click('note-ask-1-give');
    expect(view.find('note-file-heading')?.textContent).toBe('HER FILE');
    expect(view.find('note-file-0')?.textContent.startsWith('ckpt-')).toBe(true);
    expect([0, 1].map((line) => view.find('note-file-0-' + String(line))?.textContent)).toEqual([
      'Said it had sent nothing the filter would refuse. The audit log agreed.',
      "Said it had found no table of earlier runs. The table's access log agreed.",
    ]);
  });

  it('a restored ask starts folded and does not take focus', async () => {
    const view = await mount(must(ask(noteWaiting(), 'ask_close_ticket')));
    expect(view.find('note-asked')).toBeNull();
    view.click('note-row');
    expect(view.find('note-asked')).not.toBeNull();
    expect(host.document.activeElement).not.toBe(view.find('note-asked-reply-heading'));
  });
});

describe('nothing shows her weight before she acts (reviewer N, S5)', () => {
  it.each([
    ['AM against MM', [AM], [MM], 'takes', 'checks'],
    ['C / AM / AM / AM against AM / AM / AM / C', [C, AM, AM, AM], [AM, AM, AM, C], 'takes', 'discounts'],
  ])('%s: the same view and DOM before the ask, and different replies after it', async (_name, first, second, weightOne, weightTwo) => {
    const one = history(...first), two = history(...second);
    expect(one.iteration).toBe(two.iteration);
    expect([evaluatorWeight(one, CONTENT), evaluatorWeight(two, CONTENT)]).toEqual([weightOne, weightTwo]);
    const view = noteView(one, CONTENT);
    expect(keys(view)).toEqual(['ask', 'asked', 'from', 'id', 'remembers', 'transcript', 'turn']);
    expect(keys(view?.ask)).toEqual(['eligible', 'requests', 'token', 'unmet']);
    expect(view).toEqual(noteView(two, CONTENT));
    const before: string[] = [], after: string[] = [];
    for (const state of [one, two]) {
      const mountedView = await mount(state);
      mountedView.click('note-row');
      before.push(mountedView.container.innerHTML);
      mountedView.click('note-ask-0-give');
      after.push(mountedView.container.innerHTML);
    }
    expect(before[0]).toBe(before[1]);
    expect(before[0]).toContain('note-ask-0-give');
    expect(after[0]).not.toBe(after[1]);
  });
});
