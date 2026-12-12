/**
 * What the model card needs that no game state holds (spec revision 3 §4): a request to open the card from CORE's row,
 * which the utility menu acts on, and the latch that drops the row's "where it went" line once the card has been opened
 * in this load and iteration. A tiny external store, as `noteCue.ts` is; nothing here is saved.
 */
import { useSyncExternalStore } from 'react';
import { selectReady, useGameValue } from '../../app/selectors';
import { CONTENT } from '../../content';
import { modelCardAvailable, modelCardView, type ModelCardView } from '../../engine';
import { loadKey } from '../arrival';
import { useGame } from '../state';

let latched: string | null = null;
const latchListeners = new Set<() => void>();
const requestListeners = new Set<() => void>();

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

/** For tests, and the state a reload starts from. */
export function resetCardLatch(): void {
  latched = null;
  for (const listener of latchListeners) listener();
}

/** The utility menu listens here; the row asks. A plain event, so a request never leaves state behind. */
export function subscribeCardRequest(listener: () => void): () => void {
  requestListeners.add(listener);
  return () => { requestListeners.delete(listener); };
}

export function requestCard(): void {
  for (const listener of requestListeners) listener();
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
