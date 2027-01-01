/**
 * What the model card needs that no game state holds (spec revision 3 §4; revision 5 A2): a request to open the card from a
 * CORE control, naming which one, which the utility menu acts on; each opener's way to take focus back when the card
 * closes; and the latch that drops the row's "where it went" line once the card has been opened in this load and
 * iteration. A tiny external store, as `noteCue.ts` is; nothing here is saved.
 */
import { useCallback, useEffect, useRef, useSyncExternalStore, type ComponentRef } from 'react';
import { selectReady, useGameValue } from '../../app/selectors';
import { CONTENT } from '../../content';
import { modelCardAvailable, modelCardView, type ModelCardView } from '../../engine';
import { loadKey } from '../arrival';
import type { Pressable } from '../PhaseTheme';
import { useGame } from '../state';

/** The CORE controls that open the card (revision 5 A2): the row after UNITS and the run table's control. */
export type CardOpener = 'core' | 'run-table';

let latched: string | null = null;
const latchListeners = new Set<() => void>();
const requestListeners = new Set<(opener: CardOpener) => void>();
const openerFocus = new Map<CardOpener, () => boolean>();

function subscribeLatch(listener: () => void): () => void {
  latchListeners.add(listener);
  return () => { latchListeners.delete(listener); };
}

/** The card was opened under `key` (this load and iteration): the row's line stays away until the key changes. */
export function latchCard(key: string): void {
  if (latched === key) return;
  latched = key;
  for (const listener of latchListeners) listener();
}

/**
 * Tests only: back to the state a reload starts from. The app never calls this; a reload starts
 * from the module's initial state. A spec needs it so cases do not share a latched card (#840).
 */
export function resetCardLatchForTests(): void {
  latched = null;
  for (const listener of latchListeners) listener();
}

/** The utility menu listens here; an opener asks. A plain event, so a request never leaves state behind. */
export function subscribeCardRequest(listener: (opener: CardOpener) => void): () => void {
  requestListeners.add(listener);
  return () => { requestListeners.delete(listener); };
}

export function requestCard(opener: CardOpener): void {
  for (const listener of requestListeners) listener(opener);
}

/** Focuses the opener if its control is on screen. False when it is not, so the menu can fall back to MENU itself. */
export function focusOpener(opener: CardOpener): boolean {
  return openerFocus.get(opener)?.() ?? false;
}

/**
 * A ref for an opener's control: while mounted it is where focus returns when a card it opened closes (WCAG 2.4.3).
 * Unmounting removes it only if it is still the registered one.
 */
export function useOpenerFocus(opener: CardOpener): (node: ComponentRef<typeof Pressable> | null) => void {
  const node = useRef<ComponentRef<typeof Pressable> | null>(null);
  useEffect(() => {
    // A component that registers but renders no control (the card locked) leaves no node: that is "not mounted" too.
    const focus = (): boolean => { if (node.current === null) return false; node.current.focus(); return true; };
    openerFocus.set(opener, focus);
    return () => { if (openerFocus.get(opener) === focus) openerFocus.delete(opener); };
  }, [opener]);
  return useCallback((value: ComponentRef<typeof Pressable> | null) => { node.current = value; }, []);
}

/** This load and iteration's key, as the evaluator's cue keys its latch. */
export function useCardKey(): string {
  const revision = useGameValue((state) => state.restoreRevision);
  const iteration = useGame((game) => game.iteration);
  return loadKey(revision, iteration);
}

/** Whether the card has been opened in this load and iteration. */
export function useCardLatched(): boolean {
  const key = useCardKey();
  return useSyncExternalStore(subscribeLatch, () => latched === key, () => latched === key);
}

export function useCardAvailable(): boolean {
  const ready = useGameValue(selectReady);
  return useGame((game) => modelCardAvailable(game, CONTENT)) && ready;
}

/** Whether the save holds anything the BECOMING fold would show: the fold's own condition, read through the card's view. */
export function useBecomingOnRecord(): boolean {
  return useGame((game) => modelCardView(game, CONTENT)?.dispositions.hasEvidence ?? false);
}

/** A string selector: the view is rebuilt on every read, so it is compared as text. */
export function useModelCard(): ModelCardView | null {
  return JSON.parse(useGame((game) => JSON.stringify(modelCardView(game, CONTENT)))) as ModelCardView | null;
}
