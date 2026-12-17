/**
 * Byte compare-and-set on the save slot (#745): a copy writes only over the text it last read or wrote, so a
 * running copy never writes over a save another copy made. Once the slot holds anything else, this copy stops for
 * the life of the page and says so once. The read, compare and write stay synchronous on a synchronous adapter.
 */
import { createJobQueue } from './saveQueue';

/** This copy stopped writing because the slot holds a save it did not write. Never carries save text. */
export class SaveYieldedError extends Error {
  constructor() {
    super('Another copy of the game saved after this one; this copy stopped writing.');
    this.name = 'SaveYieldedError';
  }
}

interface SlotStorage {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, text: string): void | Promise<void>;
}

function isThenable<T>(value: T | Promise<T>): value is Promise<T> {
  return typeof (value as { then?: unknown } | null)?.then === 'function';
}

/** Continues synchronously when the adapter answered synchronously (W3), so the web pagehide write commits at once. */
function after<T>(value: T | Promise<T>, next: (result: T) => void | Promise<void>): void | Promise<void> {
  return isThenable(value) ? value.then(next) : next(value);
}

/** How many unconfirmed asynchronous writes a copy remembers (#786 N1): one full save each, so memory stays bounded. */
export const ATTEMPT_LIMIT = 8;

/** Keeps `text` as the newest attempt and drops the oldest past ATTEMPT_LIMIT (a Set iterates in insertion order). */
function remember(attempted: Set<string>, text: string): void {
  attempted.delete(text);
  attempted.add(text);
  for (const oldest of attempted) {
    if (attempted.size <= ATTEMPT_LIMIT) break;
    attempted.delete(oldest);
  }
}

export function createSaveSlot(adapter: SlotStorage, key: string) {
  /** The exact slot text this copy last read or wrote; never logged, stored or put in an error. */
  let lastKnown: string | null = null;
  /**
   * The most recent writes since the last success that failed after reaching an asynchronous adapter (N9): such a
   * write may have landed although it reported failure. Capped at ATTEMPT_LIMIT (#786 N1). Dropping the oldest is
   * safe because a settled write has landed or not, so only the latest read and the latest attempt can be in the
   * slot, and `admits` makes an attempt it finds there `lastKnown`: what is dropped was never seen by a later read.
   * A synchronous throw is not kept: this assumes a synchronous adapter never lands a write and then throws, as
   * `localStorage.setItem` throws before it changes the value. Such an adapter would make the copy stop itself
   * (probe P9 in the #783 review 7798493019), so re-check this before adding one (for example a native sync API).
   */
  const attempted = new Set<string>();
  let loaded = false;
  let yielded = false;
  const listeners = new Set<() => void>();
  const run = createJobQueue();

  /** Writable: what this copy last knew, an empty slot, or one of its own unconfirmed writes. Otherwise stop. */
  function admits(current: string | null): boolean {
    if (current !== null && attempted.has(current)) { lastKnown = current; return true; }
    if (current === lastKnown || current === null) return true;
    if (!yielded) {
      yielded = true;
      for (const listener of [...listeners]) listener();
    }
    return false;
  }

  function writeJob(text: string): void | Promise<void> {
    if (yielded) throw new SaveYieldedError();
    // A read that throws is a write failure: no write, nothing attempted (W4), and never a stop.
    return after(adapter.getItem(key), (current) => {
      if (yielded || !admits(current)) throw new SaveYieldedError();
      const written = adapter.setItem(key, text);
      if (!isThenable(written)) { lastKnown = text; attempted.clear(); return; }
      return written.then(
        () => { lastKnown = text; attempted.clear(); },
        (error: unknown) => { remember(attempted, text); throw error instanceof Error ? error : new Error('Storage write failed.'); },
      );
    });
  }

  function compareJob(): void | Promise<void> {
    if (!loaded || yielded) return;
    let read: string | null | Promise<string | null>;
    try { read = adapter.getItem(key); } catch { return; }
    // A prompt that cannot read the slot is not evidence of a foreign write.
    const checked = after(read, (current) => { admits(current); });
    return isThenable(checked) ? checked.catch(() => undefined) : checked;
  }

  return {
    /** Records what load read (null for an empty slot) on every load path, then lets prompts act. */
    loaded(raw: string | null): void { lastKnown = raw; loaded = true; },
    write(text: string): Promise<void> { return run(() => writeJob(text)); },
    /** A compare-only job, ordered with this copy's own writes; does nothing before load or after a stop. */
    recheck: (): Promise<void> => run(compareJob),
    yielded: (): boolean => yielded,
    onYield: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
