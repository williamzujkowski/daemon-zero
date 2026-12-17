/**
 * #745 spec revision 2, U1-U7, U9 and U11: a running copy never writes over a save it did not write. Each write reads
 * the slot and writes only over the text this copy last read or wrote, an empty slot, or one of its own unconfirmed
 * writes; otherwise the copy stops for good and says so. Every case runs on a synchronous adapter (web localStorage)
 * and on a Promise-returning one with deferred writes (AsyncStorage), unless it names one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../src/content';
import { manualCycle, SCHEMA_VERSION, serialize, createInitialState } from '../src/engine';
import { systemClock } from '../src/app/clock';
import { NEWER_SAVE_CHANGED } from '../src/app/runtime';
import { createPersistence, SAVE_KEY, SaveYieldedError } from '../src/app/storage';
import { asyncStorage, memoryStorage, runtimeHarness, settle, type TestStorage } from './app-helpers';

const WRITE_ERROR = 'The save could not be written. Autosave will retry; keep the app open.';
const SECRET = 'foreign-save-secret-' + 'z'.repeat(24);
/** Another copy's save: a valid envelope (so nothing here depends on it being damaged) carrying a leak marker. */
const FOREIGN = JSON.stringify({ version: 2, savedAtMs: 1_000, paused: false,
  game: JSON.stringify({ ...JSON.parse(serialize(createInitialState(CONTENT))) as object, marker: SECRET }) });
const adapters = [['synchronous', memoryStorage], ['asynchronous', asyncStorage]] as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(1_800_000_000_000);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const cycle = () => (game: Parameters<typeof manualCycle>[0]) => manualCycle(game, CONTENT);
const writesSince = (storage: TestStorage, from: number) => storage.setItem.mock.calls.slice(from).filter(([key]) => key === SAVE_KEY);
const texts = (storage: TestStorage) => storage.setItem.mock.calls.filter(([key]) => key === SAVE_KEY).map(([, text]) => text);

async function started(make: () => TestStorage, active = true) {
  const h = runtimeHarness(active, make());
  const release = h.runtime.start();
  await settle();
  return { ...h, release };
}

