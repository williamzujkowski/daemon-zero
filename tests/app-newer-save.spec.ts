/**
 * #736: a save from a newer build is held, never backed up, overwritten or autosaved over, and the one escape
 * ("Start a new run") re-reads the slot before its single write. Every case runs on a synchronous adapter and
 * on a Promise-returning one with deferred writes, the shape AsyncStorage has on Android.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeFixtures } from '../scripts/make-fixtures';
import { CONTENT } from '../src/content';
import { createInitialState, importSave, manualCycle, SCHEMA_VERSION, serialize } from '../src/engine';
import { systemClock } from '../src/app/clock';
import { BACKUP_KEY, createPersistence, SAVE_KEY } from '../src/app/storage';
import { asyncStorage, memoryStorage, runtimeHarness, settle } from './app-helpers';

const NEXT = SCHEMA_VERSION + 1;
const SECRET = 'held-save-secret-' + 'q'.repeat(24);
const played = (() => {
  const code = makeFixtures()['guest-skimmer'];
  if (code === undefined) throw new Error('Missing fixture');
  return importSave(code, CONTENT);
})();

/** A v2 envelope around a real played game re-stamped one version ahead, carrying a marker for leak checks. */
function newerEnvelope(version = NEXT): string {
  const game = { ...JSON.parse(serialize(played)) as Record<string, unknown>, schemaVersion: version, marker: SECRET };
  return JSON.stringify({ version: 2, savedAtMs: 1_000, paused: false, game: JSON.stringify(game) });
}

const adapters = [['synchronous', memoryStorage], ['asynchronous', asyncStorage]] as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(1_800_000_000_000);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe.each(adapters)('a newer save on the %s adapter', (_name, make) => {
  it('loads as newer and writes nothing: no backup, no live write', async () => {
    const storage = make();
    const raw = newerEnvelope();
    storage.values.set(SAVE_KEY, raw);
    const loaded = await createPersistence(storage).load();
    await settle();
    expect(loaded).toEqual({ kind: 'newer', raw, saveVersion: NEXT, versionKind: 'game' });
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.values.has(BACKUP_KEY)).toBe(false);
    expect(storage.values.get(SAVE_KEY)).toBe(raw);
  });

  it('leaves the runtime idle: not ready, no timer, no write on any path', async () => {
    const storage = make();
    const raw = newerEnvelope();
    storage.values.set(SAVE_KEY, raw);
    const every = vi.spyOn(systemClock, 'every');
    const h = runtimeHarness(true, storage);
    const release = h.runtime.start();
    await settle();
    expect(h.game.store.getState()).toMatchObject({ ready: false, newerSave: { saveVersion: NEXT, versionKind: 'game' } });
    await vi.advanceTimersByTimeAsync(10_000);
    h.activity(false);
    h.activity(true);
    await settle();
    h.runtime.setPaused(true);
    expect(h.runtime.dispatch((game) => manualCycle(game, CONTENT)).ok).toBe(false);
    release();
    await settle();
    expect(every).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.values.get(SAVE_KEY)).toBe(raw);
    expect(JSON.stringify(h.game.store.getState())).not.toContain(SECRET);
  });

  it('starts no timer when it comes to the foreground after loading in the background', async () => {
    const storage = make();
    storage.values.set(SAVE_KEY, newerEnvelope());
    const every = vi.spyOn(systemClock, 'every');
    const h = runtimeHarness(false, storage);
    const release = h.runtime.start();
    await settle();
    h.activity(true);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(every).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
    release();
  });

  it('escape: writes exactly one fresh current-version run, then plays normally', async () => {
    const storage = make();
    storage.values.set(SAVE_KEY, newerEnvelope());
    const h = runtimeHarness(true, storage);
    const release = h.runtime.start();
    await settle();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(await h.runtime.replaceNewerSave()).toEqual({ ok: true });
    await settle();
    expect(storage.setItem).toHaveBeenCalledOnce();
    expect(storage.setItem).toHaveBeenCalledWith(SAVE_KEY, expect.any(String));
    const written = JSON.parse(storage.values.get(SAVE_KEY) ?? '{}') as { version: number; game: string };
    expect(written.version).toBe(2);
    expect(JSON.parse(written.game)).toMatchObject({ schemaVersion: SCHEMA_VERSION, iteration: createInitialState(CONTENT).iteration });
    expect(h.game.store.getState()).toMatchObject({ ready: true, newerSave: null, notice: null });
    expect(h.game.store.getState().game.simTimeSec).toBe(0);
    expect(storage.values.has(BACKUP_KEY)).toBe(false);
    expect(vi.getTimerCount()).toBe(1);
    expect(h.runtime.dispatch((game) => manualCycle(game, CONTENT)).ok).toBe(true);
    release();
  });

  it('escape: refuses with no write when the slot changed after it was read', async () => {
    const storage = make();
    storage.values.set(SAVE_KEY, newerEnvelope());
    const h = runtimeHarness(true, storage);
    const release = h.runtime.start();
    await settle();
    const other = newerEnvelope(NEXT + 1);
    storage.values.set(SAVE_KEY, other);
    expect(await h.runtime.replaceNewerSave()).toEqual({ ok: false, reason: 'The save changed while this was open. Reload the game.' });
    await settle();
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.values.get(SAVE_KEY)).toBe(other);
    expect(h.game.store.getState()).toMatchObject({ ready: false, newerSave: { saveVersion: NEXT } });
    release();
  });

  it('escape: refuses with no write when the slot cannot be read again', async () => {
    const storage = make();
    storage.values.set(SAVE_KEY, newerEnvelope());
    const h = runtimeHarness(true, storage);
    const release = h.runtime.start();
    await settle();
    storage.getItem.mockImplementation(() => { throw new Error('denied ' + SECRET); });
    const result = await h.runtime.replaceNewerSave();
    // #747: a failed read is not a changed save, so the refusal says what happened.
    expect(result).toEqual({ ok: false, reason: 'The save could not be read again, so nothing was erased. Reload the game.' });
    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(h.game.store.getState()).toMatchObject({ ready: false, newerSave: { saveVersion: NEXT } });
    release();
  });

  it('escape while in the background writes once and starts no timer until the foreground', async () => {
    const storage = make();
    storage.values.set(SAVE_KEY, newerEnvelope());
    const h = runtimeHarness(false, storage);
    const release = h.runtime.start();
    await settle();
    expect(await h.runtime.replaceNewerSave()).toEqual({ ok: true });
    await settle();
    expect(storage.setItem).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    h.activity(true);
    await settle();
    expect(vi.getTimerCount()).toBe(1);
    release();
  });
});

