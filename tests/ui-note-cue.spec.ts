// @vitest-environment happy-dom
/**
 * The phone cue for the evaluator's note (#655 option B; design approvers K, comment 7644302750 K1-K4, and N, comment
 * 7644360574 B1-B6), on the mounted terminal: one row with constant, true copy while a turn waits and the note's row is
 * outside the viewport, latched once seen, opened or gone to, lowest priority, no live region, absent on a first run.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));
import { CONTENT } from '../src/content';
import type { GameState } from '../src/engine';
import { gameRuntime, gameStore } from '../src/app/session';
import { resetNoteCueForTests, setHigherNotice } from '../src/ui/noteCue';
import TerminalScreen from '../src/ui/TerminalScreen';
import { settle } from './app-helpers';
import { freshCampaign, mapManifest } from './assignment-helpers';
import { nextLife, noteWaiting, probed, said } from './evaluator-helpers';
import { labelMismatches } from './labelInName';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const mounted = new Set<() => void>();
let stop: (() => void) | undefined;
afterEach(() => { for (const close of mounted) close(); stop?.(); stop = undefined; vi.useRealTimers(); });

function viewport(width: number, height: number): void {
  Object.defineProperty(host.document.documentElement, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(host.document.documentElement, 'clientHeight', { configurable: true, value: height });
  Object.defineProperty(host, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(host, 'innerHeight', { configurable: true, value: height });
  host.dispatchEvent(new host.Event('resize'));
}

async function mount(state: GameState, element: ReactElement, size: readonly [number, number] = [390, 844]) {
  viewport(size[0], size[1]);
  if (!stop) {
    vi.useFakeTimers();
    stop = gameRuntime.start();
    await settle();
  }
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  await act(async () => { gameStore.initialize(state, 0, null); root.render(element); await settle(); });
  const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
  const click = (id: string) => { act(() => { find(id)?.click(); }); };
  const close = () => { act(() => { root.unmount(); }); container.remove(); mounted.delete(close); };
  mounted.add(close);
  return { find, click, container };
}


const dispatch = (state: GameState) => { act(() => { gameStore.dispatch(() => ({ ok: true, state })); }); };
const waiting = noteWaiting();

/**
 * The phone cue (#655 option B; design approvers K, comment 7644302750 K1-K4, and N, comment 7644360574 B1-B6): one
 * row in the chrome while a turn waits and the note's row is outside the viewport, CORE active or not. Web viewport
 * detection is an IntersectionObserver, stubbed here so the test decides what is in view.
 */