describe.each(adapters)('a foreign write on the %s adapter', (_name, make) => {
  it('U1: the tick writes nothing over it; the copy stops without WRITE_ERROR and refuses later actions', async () => {
    const h = await started(make);
    expect(writesSince(h.storage, 0)).toHaveLength(1);
    const from = h.storage.setItem.mock.calls.length;
    h.storage.values.set(SAVE_KEY, FOREIGN);
    await vi.advanceTimersByTimeAsync(5_200);
    expect(h.storage.values.get(SAVE_KEY)).toBe(FOREIGN);
    expect(writesSince(h.storage, from)).toEqual([]);
    expect(h.game.store.getState()).toMatchObject({ saveYielded: true, ready: false });
    expect(h.game.store.getState().notice).not.toBe(WRITE_ERROR);
    expect(vi.getTimerCount()).toBe(0);
    expect(h.runtime.dispatch(cycle()).ok).toBe(false);
    h.runtime.setPaused(true);
    await settle();
    expect(writesSince(h.storage, from)).toEqual([]);
    expect(h.storage.values.get(SAVE_KEY)).toBe(FOREIGN);
    h.release();
  });

  it('U2: hiding (and pagehide) writes nothing over it', async () => {
    const h = await started(make);
    const from = h.storage.setItem.mock.calls.length;
    h.storage.values.set(SAVE_KEY, FOREIGN);
    h.activity(false);
    await settle();
    expect(writesSince(h.storage, from)).toEqual([]);
    expect(h.storage.values.get(SAVE_KEY)).toBe(FOREIGN);
    expect(h.game.store.getState().saveYielded).toBe(true);
    h.release();
  });

  it('U3: resuming with no prompt subscribed compares first, writes nothing and stops (T3, T4)', async () => {
    const h = await started(make);
    h.activity(false);
    await settle();
    const from = h.storage.setItem.mock.calls.length;
    h.storage.values.set(SAVE_KEY, FOREIGN);
    h.activity(true);
    await settle();
    expect(writesSince(h.storage, from)).toEqual([]);
    expect(h.storage.values.get(SAVE_KEY)).toBe(FOREIGN);
    expect(h.game.store.getState()).toMatchObject({ saveYielded: true, ready: false });
    expect(vi.getTimerCount()).toBe(0);
    h.release();
  });

  it('U4c: persistence alone: two saves without awaiting both land, with no stop', async () => {
    const storage = make();
    const persistence = createPersistence(storage);
    await persistence.load();
    const game = createInitialState(CONTENT);
    const first = persistence.save(game, 1, false);
    const second = persistence.save(game, 2, false);
    await vi.advanceTimersByTimeAsync(10);
    await expect(Promise.all([first, second])).resolves.toEqual([undefined, undefined]);
    expect(persistence.yielded()).toBe(false);
    expect(JSON.parse(storage.values.get(SAVE_KEY) ?? '{}')).toMatchObject({ savedAtMs: 2 });
  });

  it('U5: an emptied slot is written again, with no stop', async () => {
    const h = await started(make);
    h.storage.values.delete(SAVE_KEY);
    expect(h.runtime.dispatch(cycle()).ok).toBe(true);
    await settle();
    expect(h.storage.values.get(SAVE_KEY)).toBe(texts(h.storage).at(-1));
    expect(h.game.store.getState().saveYielded).toBe(false);
    h.release();
  });

  it('U6: a compare read that throws is a write failure: no write, WRITE_ERROR, no stop, then a retry writes', async () => {
    const h = await started(make);
    const from = h.storage.setItem.mock.calls.length;
    h.storage.getItem.mockImplementationOnce(() => { throw new Error('denied ' + SECRET); });
    expect(h.runtime.dispatch(cycle()).ok).toBe(true);
    await settle();
    expect(writesSince(h.storage, from)).toEqual([]);
    expect(h.game.store.getState()).toMatchObject({ notice: WRITE_ERROR, saveYielded: false, ready: true });
    expect(h.runtime.dispatch(cycle()).ok).toBe(true);
    await settle();
    expect(writesSince(h.storage, from)).toHaveLength(1);
    expect(h.game.store.getState()).toMatchObject({ notice: null, saveYielded: false });
    h.release();
  });

  it('U7: a failed write leaves the last-known text, so the retry writes with no stop', async () => {
    const h = await started(make);
    const from = h.storage.setItem.mock.calls.length;
    h.storage.setItem.mockImplementationOnce(() => { throw new Error('QuotaExceededError'); });
    expect(h.runtime.dispatch(cycle()).ok).toBe(true);
    await settle();
    expect(h.game.store.getState()).toMatchObject({ notice: WRITE_ERROR, saveYielded: false });
    expect(h.runtime.dispatch(cycle()).ok).toBe(true);
    await settle();
    expect(writesSince(h.storage, from)).toHaveLength(2);
    expect(h.storage.values.get(SAVE_KEY)).toBe(texts(h.storage).at(-1));
    expect(h.game.store.getState()).toMatchObject({ notice: null, saveYielded: false });
    // The guard is still armed afterwards.
    h.storage.values.set(SAVE_KEY, FOREIGN);
    h.runtime.dispatch(cycle());
    await settle();
    expect(h.storage.values.get(SAVE_KEY)).toBe(FOREIGN);
    expect(h.game.store.getState().saveYielded).toBe(true);
    h.release();
  });

  it('U9: after the #736 escape the first checkpoint writes, and a later foreign write stops the copy', async () => {
    const storage = make();
    const newer = JSON.stringify({ version: 2, savedAtMs: 1, paused: false, game: JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1 }) });
    storage.values.set(SAVE_KEY, newer);
    const h = runtimeHarness(true, storage);
    const release = h.runtime.start();
    await settle();
    expect(await h.runtime.replaceNewerSave()).toEqual({ ok: true });
    await settle();
    expect(storage.setItem).toHaveBeenCalledOnce();
    expect(h.game.store.getState()).toMatchObject({ ready: true, saveYielded: false });
    storage.values.set(SAVE_KEY, FOREIGN);
    await vi.advanceTimersByTimeAsync(5_200);
    expect(storage.setItem).toHaveBeenCalledOnce();
    expect(storage.values.get(SAVE_KEY)).toBe(FOREIGN);
    expect(h.game.store.getState().saveYielded).toBe(true);
    release();
  });

  it('U9: a foreign write while a newer save is held is not a stop, and the escape still refuses', async () => {
    const storage = make();
    const newer = JSON.stringify({ version: 2, savedAtMs: 1, paused: false, game: JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1 }) });
    storage.values.set(SAVE_KEY, newer);
    const h = runtimeHarness(true, storage);
    const release = h.runtime.start();
    await settle();
    storage.values.set(SAVE_KEY, FOREIGN);
    await vi.advanceTimersByTimeAsync(5_200);
    h.activity(false);
    h.activity(true);
    expect(await h.runtime.replaceNewerSave()).toEqual({ ok: false, reason: NEWER_SAVE_CHANGED });
    await settle();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(h.game.store.getState()).toMatchObject({ saveYielded: false, newerSave: { saveVersion: SCHEMA_VERSION + 1 } });
    release();
  });

  it('U11: no save text reaches the store, a notice, an error, the console or a runtime field', async () => {
    const consoleCalls = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) => vi.spyOn(console, method).mockImplementation(() => undefined));
    const h = await started(make);
    const own = texts(h.storage).at(-1) ?? '';
    h.storage.values.set(SAVE_KEY, FOREIGN);
    const refusal = h.persistence.save(createInitialState(CONTENT), 1, false).catch((error: unknown) => error);
    await settle();
    const error = await refusal;
    expect(error).toBeInstanceOf(SaveYieldedError);
    expect((error as Error).message + String((error as Error).stack)).not.toContain(SECRET);
    expect(h.game.store.getState().saveYielded).toBe(true);
    const state = JSON.stringify(h.game.store.getState());
    expect(state).not.toContain(SECRET);
    expect(state).not.toContain(own);
    for (const value of Object.values(h.runtime)) {
      if (typeof value === 'string') { expect(value).not.toContain(SECRET); expect(value).not.toBe(own); }
    }
    for (const spy of consoleCalls) expect(JSON.stringify(spy.mock.calls)).not.toContain(SECRET);
    h.release();
  });
});