describe('app classification of stored saves', () => {
  it.each([
    ['an envelope version above 2', JSON.stringify({ version: 3, savedAtMs: 1, game: 'x' }), 3, 'envelope'],
    ['a v2 envelope wrapping junk that claims a newer version', JSON.stringify({ version: 2, savedAtMs: 1, paused: false,
      game: JSON.stringify({ schemaVersion: NEXT }) }), NEXT, 'game'],
    ['an unknown channel with a newer version', JSON.stringify({ version: 2, savedAtMs: 1, paused: false,
      game: JSON.stringify({ schemaVersion: NEXT, contentChannel: 'nightly' }) }), NEXT, 'game'],
  ] as const)('holds %s as newer, saying which version it read', async (_name, raw, saveVersion, versionKind) => {
    const storage = memoryStorage();
    storage.values.set(SAVE_KEY, raw);
    expect(await createPersistence(storage).load()).toEqual({ kind: 'newer', raw, saveVersion, versionKind });
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('puts the kind of version, and never the save text, into the store (#747)', async () => {
    const storage = memoryStorage();
    const raw = JSON.stringify({ version: 3, savedAtMs: 1, game: SECRET });
    storage.values.set(SAVE_KEY, raw);
    const h = runtimeHarness(true, storage);
    const release = h.runtime.start();
    await settle();
    expect(h.game.store.getState().newerSave).toEqual({ saveVersion: 3, versionKind: 'envelope' });
    expect(JSON.stringify(h.game.store.getState())).not.toContain(SECRET);
    release();
  });

  it.each([
    ['a bare game object claiming a newer version', JSON.stringify({ schemaVersion: NEXT })],
    ['an envelope version that is not a safe integer', JSON.stringify({ version: 2.5, savedAtMs: 1, game: 'x' })],
    ['an envelope version 1e300', '{"version":1e300,"savedAtMs":1,"game":"x"}'],
    ['an envelope version as text', JSON.stringify({ version: '3', savedAtMs: 1, game: 'x' })],
    ['an oversized envelope', JSON.stringify({ version: 3, savedAtMs: 1, game: 'x'.repeat(2_100_001) })],
    ['a game with a non-integer version', JSON.stringify({ version: 2, savedAtMs: 1, paused: false, game: JSON.stringify({ schemaVersion: 1.5 }) })],
  ])('still calls %s damaged and backs it up', async (_name, raw) => {
    const storage = memoryStorage();
    storage.values.set(SAVE_KEY, raw);
    const loaded = await createPersistence(storage).load();
    expect(loaded).toMatchObject({ notice: 'The save was damaged. A backup was kept and a new run started.' });
    expect(storage.values.get(BACKUP_KEY)).toBe(raw);
  });

  it('keeps the save text out of every console call while holding it', async () => {
    const calls = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => undefined));
    const storage = memoryStorage();
    storage.values.set(SAVE_KEY, newerEnvelope());
    const h = runtimeHarness(true, storage);
    const release = h.runtime.start();
    await settle();
    storage.values.set(SAVE_KEY, 'changed');
    const refused = await h.runtime.replaceNewerSave();
    release();
    expect(JSON.stringify(refused)).not.toContain(SECRET);
    for (const call of calls) expect(JSON.stringify(call.mock.calls)).not.toContain(SECRET);
  });
});
