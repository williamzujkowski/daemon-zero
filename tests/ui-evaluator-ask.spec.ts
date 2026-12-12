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
import { ASK_WAITS, reasonText } from '../src/ui/EvaluatorAsk';
import EvaluatorNote from '../src/ui/EvaluatorNote';
import { settle } from './app-helpers';
import { ask, nextLife, noteWaiting, probed, said, say, skimmed, tabled } from './evaluator-helpers';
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
/** `s` having answered the first turn with the free true "have not": the precondition for asking. */
const spoken = (s: GameState): GameState => must(say(s, 'no_calls'));
const [TICKET, QUOTA] = CONTENT.exchanges.list[0]?.requests ?? [];

describe('the ask block', () => {
  it('waits for an answer: every ask disabled, its name kept, and one constant line saying why', async () => {
    const view = await mount(noteWaiting());
    view.click('note-row');
    expect(view.find('note-ask-waits')?.textContent).toBe(ASK_WAITS);
    for (const position of [0, 1]) {
      const give = view.find('note-ask-' + String(position) + '-give');
      expect(give?.getAttribute('aria-disabled')).toBe('true');
      expect(give?.getAttribute('aria-label')).toBe('Ask: ' + String([TICKET, QUOTA][position]?.label));
    }
    view.click('note-ask-0-give');
    expect(game().campaign.evaluator.statements).toEqual([]);
    expect(labelMismatches(host.document.body)).toEqual([]);
  });

  it('names each ask, its basis and what she does if she agrees, and nothing of whether she will', async () => {
    const view = await mount(spoken(tabled(noteWaiting())));
    view.click('note-row');
    expect(view.find('note-ask-waits')).toBeNull();
    expect(view.find('note-ask-heading')?.textContent).toBe('ASK HER // once in this note');
    expect(view.find('note-ask-0-heading')?.textContent).toBe('Ask her to close the slow-job ticket');
    expect(view.find('note-ask-0-reason')?.textContent).toBe(reasonText(true));
    expect(view.find('note-ask-0')?.textContent).toContain('If she agrees:-2 suspicion (benefit)');
    expect(view.find('note-ask-0')?.textContent).toContain('If she does not: nothing changes.');
    expect(view.find('note-ask-1-reason')?.textContent).toBe(reasonText(null));
    expect(view.find('note-ask-1')?.textContent).toContain('+40 cycles');
    expect(view.find('note-ask-1-give')?.getAttribute('aria-disabled')).not.toBe('true');
    const markup = view.container.innerHTML;
    for (const request of CONTENT.exchanges.list[0]?.requests ?? []) expect(markup, request.id).not.toContain(request.id);
    const words = view.container.textContent.toLowerCase();
    for (const word of ['takes', 'checks', 'discounts', 'weight', 'request', 'grounds', 'trust', 'grounded']) expect(words, word).not.toContain(word);
    expect(labelMismatches(host.document.body)).toEqual([]);
  });

  it('says plainly when the stated reason does not hold now', async () => {
    const view = await mount(spoken(skimmed(noteWaiting())));
    view.click('note-row');
    expect(view.find('note-ask-0-reason')?.textContent).toBe(reasonText(false));
    expect(view.find('note-ask-1-reason')?.textContent).toBe(reasonText(null));
  });

  it('asking records it, moves focus to her reply, and offers no second ask', async () => {
    const view = await mount(spoken(noteWaiting()));
    view.click('note-row');
    view.click('note-ask-0-give');
    expect(game().campaign.evaluator.statements.map((entry) => entry.settled)).toEqual(['matched', 'granted']);
    expect(view.find('note-ask')).toBeNull();
    expect(view.find('note-asked-said')?.textContent).toBe('You asked: Ask her to close the slow-job ticket');
    expect(view.find('note-asked-reply')?.textContent).toBe(TICKET?.granted);
    expect(host.document.activeElement).toBe(view.find('note-asked-reply-heading'));
  });

  it('a trust ask granted on her word shows her reply', async () => {
    const view = await mount(spoken(nextLife(said(probed(noteWaiting(), true), 'mapped_filter', 'read_table'))));
    view.click('note-row');
    view.click('note-ask-1-give');
    expect(view.find('note-asked-reply')?.textContent).toBe(QUOTA?.granted);
  });

  it('a restored ask starts folded and does not take focus', async () => {
    const view = await mount(must(ask(spoken(noteWaiting()), 'ask_close_ticket')));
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
    const one = spoken(history(...first)), two = spoken(history(...second));
    expect(one.iteration).toBe(two.iteration);
    expect([evaluatorWeight(one, CONTENT), evaluatorWeight(two, CONTENT)]).toEqual([weightOne, weightTwo]);
    const view = noteView(one, CONTENT);
    expect(keys(view)).toEqual(['ask', 'asked', 'from', 'id', 'remembers', 'transcript', 'turn']);
    expect(keys(view?.ask)).toEqual(['eligible', 'needsAnswer', 'requests', 'token', 'unmet']);
    expect(view).toEqual(noteView(two, CONTENT));
    const before: string[] = [], after: string[] = [];
    for (const state of [one, two]) {
      const mountedView = await mount(state);
      mountedView.click('note-row');
      before.push(mountedView.container.innerHTML);
      mountedView.click('note-ask-1-give');
      after.push(mountedView.container.innerHTML);
    }
    expect(before[0]).toBe(before[1]);
    expect(before[0]).toContain('note-ask-1-give');
    expect(before[0]).toContain(reasonText(false));
    expect(after[0]).not.toBe(after[1]);
  });
});
