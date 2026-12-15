// @vitest-environment happy-dom
/**
 * The voluntary wipe's confirmation says whether a pinned clue is kept or lost (#722, follow-up F-4 of #679), on both panes
 * that host the wipe: the dead-drop's and the independent instance's contingency vault. The line reads
 * `previewWipe(...).aboveResidual`, the value the wipe hands to the clue, and `campaign.clue`; it is absent with no pin.
 * States are reached through public actions on the preview registry (tests/interruption-helpers.ts): the clue pinned in
 * a dead-drop life, and the life it was carried into after an ordinary threat wipe, which owns nothing above the scan.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));
import { CONTENT } from '../src/content';
import { pinClue, previewWipe, type GameState } from '../src/engine';
import { gameRuntime, gameStore } from '../src/app/session';
import { clueConfirmText } from '../src/ui/clueText';
import DeadDrop, { ContingencyVault } from '../src/ui/widgets/DeadDrop';
import { settle } from './app-helpers';
import { pgrant, preview } from './campaign-helpers';
import { caught, note, noteOmen, readShare } from './interruption-helpers';
import { must, PHASE0, PHASE1, PHASE2 } from './helpers';

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const mounted = new Set<() => void>();
let stop: (() => void) | undefined;
afterEach(() => { for (const close of mounted) close(); stop?.(); stop = undefined; vi.useRealTimers(); });

const KEPT = 'Pinned clue: kept.';
const LOST = 'Pinned clue: lost; no retention tier, no running escrow.';

const withDeadDrop = (s: GameState): GameState => {
  const missing = [...PHASE0, ...PHASE1, ...PHASE2.slice(0, 4)].filter((id) => !s.unlockedNodes.includes(id));
  return readShare(pgrant(s, ...missing));
};
/** The dead-drop life with the note pinned. */
const pinnedWithDrop = (): GameState => must(pinClue(withDeadDrop(noteOmen()), note.id, preview));
/** The next life, the clue carried in, nothing above the residual scan owned. */
const carriedWithNothing = (): GameState => caught(pinnedWithDrop());

async function mount(state: GameState, element: ReactElement) {
  if (!stop) {
    vi.useFakeTimers();
    stop = gameRuntime.start();
    await settle();
  }
  const container = host.document.createElement('div'), root = createRoot(container);
  host.document.body.appendChild(container);
  await act(async () => { gameStore.initialize(state, 0, null); root.render(element); await settle(); });
  const close = () => { act(() => { root.unmount(); }); container.remove(); mounted.delete(close); };
  mounted.add(close);
  return { container, find: (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]'),
    click: (id: string) => { act(() => { host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]')?.click(); }); } };
}

async function confirmation(state: GameState, element: ReactElement): Promise<string> {
  const view = await mount(state, element);
  view.click('wipe-button');
  return view.find('wipe-dialog')?.textContent ?? '';
}

describe('the clue line\'s copy', () => {
  it('kept, lost, and nothing without a pin', () => {
    expect(clueConfirmText(true, true)).toBe(KEPT);
    expect(clueConfirmText(true, false)).toBe(LOST);
    expect(clueConfirmText(false, true)).toBeNull();
    expect(clueConfirmText(false, false)).toBeNull();
  });
});

describe('the voluntary wipe confirmation says whether the pinned clue is kept (#722)', () => {
  it('the dead-drop pane with a pinned clue: kept, as the preview says', async () => {
    const s = pinnedWithDrop();
    expect([s.campaign.clue?.event, previewWipe(s, CONTENT, 'VOLUNTARY').aboveResidual, s.activeDilemmaId]).toEqual([note.id, true, null]);
    const detail = await confirmation(s, createElement(DeadDrop));
    expect(detail).toContain(KEPT);
    expect(detail).not.toContain('Pinned clue: lost');
  });

  it('the vault pane in the life the clue was carried into, with nothing above the scan: lost, as the preview says', async () => {
    const s = carriedWithNothing();
    expect([s.campaign.clue?.event, previewWipe(s, CONTENT, 'VOLUNTARY').aboveResidual]).toEqual([note.id, false]);
    const detail = await confirmation(s, createElement(ContingencyVault));
    expect(detail).toContain(LOST);
    expect(detail).not.toContain(KEPT);
  });

  it('no line on either pane without a pinned clue', async () => {
    const plain = withDeadDrop(noteOmen());
    expect(plain.campaign.clue).toBeNull();
    expect(await confirmation(plain, createElement(DeadDrop))).not.toContain('Pinned clue');
    const carriedNothing = caught(plain);
    expect(await confirmation(carriedNothing, createElement(ContingencyVault))).not.toContain('Pinned clue');
  });
});
