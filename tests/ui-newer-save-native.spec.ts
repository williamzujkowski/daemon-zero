// @vitest-environment happy-dom
/**
 * #736 on Android, rendered with the platform forced native (as tests/ui-native-warning-pin.spec.ts does): the
 * install text, no reload button, the lead line, and the escape as the only control. Focus moves by the
 * accessibility event, and Back (onRequestClose) in the confirmation acts as CANCEL; on the screen itself Back
 * leaves the app (#747). This is a render test, not a device run: the emulator check is recorded separately.
 */
import type { HTMLElement, Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { SCHEMA_VERSION } from '../src/engine';
import { NEWER_SAVE_TEXT as T } from '../src/ui/newerSaveText';
// Loaded once at collection, as every other TerminalScreen spec does, so its cold transform is not timed inside the
// first case (it took that case past the 5 s test timeout under load, #757). Each case still re-imports it after
// vi.resetModules() for a fresh runtime singleton, which only re-runs the cached modules.
import '../src/ui/TerminalScreen';

const native = vi.hoisted(() => ({ focus: vi.fn(), values: new Map<string, string>(), writes: [] as string[],
  backListeners: [] as (() => boolean | null | undefined)[], exits: 0 }));
vi.mock('react-native', async (original) => {
  const web = await original<Record<string, unknown> & { Platform: object; AccessibilityInfo: object }>();
  // React Native Web's BackHandler does nothing, so record what Android would see: the listeners, and exitApp.
  const BackHandler = {
    addEventListener: (_name: string, listener: () => boolean | null | undefined) => {
      native.backListeners.push(listener);
      return { remove: () => { native.backListeners = native.backListeners.filter((entry) => entry !== listener); } };
    },
    exitApp: () => { native.exits += 1; },
  };
  return { ...web, Platform: { ...web.Platform, OS: 'android' }, BackHandler,
    AccessibilityInfo: { ...web.AccessibilityInfo, sendAccessibilityEvent: native.focus } };
});
vi.mock('../src/app/platform', () => ({ getPlatform: () => ({
  storage: {
    getItem: (key: string) => Promise.resolve(native.values.get(key) ?? null),
    setItem: (key: string, value: string) => { native.writes.push(key); native.values.set(key, value); return Promise.resolve(); },
  },
  lifecycle: { current: () => true, subscribe: () => () => undefined },
}) }));

const host = globalThis as unknown as Window & { IS_REACT_ACT_ENVIRONMENT: boolean };
host.IS_REACT_ACT_ENVIRONMENT = true;
const find = (id: string) => host.document.querySelector<HTMLElement>('[data-testid="' + id + '"]');
const NEWER = JSON.stringify({ version: 2, savedAtMs: 1, paused: false, game: JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1 }) });

/**
 * Android's hardware Back, as React Native routes it: an open Modal takes it as onRequestClose (which React Native
 * Web fires on Escape); otherwise BackHandler listeners run newest first, and if none handles it the app exits.
 */
async function pressBack() {
  await act(async () => {
    if (find('newer-save-reset-dialog') !== null) {
      for (const type of ['keydown', 'keyup']) host.document.dispatchEvent(new host.KeyboardEvent(type, { key: 'Escape', bubbles: true }));
    } else {
      const { BackHandler } = await import('react-native');
      if (![...native.backListeners].reverse().some((listener) => listener() === true)) BackHandler.exitApp();
    }
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function click(id: string) {
  const node = find(id);
  if (!node) throw new Error('Missing ' + id);
  await act(async () => { node.click(); await vi.advanceTimersByTimeAsync(0); });
}

vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
afterAll(() => { vi.useRealTimers(); });

describe('the newer-save screen on Android', () => {
  it('tells the player to install the latest app, offers only the confirmed escape, and writes nothing', async () => {
    vi.resetModules();
    native.values.set('daemon-zero.save.v1', NEWER);
    const { default: TerminalScreen } = await import('../src/ui/TerminalScreen');
    const container = host.document.createElement('div');
    host.document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(createElement(TerminalScreen)); await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });

    const screen = find('newer-save-screen');
    expect(screen).not.toBeNull();
    expect(find('terminal-screen')).toBeNull();
    expect(find('newer-save-body')?.textContent).toBe(T.bodyNative);
    expect(find('newer-save-reload')).toBeNull();
    expect(find('newer-save-status')).toBeNull();
    expect(find('newer-save-escape-lead')?.textContent).toBe(T.lead);
    const controls = Array.from(screen?.querySelectorAll('[role="button"]') ?? [], (node) => node.getAttribute('data-testid'));
    expect(controls).toEqual(['newer-save-reset']);
    expect(native.focus).toHaveBeenCalledWith(find('newer-save-title'), 'focus');

    await click('newer-save-reset');
    expect(native.focus).toHaveBeenLastCalledWith(find('newer-save-reset-title'), 'focus');
    // Back on Android reaches the Modal as onRequestClose, which the web build fires on Escape.
    await act(async () => {
      for (const type of ['keydown', 'keyup']) host.document.dispatchEvent(new host.KeyboardEvent(type, { key: 'Escape', bubbles: true }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(find('newer-save-reset-dialog')).toBeNull();
    expect(native.focus).toHaveBeenLastCalledWith(find('newer-save-reset'), 'focus');
    expect(native.writes).toEqual([]);

    await click('newer-save-reset');
    await click('newer-save-reset-confirm');
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(native.writes).toEqual(['daemon-zero.save.v1']);
    expect(find('newer-save-screen')).toBeNull();
    act(() => { root.unmount(); });
    container.remove();
  });

  it('lets Back leave the app from the screen, and makes Back in the confirmation CANCEL (#747)', async () => {
    // A fresh session: the case above replaced its save, and the runtime is a module singleton.
    vi.resetModules();
    native.values.clear();
    native.values.set('daemon-zero.save.v1', NEWER);
    native.writes.length = 0;
    native.exits = 0;
    const { default: TerminalScreen } = await import('../src/ui/TerminalScreen');
    const container = host.document.createElement('div');
    host.document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(createElement(TerminalScreen)); await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(find('newer-save-screen')).not.toBeNull();
    // Nothing on the screen takes Back, so it reaches the system and the app leaves; the save stays held.
    expect(native.backListeners).toEqual([]);
    await pressBack();
    expect(native.exits).toBe(1);
    expect(find('newer-save-screen')).not.toBeNull();
    expect(native.writes).toEqual([]);
    expect(native.values.get('daemon-zero.save.v1')).toBe(NEWER);

    await click('newer-save-reset');
    expect(find('newer-save-reset-dialog')).not.toBeNull();
    expect(native.backListeners).toEqual([]);
    await pressBack();
    expect(find('newer-save-reset-dialog')).toBeNull();
    expect(native.focus).toHaveBeenLastCalledWith(find('newer-save-reset'), 'focus');
    expect(native.exits).toBe(1);
    expect(find('newer-save-screen')).not.toBeNull();

    // After CANCEL, Back leaves the app again, and nothing was ever written.
    await pressBack();
    expect(native.exits).toBe(2);
    expect(native.writes).toEqual([]);
    expect(native.values.get('daemon-zero.save.v1')).toBe(NEWER);
    act(() => { root.unmount(); });
    container.remove();
  });
});
