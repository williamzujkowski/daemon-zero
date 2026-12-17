/**
 * #745 spec revision 2, U8: the web `storage` event is only a prompt to re-read the slot. It does nothing before the
 * run has loaded, while a newer save is held, when saving is disabled, or once the copy has stopped; a late prompt
 * whose slot still holds this copy's text is not a stop; and the binding never reads the event's value.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../src/content';
import { manualCycle, SCHEMA_VERSION } from '../src/engine';
import { createWebSaveChanges } from '../src/app/platform';
import { createPersistence, SAVE_KEY } from '../src/app/storage';
import { asyncStorage, fakeSaveChanges, memoryStorage, runtimeHarness, settle, type TestStorage } from './app-helpers';

const FOREIGN = JSON.stringify({ version: 2, savedAtMs: 1, paused: false, game: 'another copy' });
const NEWER = JSON.stringify({ version: 2, savedAtMs: 1, paused: false, game: JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1 }) });
const adapters = [['synchronous', memoryStorage], ['asynchronous', asyncStorage]] as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(1_800_000_000_000);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function harness(make: () => TestStorage, active = true) {
  const changes = fakeSaveChanges();
  const h = runtimeHarness(active, make(), changes.subscribe);
  return { ...h, changes };
}

describe.each(adapters)('the prompt on the %s adapter', (_name, make) => {
  it('U8b: a late prompt while the slot still holds this copy\'s text is not a stop', async () => {
    const h = harness(make);
    const release = h.runtime.start();
    await settle();
    h.runtime.dispatch((game) => manualCycle(game, CONTENT));
    h.changes.fire();
    await settle();
    expect(h.game.store.getState()).toMatchObject({ saveYielded: false, ready: true });
    release();
  });

  it('U8c: a prompt after a real foreign write stops the copy at once, with no write and the timer cancelled', async () => {
    const h = harness(make);
    const release = h.runtime.start();
    await settle();
    const writes = h.storage.setItem.mock.calls.length;
    h.storage.values.set(SAVE_KEY, FOREIGN);
    h.changes.fire();
    await settle();
    expect(h.game.store.getState()).toMatchObject({ saveYielded: true, ready: false });
    expect(vi.getTimerCount()).toBe(0);
    expect(h.storage.setItem.mock.calls.length).toBe(writes);
    expect(h.storage.values.get(SAVE_KEY)).toBe(FOREIGN);
    release();
  });

  it('U8d: prompts are ignored while a newer save is held', async () => {
    const storage = make();
    storage.values.set(SAVE_KEY, NEWER);
    const changes = fakeSaveChanges();
    const h = runtimeHarness(true, storage, changes.subscribe);
    const recheck = vi.spyOn(h.persistence, 'recheck');
    const release = h.runtime.start();
    await settle();
    storage.values.set(SAVE_KEY, FOREIGN);
    changes.fire();
    await settle();
    expect(recheck).not.toHaveBeenCalled();
    expect(h.game.store.getState()).toMatchObject({ saveYielded: false, newerSave: { saveVersion: SCHEMA_VERSION + 1 } });
    release();
  });

  it('U8d: prompts are ignored when saving is disabled (the slot could not be read)', async () => {
    const storage = make();
    storage.getItem.mockImplementationOnce(() => { throw new Error('blocked'); });
    const changes = fakeSaveChanges();
    const h = runtimeHarness(true, storage, changes.subscribe);
    const recheck = vi.spyOn(h.persistence, 'recheck');
    const release = h.runtime.start();
    await settle();
    expect(h.game.store.getState().notice).toContain('Autosave is disabled');
    storage.values.set(SAVE_KEY, FOREIGN);
    changes.fire();
    await settle();
    expect(recheck).not.toHaveBeenCalled();
    expect(h.game.store.getState().saveYielded).toBe(false);
    release();
  });

  it('U8f: subscribed with the first user and unsubscribed when the last one releases', async () => {
    const h = harness(make);
    const first = h.runtime.start();
    const second = h.runtime.start();
    await settle();
    expect(h.changes.subscribe).toHaveBeenCalledOnce();
    first();
    expect(h.changes.unsubscribe).not.toHaveBeenCalled();
    second();
    expect(h.changes.unsubscribe).toHaveBeenCalledOnce();
    expect(h.changes.listeners.size).toBe(0);
  });

  it('a recheck whose read fails is not a stop; the next one that sees a foreign slot is', async () => {
    const storage = make();
    const persistence = createPersistence(storage);
    await persistence.load();
    storage.getItem.mockImplementationOnce(() => { throw new Error('denied'); });
    storage.values.set(SAVE_KEY, FOREIGN);
    await expect(persistence.recheck()).resolves.toBeUndefined();
    expect(persistence.yielded()).toBe(false);
    await persistence.recheck();
    expect(persistence.yielded()).toBe(true);
  });
});

describe('the prompt before load (U8a)', () => {
  it('a prompt between start() and the end of load does nothing, even with a foreign slot', async () => {
    const storage = asyncStorage();
    const changes = fakeSaveChanges();
    const h = runtimeHarness(true, storage, changes.subscribe);
    const recheck = vi.spyOn(h.persistence, 'recheck');
    const release = h.runtime.start();
    expect(changes.listeners.size).toBe(1);
    changes.fire();
    storage.values.set(SAVE_KEY, FOREIGN);
    changes.fire();
    expect(recheck).not.toHaveBeenCalled();
    await settle();
    expect(h.game.store.getState().saveYielded).toBe(false);
    release();
  });

  it('persistence ignores a recheck until its load has read the slot', async () => {
    const storage = asyncStorage();
    storage.values.set(SAVE_KEY, FOREIGN);
    const persistence = createPersistence(storage);
    await persistence.recheck();
    expect(persistence.yielded()).toBe(false);
    expect(storage.getItem).not.toHaveBeenCalled();
  });
});

describe('the web binding (U8e)', () => {
  function host() {
    const localStorage = {};
    let listener: ((event: { key: string | null; storageArea: unknown }) => void) | null = null;
    return {
      localStorage,
      addEventListener: vi.fn((_name: 'storage', run: typeof listener) => { listener = run; }),
      removeEventListener: vi.fn(() => { listener = null; }),
      send(event: { key: string | null; storageArea: unknown }) { listener?.(event); },
    };
  }

  it('calls back only for this origin\'s save key, and never reads the event\'s value', () => {
    const browser = host();
    const prompt = vi.fn();
    const unsubscribe = createWebSaveChanges(browser)(prompt);
    expect(browser.addEventListener).toHaveBeenCalledWith('storage', expect.any(Function));
    const poisoned = (key: string | null, storageArea: unknown) => Object.defineProperties({ key, storageArea }, {
      newValue: { get() { throw new Error('newValue was read'); } },
      oldValue: { get() { throw new Error('oldValue was read'); } },
    });
    browser.send(poisoned('daemon-zero.audio.v1', browser.localStorage));
    browser.send(poisoned('daemon-zero.voice-heard.v1', browser.localStorage));
    browser.send(poisoned('another-project', browser.localStorage));
    browser.send(poisoned(null, browser.localStorage));
    browser.send(poisoned(SAVE_KEY, {}));
    expect(prompt).not.toHaveBeenCalled();
    browser.send(poisoned(SAVE_KEY, browser.localStorage));
    expect(prompt).toHaveBeenCalledOnce();
    unsubscribe();
    expect(browser.removeEventListener).toHaveBeenCalledWith('storage', browser.addEventListener.mock.calls[0]?.[1]);
  });
});
