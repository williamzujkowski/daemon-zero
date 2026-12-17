/**
 * Supplies in-memory I/O and a controllable lifecycle for app integration tests.
 * Real store, save codec and runtime logic are exercised without platform services.
 */
import { vi } from 'vitest';
import { systemClock } from '../src/app/clock';
import { GameRuntime } from '../src/app/runtime';
import { createPersistence, type LoadedSave, type NewerSave } from '../src/app/storage';
import { createGameStore } from '../src/app/store';

/**
 * The two playhead reads a fake music player needs. The position moves on every read, so a
 * fade-in that waits for the audio to flow takes its first step on its first tick, as it did
 * before it waited; the length is unknown, so the loop-seam dip never engages.
 */
export function movingPlayhead() {
  let at = 0;
  return { position: () => (at += 0.025), duration: () => 0 };
}

export function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, text: string) => { values.set(key, text); }),
  };
}

/**
 * A Promise-returning adapter modelled on AsyncStorage: reads resolve on a later microtask and each write
 * lands only after a timer turn, so a test can see a write that was started but has not landed.
 */
export function asyncStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: vi.fn((key: string) => Promise.resolve().then(() => values.get(key) ?? null)),
    setItem: vi.fn((key: string, text: string) => new Promise<void>((done) => {
      setTimeout(() => { values.set(key, text); done(); }, 0);
    })),
  };
}

export type TestStorage = ReturnType<typeof memoryStorage> | ReturnType<typeof asyncStorage>;

/** A stand-in for the web `storage` event binding (#745): `fire()` is another document changing the save slot. */
export function fakeSaveChanges() {
  const listeners = new Set<() => void>();
  const unsubscribe = vi.fn();
  const subscribe = vi.fn((listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); unsubscribe(); };
  });
  return { subscribe, unsubscribe, listeners, fire() { for (const listener of [...listeners]) listener(); } };
}

export function runtimeHarness<S extends TestStorage = ReturnType<typeof memoryStorage>>(active = true, storage: S = memoryStorage() as S,
  saveChanges?: (listener: () => void) => () => void) {
  let foreground = active;
  let changed: (next: boolean) => void = () => undefined;
  const unsubscribe = vi.fn();
  const lifecycle = {
    current: () => foreground,
    subscribe: vi.fn((listener: (next: boolean) => void) => { changed = listener; return unsubscribe; }),
  };
  const game = createGameStore();
  const persistence = createPersistence(storage);
  const runtime = new GameRuntime(game, persistence, lifecycle, systemClock, saveChanges);
  return {
    storage, game, persistence, runtime, lifecycle, unsubscribe,
    activity(next: boolean) { foreground = next; changed(next); },
  };
}

/** A load that must not be the #736 newer-save hold: narrows the result for specs about ordinary saves. */
export async function loadedSave(persistence: { load(): Promise<LoadedSave | NewerSave> }): Promise<LoadedSave> {
  const saved = await persistence.load();
  if ('kind' in saved) throw new Error('Expected an ordinary save, got one from a newer version');
  return saved;
}

export async function settle() {
  await vi.advanceTimersByTimeAsync(0);
}
