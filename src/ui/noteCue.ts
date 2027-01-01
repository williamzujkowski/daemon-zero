/**
 * What the phone cue for the evaluator's note needs to know that no game state holds (#655 option B, design approvers
 * K and N): where the note's row is, whether it has been in view or opened in this load and iteration (the latch), and
 * whether a notice that outranks the cue is up. A tiny external store, so the cue in the chrome and the row in the
 * pane agree without a context threaded through the terminal. Nothing here is saved: a reload starts it over.
 */
import type { ComponentRef } from 'react';
import { Platform, type View } from 'react-native';
import { focusHeading } from './focusHeading';

type RowNode = ComponentRef<typeof View>;
export type HigherNotice = 'response';

interface CueState {
  row: RowNode | null;
  /** Whether the row is in the viewport: null until something has measured it (and always null off the web). */
  inView: boolean | null;
  /** The load-and-iteration key in which the row was seen, opened or gone to. */
  latched: string | null;
  higher: ReadonlySet<HigherNotice>;
  /** A reveal asked for while the row was not mounted (another pane was open). */
  pending: boolean;
}

let state: CueState = { row: null, inView: null, latched: null, higher: new Set(), pending: false };
let revealer: ((row: RowNode) => void) | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<CueState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function subscribeNoteCue(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** A primitive snapshot for useSyncExternalStore: what the cue's visibility depends on. */
export function noteCueSnapshot(): string {
  return [state.row === null ? 'unmounted' : 'mounted', String(state.inView), state.latched ?? '', [...state.higher].join(',')].join('|');
}

/** Whether the cue may show under `key` (this load and iteration), as far as this store knows. */
export function noteCueOpen(key: string, measuresViewport: boolean): boolean {
  if (state.latched === key || state.higher.size > 0) return false;
  // With the row mounted and a viewport to measure, wait for the first measurement: the cue never flashes over a
  // row that is already in view. With no measurement available the row's place is unknown, so the cue stays.
  return state.row === null || !measuresViewport || state.inView === false;
}

/** Scrolls the row below the pinned chrome where the platform needs telling, then moves focus to it. No animation. */
function reveal(row: RowNode): void {
  revealer?.(row);
  focusHeading(row);
}

export function registerNoteRow(row: RowNode | null, key: string): void {
  if (row === state.row) return;
  const pending = row !== null && state.pending;
  set({ row, inView: null, pending: row === null ? state.pending : false, ...(pending ? { latched: key } : {}) });
  // Deferred past this commit: the phone scrolls a newly selected pane to its top in an effect of its own.
  if (pending) setTimeout(() => { if (state.row === row) reveal(row); }, 0);
}

export function reportNoteRowInView(inView: boolean, key: string): void {
  set(inView ? { inView, latched: key } : { inView });
}

export function latchNoteCue(key: string): void {
  if (state.latched !== key) set({ latched: key });
}

/** The cue was pressed: go to the row now, or as soon as it mounts. Returns false when the row is on another pane. */
export function goToNote(key: string): boolean {
  if (state.row === null) { set({ pending: true }); return false; }
  set({ latched: key });
  reveal(state.row);
  return true;
}

export function setHigherNotice(notice: HigherNotice, shown: boolean): void {
  if (state.higher.has(notice) === shown) return;
  const higher = new Set(state.higher);
  if (shown) higher.add(notice); else higher.delete(notice);
  set({ higher });
}

/** The phone's scroll offers a way to bring a node below its pinned chrome (native only; the web's focus does it). */
export function setNoteRevealer(next: ((row: RowNode) => void) | null): void {
  revealer = next;
}

/**
 * Tests only: back to the state a reload starts from. The app never calls this; a reload starts
 * from the module's initial state. A spec needs it so cases do not share a cue (#840).
 */
export function resetNoteCueForTests(): void {
  set({ row: null, inView: null, latched: null, higher: new Set(), pending: false });
}

interface ViewportObserver { observe: (node: unknown) => void; disconnect: () => void }
type ViewportObserverClass = new (report: (entries: readonly { isIntersecting: boolean }[]) => void, options: { threshold: number }) => ViewportObserver;

/**
 * The web's IntersectionObserver, or null where there is none. Only the web is wired: React Native has no such
 * observer, and nothing here assumes one, so off the web the row's place in the viewport is simply not known.
 */
export function viewportObserver(): ViewportObserverClass | null {
  if (Platform.OS !== 'web') return null;
  return (globalThis as { IntersectionObserver?: ViewportObserverClass }).IntersectionObserver ?? null;
}
