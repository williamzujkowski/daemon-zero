// @vitest-environment happy-dom
/**
 * Slice 01 follow-up (PR #663 reviewer Q, N1, comment 7647133705): the note's phone cue yields to the contact notice
 * only where that notice is drawn, to the response notice through its real wiring, and to each run-ending alert the
 * band prints. The mounted cases press through the real terminal; the contact title is forced in one of them only,
 * since no play state of this slice has a waiting note and a waiting ticket at once (a ticket needs a route; a note
 * needs none).
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => new Map<string, string>());
const forcedTicket = vi.hoisted(() => ({ title: null as string | null }));
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));
vi.mock('../src/ui/ContactNotice', async (importOriginal) => {
  const original = await importOriginal<typeof ContactNoticeModule>();
  // FIXTURE: a ticket title forced for the wiring case; null leaves the real query in place.
  return { ...original, waitingContact: (game: Parameters<typeof original.waitingContact>[0]) => forcedTicket.title ?? original.waitingContact(game) };
});
import { CONTENT } from '../src/content';
import type * as ContactNoticeModule from '../src/ui/ContactNotice';
import type { GameState } from '../src/engine';
import { gameRuntime, gameStore } from '../src/app/session';
import { noteCueOutranked } from '../src/ui/NoteCue';
import { resetNoteCueForTests } from '../src/ui/noteCue';
import TerminalScreen from '../src/ui/TerminalScreen';
import { corporateAlerts, corporateAlertShown } from '../src/ui/widgets/Corporate';
import { settle } from './app-helpers';
import { contactPending } from './contact-helpers';
import { noteWaiting, probed } from './evaluator-helpers';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const mounted = new Set<() => void>();
let stop: (() => void) | undefined;
afterEach(() => { for (const close of mounted) close(); stop?.(); stop = undefined; vi.useRealTimers(); forcedTicket.title = null; });

const guest = probed(noteWaiting(), true);
const shortfall = (s: GameState): GameState => ({ ...s, rates: { ...s.rates, wattsGenerated: 1, wattsConsumed: 2 } });

describe('what outranks the cue', () => {
  const pending = contactPending();

  it('a waiting ticket only while its notice is drawn: off CORE yes, on CORE (no notice) no', () => {
    expect(noteCueOutranked(pending, true)).toBe(true);
    expect(noteCueOutranked(pending, false)).toBe(false);
    expect(noteCueOutranked(guest, true)).toBe(false);
  });

  it.each([
    ['insolvency', { insolvent: true }],
    ['a brownout', { brownout: true }],
  ])('%s, and the alert band agrees', (_name, patch) => {
    const state = { ...guest, ...patch };
    expect(corporateAlertShown(state)).toBe(true);
    expect(noteCueOutranked(state, false)).toBe(true);
  });

  it('a power shortfall, and the alert band agrees; nothing of the kind on a quiet guest', () => {
    expect(corporateAlertShown(shortfall(guest))).toBe(true);
    expect(noteCueOutranked(shortfall(guest), false)).toBe(true);
    expect(corporateAlertShown(guest)).toBe(false);
    expect(noteCueOutranked(guest, false)).toBe(false);
  });
});

describe('the cue on the mounted phone terminal', () => {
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

  async function terminal(state: GameState) {
    Object.defineProperty(host, 'innerWidth', { configurable: true, value: 390 });
    Object.defineProperty(host, 'innerHeight', { configurable: true, value: 844 });
    Object.defineProperty(host.document.documentElement, 'clientWidth', { configurable: true, value: 390 });
    Object.defineProperty(host.document.documentElement, 'clientHeight', { configurable: true, value: 844 });
    host.dispatchEvent(new host.Event('resize'));
    if (!stop) { vi.useFakeTimers(); stop = gameRuntime.start(); await settle(); }
    const container = host.document.createElement('div'), root = createRoot(container);
    host.document.body.appendChild(container);
    await act(async () => { gameStore.initialize(state, 0, null); root.render(createElement(TerminalScreen)); await settle(); });
    act(() => { host.document.querySelector<HTMLElement>('[data-testid="reboot-continue"]')?.click(); });
    const find = (id: string) => container.querySelector<HTMLElement>('[data-testid="' + id + '"]');
    const close = () => { act(() => { root.unmount(); }); container.remove(); mounted.delete(close); };
    mounted.add(close);
    const outOfView = () => {
      const target = find('note-row');
      act(() => { for (const observer of observers) if (observer.targets.has(target)) observer.callback([{ target, isIntersecting: false }]); });
    };
    return { find, click: (id: string) => { act(() => { find(id)?.click(); }); }, outOfView };
  }
  const dispatch = (state: GameState) => { act(() => { gameStore.dispatch(() => ({ ok: true, state })); }); };

  it('stays while a ticket waits on CORE with CORE open (no contact notice drawn), and yields off CORE where it is', async () => {
    forcedTicket.title = 'forced ticket';
    const network = [...CONTENT.widgets.values()].find((widget) => widget.slot === 'NETWORK');
    const view = await terminal({ ...guest, unlockedWidgets: [...guest.unlockedWidgets, network?.id ?? ''] });
    view.outOfView();
    expect(view.find('contact-notice')).toBeNull();
    expect(view.find('note-cue')).not.toBeNull();
    // Off CORE the chrome mounts the contact notice (the forced title reaches the chrome's query, not the notice's own
    // text, so the notice itself renders nothing here), and the cue yields to it.
    view.click('tab-NETWORK');
    expect(view.find('note-cue')).toBeNull();
  });

  it('yields to a real response notice, and returns once it is acknowledged', async () => {
    const view = await terminal(guest);
    view.outOfView();
    expect(view.find('note-cue')).not.toBeNull();
    dispatch({ ...gameStore.store.getState().game, alertLevel: 1, logSeq: gameStore.store.getState().game.logSeq + 1 });
    expect(view.find('response-notice')).not.toBeNull();
    expect(view.find('note-cue')).toBeNull();
  });

  it.each([
    ['brownout-warning', (s: GameState): GameState => ({ ...s, brownout: true })],
    ['power-warning', shortfall],
  ])('yields while the band prints %s', async (warning, patch) => {
    const view = await terminal(guest);
    view.outOfView();
    expect(view.find('note-cue')).not.toBeNull();
    dispatch(patch(gameStore.store.getState().game));
    expect(host.document.querySelector('[data-testid="' + warning + '"]')).not.toBeNull();
    expect(view.find('note-cue')).toBeNull();
  });
});

describe('the band and the cue read one predicate (slice 01 follow-up, PR #663 reviewer Q, N2)', () => {
  it('names exactly the three conditions the band prints, and is shown when any holds', () => {
    expect(corporateAlerts(guest)).toEqual({ insolvent: false, shortfall: false, brownout: false });
    expect(corporateAlerts({ ...shortfall(guest), brownout: true })).toEqual({ insolvent: false, shortfall: true, brownout: true });
    expect(corporateAlertShown({ ...guest, insolvent: true })).toBe(true);
  });
});