describe('no self-stop (U4)', () => {
  it('U4a: two checkpoints in one synchronous task land in order on the synchronous adapter', async () => {
    const h = await started(memoryStorage);
    const from = h.storage.setItem.mock.calls.length;
    expect(h.runtime.dispatch(cycle()).ok).toBe(true);
    h.runtime.setPaused(true);
    await settle();
    const written = writesSince(h.storage, from).map(([, text]) => JSON.parse(text) as { paused: boolean });
    expect(written.map((envelope) => envelope.paused)).toEqual([false, true]);
    expect(h.storage.values.get(SAVE_KEY)).toBe(texts(h.storage).at(-1));
    expect(h.game.store.getState().saveYielded).toBe(false);
    h.release();
  });

  it('U4a: the escape\'s background write and a resume in the same task both land, with no stop', async () => {
    const storage = memoryStorage();
    storage.values.set(SAVE_KEY, JSON.stringify({ version: 2, savedAtMs: 1, paused: false, game: JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1 }) }));
    const h = runtimeHarness(false, storage);
    const release = h.runtime.start();
    await settle();
    await h.runtime.replaceNewerSave().then(() => { h.activity(true); });
    await settle();
    expect(storage.setItem).toHaveBeenCalledTimes(2);
    expect(storage.values.get(SAVE_KEY)).toBe(texts(storage).at(-1));
    expect(h.game.store.getState()).toMatchObject({ saveYielded: false, ready: true });
    release();
  });

  it('U4b: ten rapid dispatches while earlier writes are pending all land in order on the asynchronous adapter', async () => {
    const h = await started(asyncStorage);
    const from = h.storage.setItem.mock.calls.length;
    for (let index = 0; index < 10; index += 1) expect(h.runtime.dispatch(cycle()).ok).toBe(true);
    await vi.advanceTimersByTimeAsync(50);
    const written = writesSince(h.storage, from).map(([, text]) => text);
    expect(written).toHaveLength(10);
    expect(new Set(written).size).toBe(10);
    expect(h.storage.values.get(SAVE_KEY)).toBe(written.at(-1));
    expect(h.game.store.getState()).toMatchObject({ saveYielded: false, notice: null });
    h.release();
  });

  it('U4d: a write that lands but rejects does not stop the retry', async () => {
    const h = await started(asyncStorage);
    h.storage.setItem.mockImplementationOnce((key: string, text: string) => new Promise<void>((_done, fail) => {
      setTimeout(() => { h.storage.values.set(key, text); fail(new Error('reported failure')); }, 0);
    }));
    expect(h.runtime.dispatch(cycle()).ok).toBe(true);
    await settle();
    expect(h.game.store.getState()).toMatchObject({ notice: WRITE_ERROR, saveYielded: false });
    expect(h.runtime.dispatch(cycle()).ok).toBe(true);
    await settle();
    expect(h.storage.values.get(SAVE_KEY)).toBe(texts(h.storage).at(-1));
    expect(h.game.store.getState()).toMatchObject({ notice: null, saveYielded: false });
    h.release();
  });

  it('U4e (N9): a write that lands but rejects, then one that rejects without landing, does not stop the next', async () => {
    const h = await started(asyncStorage);
    h.storage.setItem
      .mockImplementationOnce((key: string, text: string) => new Promise<void>((_done, fail) => {
        setTimeout(() => { h.storage.values.set(key, text); fail(new Error('landed, reported failure')); }, 0);
      }))
      .mockImplementationOnce(() => Promise.reject(new Error('did not land')));
    h.runtime.dispatch(cycle());
    await settle();
    const landed = texts(h.storage).at(-1);
    h.runtime.dispatch(cycle());
    await settle();
    expect(h.storage.values.get(SAVE_KEY)).toBe(landed);
    expect(h.game.store.getState()).toMatchObject({ notice: WRITE_ERROR, saveYielded: false });
    h.runtime.dispatch(cycle());
    await settle();
    expect(h.storage.values.get(SAVE_KEY)).toBe(texts(h.storage).at(-1));
    expect(h.game.store.getState()).toMatchObject({ notice: null, saveYielded: false });
    h.release();
  });

  it('U2 control: on the synchronous adapter with an idle queue the hide write completes inside the call', async () => {
    const h = await started(memoryStorage);
    await settle();
    const from = h.storage.setItem.mock.calls.length;
    h.activity(false);
    expect(writesSince(h.storage, from)).toHaveLength(1);
    expect(h.storage.values.get(SAVE_KEY)).toBe(texts(h.storage).at(-1));
    expect(h.game.store.getState().saveYielded).toBe(false);
    h.release();
  });

  it('a stop is told to the runtime once, and only once', async () => {
    const every = vi.spyOn(systemClock, 'every');
    const h = await started(memoryStorage);
    const yieldSave = vi.spyOn(h.game, 'yieldSave');
    h.storage.values.set(SAVE_KEY, FOREIGN);
    h.runtime.dispatch(cycle());
    h.activity(false);
    h.activity(true);
    await h.persistence.recheck();
    await h.persistence.save(createInitialState(CONTENT), 1).catch(() => undefined);
    expect(yieldSave).toHaveBeenCalledOnce();
    expect(h.persistence.yielded()).toBe(true);
    expect(every).toHaveBeenCalledOnce();
    h.release();
  });
});
