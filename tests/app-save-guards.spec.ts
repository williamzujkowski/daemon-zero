/**
 * #786 follow-ups to the #745 save guard. Saves N1: the set of unconfirmed asynchronous write attempts is bounded,
 * and a bounded set still never stops a copy over its own save. Saves N3: each of the runtime's and the slot's
 * duplicate stop guards is pinned on its own, so removing any one of them fails here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../src/content';
import { manualCycle } from '../src/engine';
import { ATTEMPT_LIMIT, createSaveSlot, SaveYieldedError } from '../src/app/saveSlot';
import { SAVE_KEY } from '../src/app/storage';
import { runtimeHarness, settle } from './app-helpers';

type Outcome = 'lands' | 'lands-rejects' | 'rejects';

/** An AsyncStorage-like adapter whose next writes land, land and then reject, or reject without landing. */
function scriptedAdapter(initial: string | null) {
  let value = initial;
  const outcomes: Outcome[] = [];
  return {
    outcomes,
    get value() { return value; },
    set value(next: string | null) { value = next; },
    getItem: vi.fn((_key: string) => Promise.resolve(value)),
    setItem: vi.fn((_key: string, text: string) => {
      const outcome = outcomes.shift() ?? 'lands';
      if (outcome !== 'rejects') value = text;
      return outcome === 'lands' ? Promise.resolve() : Promise.reject(new Error(`write ${outcome}`));
    }),
  };
}

function loadedSlot(initial: string | null) {
  const adapter = scriptedAdapter(initial);
  const slot = createSaveSlot(adapter, 'slot');
  slot.loaded(initial);
  return { adapter, slot };
}

/** Writes `count` texts named `${prefix}${i}` that all reject without landing; each must fail as a write failure. */
async function failWrites(slot: ReturnType<typeof createSaveSlot>, adapter: ReturnType<typeof scriptedAdapter>,
  prefix: string, count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    adapter.outcomes.push('rejects');
    await expect(slot.write(`${prefix}${String(i)}`)).rejects.toThrow('write rejects');
  }
}

describe('N1: unconfirmed asynchronous attempts are bounded', () => {
  it(`remembers at most the ${String(ATTEMPT_LIMIT)} most recent attempts that no later read saw in the slot`, async () => {
    expect(ATTEMPT_LIMIT).toBe(8);
    // Each case stands in for an attempt "landing" long after it reported failure, which the model rules out.
    for (const [offset, stops] of [[0, true], [1, false], [ATTEMPT_LIMIT, false]] as const) {
      const { adapter, slot } = loadedSlot('base');
      await failWrites(slot, adapter, 'a', ATTEMPT_LIMIT + 1);
      expect(adapter.value).toBe('base');
      const name = `a${String(offset)}`;
      adapter.value = name;
      const next = slot.write('next');
      if (stops) await expect(next, name).rejects.toBeInstanceOf(SaveYieldedError);
      else await expect(next, name).resolves.toBeUndefined();
      expect(slot.yielded(), name).toBe(stops);
    }
  });

  it('an attempt that landed and was seen by the next write survives any run of later failures (no self-stop)', async () => {
    const { adapter, slot } = loadedSlot('base');
    adapter.outcomes.push('lands-rejects');
    await expect(slot.write('landed')).rejects.toThrow('write lands-rejects');
    await failWrites(slot, adapter, 'lost', 3 * ATTEMPT_LIMIT);
    expect(adapter.value).toBe('landed');
    await expect(slot.write('saved')).resolves.toBeUndefined();
    expect(adapter.value).toBe('saved');
    expect(slot.yielded()).toBe(false);
  });

  it('an attempt that landed and was seen by a recheck survives a later run of failures too', async () => {
    const { adapter, slot } = loadedSlot(null);
    adapter.outcomes.push('lands-rejects');
    await expect(slot.write('landed')).rejects.toThrow('write lands-rejects');
    await slot.recheck();
    expect(slot.yielded()).toBe(false);
    await failWrites(slot, adapter, 'lost', 2 * ATTEMPT_LIMIT);
    await expect(slot.write('saved')).resolves.toBeUndefined();
    expect(slot.yielded()).toBe(false);
  });

  it('an attempt seen in the slot does not admit anything else: a foreign write after it still stops the copy', async () => {
    const { adapter, slot } = loadedSlot('base');
    adapter.outcomes.push('lands-rejects', 'rejects');
    await expect(slot.write('landed')).rejects.toThrow('write lands-rejects');
    await expect(slot.write('lost')).rejects.toThrow('write rejects');
    adapter.value = 'foreign';
    await expect(slot.write('next')).rejects.toBeInstanceOf(SaveYieldedError);
    expect(adapter.value).toBe('foreign');
  });

  it('a success forgets every attempt, as before', async () => {
    const { adapter, slot } = loadedSlot('base');
    await failWrites(slot, adapter, 'a', 2);
    await expect(slot.write('saved')).resolves.toBeUndefined();
    adapter.value = 'a1';
    await expect(slot.write('next')).rejects.toBeInstanceOf(SaveYieldedError);
  });
});

describe('N3: each stop guard is pinned on its own', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(1_800_000_000_000);
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  /** A synchronous copy that has just stopped: its first checkpoint after a foreign write. */
  async function stopped() {
    const h = runtimeHarness();
    const release = h.runtime.start();
    await settle();
    h.storage.values.set(SAVE_KEY, 'foreign');
    h.runtime.dispatch((game) => manualCycle(game, CONTENT));
    expect(h.persistence.yielded()).toBe(true);
    expect(h.game.store.getState()).toMatchObject({ saveYielded: true, ready: false });
    return { ...h, release };
  }

  it('dispatch refuses before it reaches the store', async () => {
    const h = await stopped();
    const store = vi.spyOn(h.game, 'dispatch');
    const step = vi.spyOn(h.game, 'step');
    expect(h.runtime.dispatch((game) => manualCycle(game, CONTENT))).toMatchObject({ ok: false, reason: 'The game is not active.' });
    expect(store).not.toHaveBeenCalled();
    expect(step).not.toHaveBeenCalled();
    h.release();
  });

  it('setPaused changes nothing', async () => {
    const h = await stopped();
    h.runtime.setPaused(true);
    expect(h.game.store.getState().paused).toBe(false);
    h.release();
  });

  it('hiding does not hand a save to persistence', async () => {
    const h = await stopped();
    const save = vi.spyOn(h.persistence, 'save');
    h.activity(false);
    h.activity(true);
    expect(save).not.toHaveBeenCalled();
    h.release();
  });

  it('a write after the stop is refused without reading the slot', async () => {
    const { adapter, slot } = loadedSlot('base');
    adapter.value = 'foreign';
    await expect(slot.write('mine')).rejects.toBeInstanceOf(SaveYieldedError);
    adapter.getItem.mockClear();
    await expect(slot.write('mine')).rejects.toBeInstanceOf(SaveYieldedError);
    expect(adapter.getItem).not.toHaveBeenCalled();
    expect(adapter.setItem).not.toHaveBeenCalled();
  });
});