describe('the phone cue for a note below the fold', () => {
  type Entry = { target: unknown; isIntersecting: boolean };
  let observers: { callback: (entries: Entry[]) => void; targets: Set<unknown> }[] = [];
  beforeEach(() => {
    observers = [];
    resetNoteCueForTests();
    vi.stubGlobal('IntersectionObserver', class {
      private readonly record: { callback: (entries: Entry[]) => void; targets: Set<unknown> };
      constructor(callback: (entries: Entry[]) => void) { this.record = { callback, targets: new Set() }; observers.push(this.record); }
      observe(target: unknown) { this.record.targets.add(target); }
      unobserve(target: unknown) { this.record.targets.delete(target); }
      disconnect() { this.record.targets.clear(); }
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  /** Reports the note row as in or out of the viewport to whoever observes it. */
  const rowInView = (view: Awaited<ReturnType<typeof mount>>, isIntersecting: boolean) => {
    const target = view.find('note-row');
    act(() => { for (const observer of observers) if (observer.targets.has(target)) observer.callback([{ target, isIntersecting }]); });
  };
  const guest = probed(waiting, true);
  /** The terminal past the restored-checkpoint dialog, which is modal and holds focus while it is up. */
  const terminal = async (state: GameState, size: readonly [number, number] = [390, 844]) => {
    const view = await mount(state, createElement(TerminalScreen), size);
    // The dialog renders in a portal outside the mounted container.
    act(() => { host.document.querySelector<HTMLElement>('[data-testid="reboot-continue"]')?.click(); });
    return view;
  };
  const CUE = 'A note waits on the manifest[ GO TO NOTE ]';

  it('shows one row with true, constant copy while the row is out of view on CORE, and no live region', async () => {
    const view = await terminal(guest);
    expect(view.find('note-cue')).toBeNull();
    rowInView(view, false);
    const cue = view.find('note-cue');
    expect(cue?.textContent).toBe(CUE);
    expect(cue?.getAttribute('role')).toBe('button');
    expect(cue?.getAttribute('aria-label')).toBe('A note waits on the manifest, go to note');
    expect(cue?.outerHTML).not.toContain('aria-live');
    expect(cue?.closest('[aria-live]')).toBeNull();
    expect(cue?.textContent).not.toMatch(/CORE/);
    expect(view.find('note-notice')).toBeNull();
    expect(labelMismatches(host.document.body)).toEqual([]);
  });

  it('a tap moves focus to the note row, without changing pane, and the cue is gone', async () => {
    const view = await terminal(guest);
    rowInView(view, false);
    view.click('note-cue');
    expect(host.document.activeElement).toBe(view.find('note-row'));
    expect(view.find('note-cue')).toBeNull();
    // Latched: the row leaving the viewport again does not bring it back.
    rowInView(view, false);
    expect(view.find('note-cue')).toBeNull();
  });

  it('is latched once the row has been in view, and once the note has been opened', async () => {
    const seen = await terminal(guest);
    rowInView(seen, false);
    expect(seen.find('note-cue')).not.toBeNull();
    rowInView(seen, true);
    expect(seen.find('note-cue')).toBeNull();
    rowInView(seen, false);
    expect(seen.find('note-cue')).toBeNull();
    resetNoteCueForTests();
    const opened = await terminal(guest);
    rowInView(opened, false);
    opened.click('note-row');
    opened.click('note-row');
    rowInView(opened, false);
    expect(opened.find('note-cue')).toBeNull();
  });

  it('a new load may show it again, and so does the next instance', async () => {
    const view = await terminal(guest);
    rowInView(view, true);
    rowInView(view, false);
    expect(view.find('note-cue')).toBeNull();
    // An import or a restore is a new load.
    await act(async () => { gameStore.initialize(guest, 0, null); await settle(); });
    rowInView(view, false);
    expect(view.find('note-cue')).not.toBeNull();
    rowInView(view, true);
    // A reboot is a new iteration: the latch is this instance's.
    dispatch(probed(nextLife(guest), true));
    rowInView(view, false);
    expect(view.find('note-cue')).not.toBeNull();
  });

  it('is absent on a first run, with no turn waiting, and on the desktop', async () => {
    const first = await terminal(probed(mapManifest(freshCampaign())));
    expect(first.find('note-row')).toBeNull();
    expect(first.find('note-cue')).toBeNull();
    const done = await terminal(said(guest, 'no_answer_calls', 'no_answer_table'));
    rowInView(done, false);
    expect(done.find('note-row')).not.toBeNull();
    expect(done.find('note-cue')).toBeNull();
    const desktop = await terminal(guest, [1440, 900]);
    rowInView(desktop, false);
    expect(desktop.find('note-cue')).toBeNull();
  });

  it.each([
    ['an omen', { pendingDilemma: { id: CONTENT.dilemmas[0]?.id ?? '', firesAtSimSec: guest.simTimeSec + 30 } }],
    ['a decision', { activeDilemmaId: CONTENT.dilemmas[0]?.id ?? '' }],
    ['a story notice', { storyNotices: { ...guest.storyNotices, phase: { from: 0, to: 1, context: 'GUEST' as const, provenance: null } } }],
    ['the alert band', { insolvent: true }],
  ])('yields to %s: lowest priority, nothing stacks', async (_name, patch) => {
    const view = await terminal(guest);
    rowInView(view, false);
    expect(view.find('note-cue')).not.toBeNull();
    dispatch({ ...guest, ...patch });
    rowInView(view, false);
    expect(view.find('note-cue')).toBeNull();
    dispatch(guest);
    rowInView(view, false);
    expect(view.find('note-cue')).not.toBeNull();
  });

  it('yields to the response notice while one is up', async () => {
    const view = await terminal(guest);
    rowInView(view, false);
    act(() => { setHigherNotice('response', true); });
    expect(view.find('note-cue')).toBeNull();
    act(() => { setHigherNotice('response', false); });
    expect(view.find('note-cue')).not.toBeNull();
  });

  it('reads the same for one earlier entry and for three (leak equality)', async () => {
    const history = (answering: number): GameState => {
      let state = waiting;
      for (let life = 0; life < 3; life++) state = nextLife(life < answering ? said(probed(state), 'mapped_filter', 'no_answer_table') : state);
      return probed(state, true);
    };
    const markup: string[] = [];
    for (const state of [history(1), history(3), guest]) {
      resetNoteCueForTests();
      const view = await terminal(state);
      rowInView(view, false);
      markup.push(view.find('note-cue')?.outerHTML ?? '');
    }
    expect(markup[0]).toContain('A note waits on the manifest');
    expect(markup[1]).toBe(markup[0]);
    expect(markup[2]).toBe(markup[0]);
  });

  it('off CORE (FIXTURE pane) the cue shows, the CORE tab is marked, and a tap opens CORE and focuses the row', async () => {
    // FIXTURE: a guest holds CORE widgets only, so no play state of this slice has a second pane. One NETWORK window is
    // added by hand; notes under terms (slice 04) reach this in play.
    const network = [...CONTENT.widgets.values()].find((widget) => widget.slot === 'NETWORK');
    const view = await terminal({ ...guest, unlockedWidgets: [...guest.unlockedWidgets, network?.id ?? ''] });
    view.click('tab-NETWORK');
    expect(view.find('note-row')).toBeNull();
    expect(view.find('note-cue')?.textContent).toBe(CUE);
    expect(view.find('tab-CORE')?.getAttribute('aria-label')).toBe('CORE pane, a note is waiting');
    view.click('note-cue');
    await act(async () => { await settle(); });
    expect(view.find('tab-CORE')?.getAttribute('aria-selected')).toBe('true');
    expect(host.document.activeElement).toBe(view.find('note-row'));
    expect(view.find('note-cue')).toBeNull();
  });

  it('desktop shows CORE beside the other panes, so it renders the row and no cue', async () => {
    const view = await terminal(guest, [1440, 900]);
    expect(view.find('note-row')).not.toBeNull();
    expect(view.find('note-cue')).toBeNull();
  });
});
