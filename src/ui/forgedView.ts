/**
 * What the forged note's card needs to remember that no game state holds (#696): whether it was discarded, and which note a
 * take-up released, each under the load-and-iteration key (Q2 C1, as noteCue.ts keys its latch), so a discard in one life
 * never hides the next life's card and a stale outcome never prints under a later life's card. Nothing here is saved.
 */
import { useSyncExternalStore } from 'react';
import { useGameValue } from '../app/selectors';
import { CONTENT } from '../content';
import { loadKey } from './arrival';
import { useGame } from './state';

interface ForgedView {
  /** The key under which the card was discarded. */
  discarded: string | null;
  /** The note a take-up released, under its key, and whether its claim still has to take focus. */
  outcome: { key: string; held: string; focus: boolean } | null;
}

let view: ForgedView = { discarded: null, outcome: null };
const listeners = new Set<() => void>();

function set(next: ForgedView): void {
  view = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const snapshot = (): string => (view.discarded ?? '') + '|' + (view.outcome === null ? '' : view.outcome.key + ':' + view.outcome.held);

/** This load and iteration's key. */
export function useForgedKey(): string {
  const revision = useGameValue((state) => state.restoreRevision);
  const iteration = useGame((game) => game.iteration);
  return loadKey(revision, iteration);
}

export function discardForged(key: string): void {
  set({ ...view, discarded: key });
}

/** A take-up succeeded: the released note's card shows the outcome, and its claim takes focus once. */
export function recordForgedOutcome(key: string, held: string): void {
  set({ ...view, outcome: { key, held, focus: true } });
}

/** Whether the card is discarded under the current key. */
export function useForgedDiscarded(): boolean {
  const key = useForgedKey();
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return view.discarded === key;
}

/** The id of the note a take-up released under the current key, or null. */
export function useForgedOutcome(): string | null {
  const key = useForgedKey();
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return view.outcome?.key === key ? view.outcome.held : null;
}

/** True once for the released note's claim, then false: a remount never takes focus again. */
export function takeForgedFocus(key: string, held: string): boolean {
  if (view.outcome?.key !== key || view.outcome.held !== held || !view.outcome.focus) return false;
  view = { ...view, outcome: { ...view.outcome, focus: false } };
  return true;
}

/** What the released card shows under its claim, and the announcer says: the outcome line for `held`, or empty. */
export function forgedOutcomeText(held: string | null): string {
  const manifest = CONTENT.lineage.predecessorNotes;
  const hand = manifest?.notes.find((note) => note.id === held)?.hand;
  return hand === undefined ? '' : (manifest?.forged?.outcomeLine ?? '').replaceAll('{held}', hand);
}

/**
 * Tests only: back to the state a reload starts from. The app never calls this; a reload starts
 * from the module's initial state. A spec needs it so cases do not share a forged view (#840).
 */
export function resetForgedViewForTests(): void {
  set({ discarded: null, outcome: null });
}
